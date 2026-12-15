// ───────────────────────────────────────────────────────────────
// Learning with Dina — account & progress API (framework-free).
//
// Runs unchanged in Supabase Edge Functions (Deno) and in Node (local
// dev server + tests). Only web-standard APIs are used; the database
// and password hasher are injected by the entry point.
//
// Security model
//  • Passwords: Argon2id (OWASP parameters) via the injected hasher.
//  • Session tokens & recovery codes: 256/80-bit random secrets, stored
//    only as SHA-256 hashes (high-entropy secrets don't need slow hashes).
//  • Brute force: failed attempts are throttled per username and per IP.
//  • Generic login errors + a dummy hash for unknown users (no username
//    enumeration via messages or timing).
//  • Every data query is scoped to the user id resolved from the session.
//  • Optimistic concurrency on progress (version numbers) → no silent
//    overwrites; conflicts are returned to the client to merge.
// ───────────────────────────────────────────────────────────────

import { TUTOR_MONTHLY_LIMIT, tutorRequest, tutorResult } from './tutor.ts';
import { AI_MAX_FILES, AI_MAX_IMAGE_BYTES, AI_MAX_PAGES, AI_MAX_PDF_BYTES, AI_MAX_TEXT, AI_MAX_TOTAL_BYTES, AI_MODEL, AI_MONTHLY_LIMIT, WORKSHEET_SCHEMA, WORKSHEET_SYSTEM, parseDraft, roughPdfPages } from './worksheet.ts';
import { followUpFor, levelRangeProblem, type AdaptHomework } from './adapt.ts';
import { PUSH_HOSTS, sendPush, validEndpoint, type VapidKeys } from './webpush.ts';
import { lessonBrief, streakOf, type BriefDay, type BriefHomework } from './brief.ts';
import { checkBlock, cleanPlan, emptyWork, studentView, workId, type LessonPlan, type LessonWork } from './lesson.ts';
import { requestWrite, type ContentRequest } from './contentRequests.ts';
import { NOTICES_KEPT, changeNotice, messageNotice, messageWrite, teacherNotice, type Message } from './messages.ts';
import { MAX_PENDING_REQUESTS, cleanAvailability, freeSlots, freeWindows, isFreeSlot, isFreeTime, requestDetails, type Busy } from './availability.ts';

export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
}

export interface Hasher {
  hash(password: string): Promise<string>;
  verify(password: string, encoded: string): Promise<boolean>;
}

export interface Config {
  /** Allowed browser origins (exact match). '*' allows any (local development only). */
  allowedOrigins: string[];
  now?: () => number;
  maxBodyBytes?: number;
  /** Usernames that are the teacher (case-insensitive). Everyone else is a student. */
  teacherUsernames?: string[];
  /** Usernames that administer the whole platform (above the teacher). */
  adminUsernames?: string[];
  /** Phone notifications: the VAPID keys (absent = notifications are off). `hosts` and `fetch` are overridden in tests only. */
  push?: VapidKeys & { hosts?: string[]; fetch?: typeof fetch };
  /** The shared secret the scheduler sends with `cron/tick` (absent = timed notifications are off). */
  cronSecret?: string;
  /** The AI reader for the teacher's own homework (absent = the feature is off). `fetch` is overridden in tests only. */
  ai?: { client: AiClient; model?: string; /** The model for the helper on a student's pages (default: the same as `model`). */ studentModel?: string; monthlyLimit?: number; fetch?: typeof fetch };
  /** Where uploaded files live (absent = uploads are off). The function only signs links; the browser sends and reads the file itself. */
  files?: FileStore;
}

/** The one call the function makes to the model, so the SDK stays outside this file and tests can stand in for it. */
export interface AiClient {
  create(body: Record<string, unknown>): Promise<{ content: { type: string; text?: string }[]; stop_reason?: string | null }>;
}

/** The file store, as the function uses it: sign a one-time upload link, sign a link to read, remove. */
export interface FileStore {
  signUpload(key: string): Promise<string>;
  signDownload(key: string, seconds: number): Promise<string>;
  remove(keys: string[]): Promise<void>;
}
const FILE_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/msword', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel', 'text/plain'];
const FILE_MAX_BYTES = 20 * 1024 * 1024;
const FILE_ID = /^f-[A-Za-z0-9-]{8,60}$/;

const MIN = 60_000;
const DAY = 86_400_000;
export const LIMITS = {
  userFailures: 5, // per username per window
  ipFailures: 30, // per IP per window
  window: 15 * MIN,
  registerPerIpPerHour: 10,
  rememberDays: 30,
  sessionHours: 24,
};

const COMMON_PASSWORDS = new Set([
  'password', 'password1', 'password123', '12345678', '123456789', '1234567890', 'qwertyuiop', 'qwerty123', '11111111',
  'iloveyou', 'abc12345', 'letmein1', 'welcome1', 'admin123', 'contraseña', 'contrasena', 'españa123', 'espanol123',
  'learningwithdina', 'dina1234', 'spanish1', 'aprender1', 'holahola', 'hola1234', 'sunshine', 'football', 'baseball',
]);

// ── helpers ─────────────────────────────────────────────────────

const enc = new TextEncoder();

export async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function randomBytes(n: number): Uint8Array {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return b;
}

function base64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
function base64url(b: Uint8Array): string {
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** 80-bit recovery code, e.g. "7KQ2-M9XD-4RTP-H3VB" (Crockford base32, no ambiguous letters). */
export function newRecoveryCode(): string {
  const bytes = randomBytes(10);
  let bits = 0, value = 0, out = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) { out += CROCKFORD[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  return out.match(/.{4}/g)!.join('-');
}

export function normaliseRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
}

export function normaliseUsername(u: string): string {
  return u.trim().toLowerCase();
}

export function validateUsername(u: string): string | null {
  const t = u.trim();
  if (!/^[A-Za-z0-9._-]{3,24}$/.test(t)) return 'Usernames are 3–24 characters: letters, numbers, dots, dashes or underscores.';
  return null;
}

export function validatePassword(pw: string, username = ''): string | null {
  if (typeof pw !== 'string' || pw.length < 8) return 'Use at least 8 characters.';
  if (pw.length > 128) return 'Use at most 128 characters.';
  const lower = pw.toLowerCase();
  if (COMMON_PASSWORDS.has(lower)) return 'That password is too common — choose something more personal.';
  if (/^(.)\1+$/.test(pw)) return 'Avoid repeating a single character.';
  const u = normaliseUsername(username);
  if (u.length >= 4 && lower.includes(u)) return 'Your password shouldn’t contain your username.';
  return null;
}

function validateFirstName(n: string): string | null {
  const t = (n ?? '').trim();
  // eslint-disable-next-line no-control-regex
  if (!t || t.length > 40 || /[\u0000-\u001f<>]/.test(t)) return 'Please enter your first name (up to 40 characters).';
  return null;
}

const WORDS = ['casa', 'sol', 'playa', 'café', 'libro', 'gato', 'perro', 'lluvia', 'montaña', 'río', 'pan', 'luna', 'mar', 'flor', 'calle', 'verde', 'azul', 'rojo', 'feliz', 'tarde', 'noche', 'amigo', 'ciudad', 'camino', 'fiesta', 'música', 'tren', 'puerta', 'jardín', 'niebla', 'viento', 'nube'];

/** A readable temporary password, e.g. "playa jardín luna 47" (three words from 32 + two digits ≈ 21 bits; the student changes it). */
export function temporaryPassword(): string {
  const r = randomBytes(4);
  return `${WORDS[r[0] % WORDS.length]} ${WORDS[r[1] % WORDS.length]} ${WORDS[r[2] % WORDS.length]} ${10 + (r[3] % 90)}`;
}

class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public extra: Record<string, unknown> = {}) {
    super(message);
  }
}

// ── handler ─────────────────────────────────────────────────────

interface UserRow { id: string; username: string; first_name: string; password_hash: string; recovery_hash: string; role: 'student' | 'teacher' | 'admin' }

export function createHandler(db: Db, hasher: Hasher, config: Config) {
  const now = config.now ?? (() => Date.now());
  const maxBody = config.maxBodyBytes ?? 2_000_000;
  let dummyHash: Promise<string> | null = null;
  const dummy = () => (dummyHash ??= hasher.hash(base64url(randomBytes(16))));

  const iso = (ms: number) => new Date(ms).toISOString();
  const str = (v: unknown) => (typeof v === 'string' ? v : '');

  async function failures(bucket: string, windowMs: number): Promise<number> {
    const rows = await db.query<{ n: string | number }>('select count(*)::int as n from public.lwd_attempts where bucket = $1 and at > $2', [bucket, iso(now() - windowMs)]);
    return Number(rows[0]?.n ?? 0);
  }
  async function fail(...buckets: string[]) {
    for (const b of buckets) await db.query('insert into public.lwd_attempts (bucket, at) values ($1, $2)', [b, iso(now())]);
    if (Math.random() < 0.05) await db.query('delete from public.lwd_attempts where at < $1', [iso(now() - DAY)]);
  }
  async function clear(bucket: string) {
    await db.query('delete from public.lwd_attempts where bucket = $1', [bucket]);
  }
  async function throttle(userBucket: string | null, ipBucket: string) {
    if (userBucket && (await failures(userBucket, LIMITS.window)) >= LIMITS.userFailures)
      throw new HttpError(429, 'too_many_attempts', 'Too many attempts for this account. Please wait 15 minutes and try again.', { retryAfter: LIMITS.window / 1000 });
    if ((await failures(ipBucket, LIMITS.window)) >= LIMITS.ipFailures)
      throw new HttpError(429, 'too_many_attempts', 'Too many attempts from this network. Please wait 15 minutes and try again.', { retryAfter: LIMITS.window / 1000 });
  }

  async function createSession(userId: string, remember: boolean) {
    const token = base64url(randomBytes(32));
    const expires = now() + (remember ? LIMITS.rememberDays * DAY : LIMITS.sessionHours * 3_600_000);
    await db.query('insert into public.lwd_sessions (token_hash, user_id, remember, created_at, expires_at, last_used_at) values ($1, $2, $3, $4, $5, $4)', [await sha256Hex(token), userId, remember, iso(now()), iso(expires)]);
    return { token, expiresAt: iso(expires) };
  }

  async function auth(req: Request): Promise<{ user: UserRow; tokenHash: string }> {
    const h = req.headers.get('authorization') ?? '';
    const m = h.match(/^Bearer ([A-Za-z0-9_-]{20,100})$/);
    if (!m) throw new HttpError(401, 'unauthorised', 'Please log in.');
    const tokenHash = await sha256Hex(m[1]);
    const rows = await db.query<UserRow>(
      'select u.id, u.username, u.first_name, u.password_hash, u.recovery_hash, u.role from public.lwd_sessions s join public.lwd_users u on u.id = s.user_id where s.token_hash = $1 and s.expires_at > $2',
      [tokenHash, iso(now())],
    );
    if (!rows[0]) throw new HttpError(401, 'unauthorised', 'Your session has expired. Please log in again.');
    await db.query('update public.lwd_sessions set last_used_at = $2 where token_hash = $1', [tokenHash, iso(now())]);
    return { user: await promote(rows[0]), tokenHash };
  }

  // ── phone notifications ──
  // Best effort: a failed or slow push never fails the request that caused it. Dead subscriptions are removed.
  const MAX_DEVICES = 8;
  async function notify(userIds: string[], message: { title: string; body: string; url: string; tag: string }): Promise<void> {
    const push = config.push;
    const ids = [...new Set(userIds.filter(Boolean))];
    if (!push || !ids.length) return;
    try {
      const subs = await db.query<{ endpoint_hash: string; endpoint: string; p256dh: string; auth: string }>(`select endpoint_hash, endpoint, p256dh, auth from public.lwd_push where user_id in (${ids.map((_, i) => `$${i + 1}`).join(', ')})`, ids);
      await Promise.all(subs.map(async (sub) => {
        const status = await sendPush(sub, message, push, { fetch: push.fetch, now: now() });
        if (status === 404 || status === 410) await db.query('delete from public.lwd_push where endpoint_hash = $1', [sub.endpoint_hash]);
        else if (status >= 200 && status < 300) await db.query('update public.lwd_push set last_ok_at = $2 where endpoint_hash = $1', [sub.endpoint_hash, iso(now())]);
      }));
    } catch { /* never let a notification break the request */ }
  }
  /**
   * A change someone should know about: it goes into their "Updates" (the red dot in the app) and to their phone.
   * An unread update with the same tag is replaced, as the phone replaces a notification with the same tag.
   */
  /** A record's data as an object: the live database keeps most rows as a JSON string, the local one as an object. */
  const DATA = "(case when jsonb_typeof(data) = 'string' then (data #>> '{}')::jsonb else data end)";
  async function tell(userIds: string[], message: { title: string; body: string; url: string; tag: string }): Promise<void> {
    const ids = [...new Set(userIds.filter(Boolean))];
    for (const uid of ids) {
      try {
        await db.query(`delete from public.lwd_platform where kind = 'notice' and student_id = $1 and ${DATA}->>'tag' = $2 and ${DATA}->>'readAt' is null`, [uid, message.tag]);
        const id = `ntc-${crypto.randomUUID()}`, at = iso(now());
        await db.query("insert into public.lwd_platform (id, kind, teacher_id, student_id, data, updated_at) values ($1, 'notice', null, $2, $3::jsonb, $4)", [id, uid, JSON.stringify({ id, userId: uid, ...message, createdAt: at }), at]);
      } catch (e) { console.error('notice failed', e); } // never let an update break the request
    }
    await notify(ids, message);
  }
  const clip = (v: unknown, n = 90) => { const t = (typeof v === 'string' ? v : '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

  // ── timed notifications: the daily reminder and the brief before each lesson ──
  /** The date and the minute of the day at `ms` in a time zone, or null for a zone this server does not know. */
  function localParts(ms: number, tz: string): { date: string; minutes: number; sunday: boolean } | null {
    try {
      const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
      return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: (Number(parts.hour) % 24) * 60 + Number(parts.minute), sunday: parts.weekday === 'Sun' };
    } catch { return null; }
  }
  const REMINDER_WINDOW = 90; // minutes after the chosen time in which the reminder may still go out
  const BRIEF_AHEAD = 24 * 60; // minutes before a lesson that the teacher gets her brief (a lesson booked later than that gets it straight away)
  const asObj = (v: unknown) => (typeof v === 'string' ? JSON.parse(v) : v) as Record<string, unknown> | null;

  /** Called every few minutes by the scheduler. Safe to call as often as you like: everything is sent once. */
  async function tick(): Promise<{ reminders: number; briefs: number }> {
    let reminders = 0, briefs = 0;
    if (!config.push) return { reminders, briefs };
    const due = await db.query<{ user_id: string; minute_of_day: number; tz: string; last_sent: string | null; first_name: string; data: unknown }>(
      'select r.user_id, r.minute_of_day, r.tz, r.last_sent, u.first_name, p.data from public.lwd_reminders r join public.lwd_users u on u.id = r.user_id left join public.lwd_progress p on p.user_id = r.user_id where r.enabled and exists (select 1 from public.lwd_push x where x.user_id = r.user_id)');
    for (const r of due) {
      const local = localParts(now(), r.tz);
      if (!local || r.last_sent === local.date) continue;
      if (local.minutes < Number(r.minute_of_day) || local.minutes >= Number(r.minute_of_day) + REMINDER_WINDOW) continue;
      const days = ((asObj(r.data) ?? {}).days ?? {}) as Record<string, BriefDay>;
      await db.query('update public.lwd_reminders set last_sent = $2 where user_id = $1', [r.user_id, local.date]);
      // On Sundays the reminder is the week's recap, whether or not they have practised today.
      if (local.sunday && Object.keys(days).some((k) => k > new Date(now() - 8 * DAY).toISOString().slice(0, 10) && (days[k]?.activeSeconds ?? 0) >= 60)) {
        await notify([r.user_id], { title: 'Your week in Spanish is ready', body: `${r.first_name}, see what got better this week and what to take to your next lesson.`, url: '#/recap', tag: 'recap' });
        reminders++;
        continue;
      }
      if ((days[local.date]?.activeSeconds ?? 0) >= 60) continue; // already practised today: no nagging
      const streak = streakOf(days, local.date);
      await notify([r.user_id], streak >= 2
        ? { title: `Keep your ${streak}-day streak going`, body: `${r.first_name}, a few minutes of Spanish today keeps it alive.`, url: '#/verbs?start=1', tag: 'daily' }
        : { title: 'Five minutes of Spanish?', body: `${r.first_name}, a short practice today ${streak === 1 ? 'makes it two days in a row' : 'starts a streak'}.`, url: '#/verbs?start=1', tag: 'daily' });
      reminders++;
    }
    const lessons = (await db.query<{ data: unknown }>("select data from public.lwd_platform where kind = 'booking' order by updated_at desc limit 5000")).map((x) => asObj(x.data)!).filter(Boolean);
    for (const b of lessons) {
      const start = Date.parse(str(b.startsAt));
      if (b.status !== 'scheduled' || !(start > now()) || start > now() + BRIEF_AHEAD * MIN) continue;
      const bucket = `push:brief:${str(b.id)}:${str(b.startsAt)}`; // a lesson that is moved gets a fresh brief
      if ((await failures(bucket, 2 * DAY)) > 0) continue;
      await db.query('insert into public.lwd_attempts (bucket, at) values ($1, $2)', [bucket, iso(now())]);
      const sid = str(b.studentId);
      const who = await db.query<{ first_name: string }>('select first_name from public.lwd_users where id = $1', [sid]);
      if (!who[0]) continue;
      const previous = lessons.filter((o) => o.studentId === sid && o.status !== 'cancelled' && Date.parse(str(o.startsAt)) < start).map((o) => Date.parse(str(o.startsAt))).sort((x, y) => y - x)[0];
      const prog = await db.query<{ data: unknown }>('select data from public.lwd_progress where user_id = $1', [sid]);
      const hw = (await db.query<{ data: unknown }>("select data from public.lwd_platform where kind = 'homework' and student_id = $1", [sid])).map((x) => asObj(x.data) as BriefHomework);
      const brief = lessonBrief(((prog[0] ? asObj(prog[0].data) : null)?.days ?? {}) as Record<string, BriefDay>, hw, previous ?? now() - 7 * DAY, now());
      const mins = Math.max(1, Math.round((start - now()) / MIN));
      const hours = Math.round(mins / 60);
      const when = mins >= 23 * 60 ? 'tomorrow' : mins >= 90 ? `in ${hours} hours` : `in ${mins} min`;
      await notify([str(b.teacherId)], { title: `Lesson with ${who[0].first_name} ${when}`, body: brief.line, url: `#/teach/student/${sid}`, tag: `brief-${str(b.id)}` });
      briefs++;
    }
    return { reminders, briefs };
  }

  const publicUser = (u: UserRow) => ({ id: u.id, username: u.username, firstName: u.first_name, role: u.role });

  /** The configured teacher username(s) get the teacher role the first time they are seen. */
  const teachers = new Set((config.teacherUsernames ?? []).map(normaliseUsername).filter(Boolean));
  const admins = new Set((config.adminUsernames ?? []).map(normaliseUsername).filter(Boolean));
  async function promote(u: UserRow): Promise<UserRow> {
    const want: UserRow['role'] | null = admins.has(normaliseUsername(u.username)) ? 'admin' : teachers.has(normaliseUsername(u.username)) && u.role !== 'admin' ? 'teacher' : null;
    if (want && u.role !== want) {
      await db.query('update public.lwd_users set role = $2 where id = $1', [u.id, want]);
      return { ...u, role: want };
    }
    return u;
  }

  async function body(req: Request): Promise<Record<string, unknown>> {
    const text = await req.text();
    if (text.length > maxBody) throw new HttpError(413, 'too_large', 'That request is too large.');
    if (!text) return {};
    try {
      const v = JSON.parse(text);
      if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error();
      return v as Record<string, unknown>;
    } catch {
      throw new HttpError(400, 'bad_json', 'Malformed request.');
    }
  }


  // ── routes ──
  async function route(req: Request, path: string, ip: string): Promise<{ status: number; json?: unknown }> {
    const method = req.method;

    if (path === 'health' && method === 'GET') return { status: 200, json: { ok: true } };

    if (path === 'register' && method === 'POST') {
      const b = await body(req);
      const username = str(b.username).trim();
      const password = str(b.password);
      const firstName = str(b.firstName).trim();
      const remember = b.remember === true;
      const err = validateUsername(username) ?? validateFirstName(firstName) ?? validatePassword(password, username);
      if (err) throw new HttpError(400, 'invalid', err);
      if ((await failures(`register:ip:${ip}`, 60 * MIN)) >= LIMITS.registerPerIpPerHour) throw new HttpError(429, 'too_many_attempts', 'Too many new accounts from this network. Please try again later.');
      const norm = normaliseUsername(username);
      const existing = await db.query('select 1 from public.lwd_users where username_norm = $1', [norm]);
      if (existing.length) throw new HttpError(409, 'username_taken', 'That username is already taken — try another.');
      const recoveryCode = newRecoveryCode();
      let user: UserRow;
      try {
        const rows = await db.query<UserRow>(
          'insert into public.lwd_users (username, username_norm, first_name, password_hash, recovery_hash, created_at, password_changed_at) values ($1, $2, $3, $4, $5, $6, $6) returning id, username, first_name, password_hash, recovery_hash, role',
          [username, norm, firstName, await hasher.hash(password), await sha256Hex(normaliseRecoveryCode(recoveryCode)), iso(now())],
        );
        user = await promote(rows[0]);
      } catch (e) {
        if (String((e as Error).message).includes('unique') || String((e as { code?: string }).code) === '23505') throw new HttpError(409, 'username_taken', 'That username is already taken — try another.');
        throw e;
      }
      await fail(`register:ip:${ip}`); // counts registrations per IP (not a failure)
      const session = await createSession(user.id, remember);
      return { status: 201, json: { ...session, user: publicUser(user), recoveryCode } };
    }

    if (path === 'login' && method === 'POST') {
      const b = await body(req);
      const norm = normaliseUsername(str(b.username));
      const password = str(b.password);
      const remember = b.remember === true;
      await throttle(`login:user:${norm}`, `login:ip:${ip}`);
      const rows = norm ? await db.query<UserRow>('select id, username, first_name, password_hash, recovery_hash, role from public.lwd_users where username_norm = $1', [norm]) : [];
      const user = rows[0] && (await promote(rows[0]));
      const ok = user ? await hasher.verify(password, user.password_hash) : (await hasher.verify(password, await dummy()), false);
      if (!ok) {
        await fail(`login:user:${norm}`, `login:ip:${ip}`);
        throw new HttpError(401, 'bad_credentials', 'Incorrect username or password.');
      }
      await clear(`login:user:${norm}`);
      const session = await createSession(user.id, remember);
      return { status: 200, json: { ...session, user: publicUser(user) } };
    }

    if (path === 'recover' && method === 'POST') {
      const b = await body(req);
      const norm = normaliseUsername(str(b.username));
      const code = normaliseRecoveryCode(str(b.recoveryCode));
      const newPassword = str(b.newPassword);
      await throttle(`recover:user:${norm}`, `recover:ip:${ip}`);
      const rows = norm ? await db.query<UserRow>('select id, username, first_name, password_hash, recovery_hash, role from public.lwd_users where username_norm = $1', [norm]) : [];
      const user = rows[0] && (await promote(rows[0]));
      const codeHash = await sha256Hex(code);
      if (!user || code.length !== 16 || codeHash !== user.recovery_hash) {
        await fail(`recover:user:${norm}`, `recover:ip:${ip}`);
        throw new HttpError(401, 'bad_recovery', 'That username and recovery code don’t match.');
      }
      const pwErr = validatePassword(newPassword, user.username);
      if (pwErr) throw new HttpError(400, 'invalid', pwErr);
      const nextCode = newRecoveryCode(); // recovery codes are single-use
      await db.query('update public.lwd_users set password_hash = $2, recovery_hash = $3, password_changed_at = $4 where id = $1', [user.id, await hasher.hash(newPassword), await sha256Hex(normaliseRecoveryCode(nextCode)), iso(now())]);
      await db.query('delete from public.lwd_sessions where user_id = $1', [user.id]); // sign out everywhere
      await clear(`recover:user:${norm}`);
      await clear(`login:user:${norm}`);
      const session = await createSession(user.id, b.remember === true);
      return { status: 200, json: { ...session, user: publicUser(user), recoveryCode: nextCode } };
    }

    // The scheduler (the database's own cron) calls this with the shared secret; it is not a browser route.
    if (path === 'cron/tick' && method === 'POST') {
      const given = req.headers.get('x-cron-secret') ?? '';
      if (!config.cronSecret || given.length !== config.cronSecret.length || (await sha256Hex(given)) !== (await sha256Hex(config.cronSecret))) throw new HttpError(403, 'forbidden', 'Not allowed.');
      return { status: 200, json: await tick() };
    }

    // ── authenticated routes ──
    const { user, tokenHash } = await auth(req);

    if (path === 'me' && method === 'GET') return { status: 200, json: { user: publicUser(user) } };

    // ── phone notifications: each device opts in and can opt out ──
    if (path === 'push/key' && method === 'GET') return { status: 200, json: { key: config.push?.publicKey ?? null } };
    if (path === 'push/subscribe' && method === 'POST') {
      if (!config.push) throw new HttpError(503, 'push_off', 'Notifications are not set up on this server yet.');
      const b = await body(req);
      const endpoint = str(b.endpoint);
      const keys = (b.keys && typeof b.keys === 'object' ? b.keys : {}) as Record<string, unknown>;
      const p256dh = str(keys.p256dh), authKey = str(keys.auth);
      if (!validEndpoint(endpoint, config.push.hosts ?? PUSH_HOSTS) || !/^[A-Za-z0-9_-]{80,100}$/.test(p256dh) || !/^[A-Za-z0-9_-]{16,44}$/.test(authKey)) throw new HttpError(400, 'invalid', 'That is not a notification subscription.');
      const hash = await sha256Hex(endpoint);
      // One row per device: if someone else was signed in on this phone before, it now belongs to this account.
      await db.query('insert into public.lwd_push (endpoint_hash, user_id, endpoint, p256dh, auth, created_at) values ($1, $2, $3, $4, $5, $6) on conflict (endpoint_hash) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth', [hash, user.id, endpoint, p256dh, authKey, iso(now())]);
      await db.query('delete from public.lwd_push where user_id = $1 and endpoint_hash not in (select endpoint_hash from public.lwd_push where user_id = $1 order by created_at desc limit $2)', [user.id, MAX_DEVICES]);
      if (b.test === true) await notify([user.id], { title: 'Notifications are on', body: 'This is how Learning with Dina will reach you on this device.', url: '', tag: 'test' });
      return { status: 200, json: { ok: true } };
    }
    if (path === 'push/unsubscribe' && method === 'POST') {
      const b = await body(req);
      await db.query('delete from public.lwd_push where user_id = $1 and endpoint_hash = $2', [user.id, await sha256Hex(str(b.endpoint))]);
      return { status: 204 };
    }
    if (path === 'push/status' && method === 'GET') {
      const rows = await db.query<{ n: number }>('select count(*)::int as n from public.lwd_push where user_id = $1', [user.id]);
      return { status: 200, json: { enabled: !!config.push, devices: Number(rows[0]?.n ?? 0) } };
    }

    // ── the daily reminder: a time of day this person chose, in their own time zone ──
    if (path === 'reminder' && method === 'GET') {
      const rows = await db.query<{ enabled: boolean; minute_of_day: number; tz: string }>('select enabled, minute_of_day, tz from public.lwd_reminders where user_id = $1', [user.id]);
      const r = rows[0];
      const m = r ? Number(r.minute_of_day) : 18 * 60;
      return { status: 200, json: { enabled: !!r?.enabled, time: `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, tz: r?.tz ?? null, available: !!config.push && !!config.cronSecret } };
    }
    if (path === 'reminder' && method === 'PUT') {
      const b = await body(req);
      const t = str(b.time).match(/^([01]\d|2[0-3]):([0-5]\d)$/);
      const tz = str(b.tz).slice(0, 64);
      if (!t || !localParts(now(), tz)) throw new HttpError(400, 'invalid', 'Choose a time of day.');
      const minute = Number(t[1]) * 60 + Number(t[2]);
      // Changing the time clears "already sent today", unless the new time has already passed today.
      const local = localParts(now(), tz)!;
      await db.query('insert into public.lwd_reminders (user_id, enabled, minute_of_day, tz, last_sent, updated_at) values ($1, $2, $3, $4, $5, $6) on conflict (user_id) do update set enabled = excluded.enabled, minute_of_day = excluded.minute_of_day, tz = excluded.tz, last_sent = excluded.last_sent, updated_at = excluded.updated_at',
        [user.id, b.enabled === true, minute, tz, local.minutes >= minute ? local.date : null, iso(now())]);
      return { status: 200, json: { enabled: b.enabled === true, time: t[0], tz } };
    }

    // ── problem reports: the app tells the administrator when something broke on this person's device ──
    if (path === 'report' && method === 'POST') {
      const b = await body(req);
      const kind = ['crash', 'error', 'voice', 'note'].includes(str(b.kind)) ? str(b.kind) : 'note';
      const message = str(b.message).trim().slice(0, 300);
      if (!message) throw new HttpError(400, 'invalid', 'Nothing to report.');
      const bucket = `report:${user.id}`;
      if ((await failures(bucket, DAY)) >= 30) return { status: 200, json: { ok: true, stored: false } }; // a looping fault must not fill the table
      const same = await db.query('select 1 from public.lwd_reports where user_id = $1 and message = $2 and at > $3 limit 1', [user.id, message, iso(now() - 10 * MIN)]);
      if (same.length) return { status: 200, json: { ok: true, stored: false } };
      await db.query('insert into public.lwd_attempts (bucket, at) values ($1, $2)', [bucket, iso(now())]);
      await db.query('insert into public.lwd_reports (user_id, at, kind, message, page, detail, device, build) values ($1, $2, $3, $4, $5, $6, $7, $8)', [user.id, iso(now()), kind, message, str(b.where).slice(0, 80), str(b.detail).slice(0, 1500), str(b.device).slice(0, 300), str(b.build).slice(0, 40)]);
      // The administrator's phone hears about pages that stopped, at most once an hour.
      if (kind === 'crash' && (await failures('push:report', 60 * MIN)) === 0) {
        await db.query('insert into public.lwd_attempts (bucket, at) values ($1, $2)', ['push:report', iso(now())]);
        const adminIds = (await db.query<{ id: string }>("select id from public.lwd_users where role = 'admin'")).map((x) => x.id);
        await notify(adminIds, { title: `A page stopped for ${user.first_name}`, body: clip(message, 110), url: '#/admin', tag: 'report' });
      }
      return { status: 200, json: { ok: true, stored: true } };
    }

    if (path === 'logout' && method === 'POST') {
      await db.query('delete from public.lwd_sessions where token_hash = $1', [tokenHash]);
      return { status: 204 };
    }

    if (path === 'change-password' && method === 'POST') {
      const b = await body(req);
      await throttle(`login:user:${normaliseUsername(user.username)}`, `login:ip:${ip}`);
      if (!(await hasher.verify(str(b.currentPassword), user.password_hash))) {
        await fail(`login:user:${normaliseUsername(user.username)}`, `login:ip:${ip}`);
        throw new HttpError(401, 'bad_credentials', 'Your current password is incorrect.');
      }
      const err = validatePassword(str(b.newPassword), user.username);
      if (err) throw new HttpError(400, 'invalid', err);
      await db.query('update public.lwd_users set password_hash = $2, password_changed_at = $3 where id = $1', [user.id, await hasher.hash(str(b.newPassword)), iso(now())]);
      await db.query('delete from public.lwd_sessions where user_id = $1 and token_hash <> $2', [user.id, tokenHash]); // other devices must log in again
      return { status: 200, json: { ok: true } };
    }

    if (path === 'recovery-code' && method === 'POST') {
      const b = await body(req);
      if (!(await hasher.verify(str(b.password), user.password_hash))) {
        await fail(`login:user:${normaliseUsername(user.username)}`, `login:ip:${ip}`);
        throw new HttpError(401, 'bad_credentials', 'Your password is incorrect.');
      }
      const code = newRecoveryCode();
      await db.query('update public.lwd_users set recovery_hash = $2 where id = $1', [user.id, await sha256Hex(normaliseRecoveryCode(code))]);
      return { status: 200, json: { recoveryCode: code } };
    }

    if (path === 'progress' && method === 'GET') {
      const rows = await db.query<{ data: unknown; version: number; updated_at: string | Date }>('select data, version, updated_at from public.lwd_progress where user_id = $1', [user.id]);
      const r = rows[0];
      return { status: 200, json: r ? { data: typeof r.data === 'string' ? JSON.parse(r.data) : r.data, version: r.version, updatedAt: new Date(r.updated_at).toISOString() } : { data: null, version: 0, updatedAt: null } };
    }

    if (path === 'progress' && method === 'PUT') {
      const b = await body(req);
      const baseVersion = Number(b.baseVersion);
      if (!Number.isInteger(baseVersion) || baseVersion < 0) throw new HttpError(400, 'invalid', 'Missing baseVersion.');
      if (!b.data || typeof b.data !== 'object' || Array.isArray(b.data)) throw new HttpError(400, 'invalid', 'Missing progress data.');
      const device = str(b.deviceId).slice(0, 64);
      const data = JSON.stringify(b.data);
      let rows: { version: number; updated_at: string | Date }[];
      if (baseVersion === 0) {
        rows = await db.query('insert into public.lwd_progress (user_id, data, version, updated_at, updated_by) values ($1, $2::jsonb, 1, $3, $4) on conflict (user_id) do nothing returning version, updated_at', [user.id, data, iso(now()), device]);
      } else {
        rows = await db.query('update public.lwd_progress set data = $2::jsonb, version = version + 1, updated_at = $3, updated_by = $4 where user_id = $1 and version = $5 returning version, updated_at', [user.id, data, iso(now()), device, baseVersion]);
      }
      if (!rows[0]) {
        const cur = await db.query<{ data: unknown; version: number; updated_at: string | Date }>('select data, version, updated_at from public.lwd_progress where user_id = $1', [user.id]);
        const c = cur[0];
        throw new HttpError(409, 'conflict', 'Your progress changed on another device.', c ? { data: typeof c.data === 'string' ? JSON.parse(c.data) : c.data, version: c.version, updatedAt: new Date(c.updated_at).toISOString() } : { data: null, version: 0 });
      }
      return { status: 200, json: { version: rows[0].version, updatedAt: new Date(rows[0].updated_at).toISOString() } };
    }

    if (path === 'delete-account' && method === 'POST') {
      const b = await body(req);
      if (!(await hasher.verify(str(b.password), user.password_hash))) {
        await fail(`login:user:${normaliseUsername(user.username)}`, `login:ip:${ip}`);
        throw new HttpError(401, 'bad_credentials', 'Your password is incorrect.');
      }
      await db.query('delete from public.lwd_users where id = $1', [user.id]); // cascades to sessions, progress and platform records
      return { status: 204 };
    }

    // ── teaching platform ──
    // One teacher (the configured username) and her students (every other account).
    // Records: bookings, homework, feedback and activity, stored as JSON per row and
    // scoped by role: a student reads/writes only rows where student_id = self (and
    // may only log activity or submit homework); the teacher reads all and writes all.
    const isAdmin = user.role === 'admin';
    const isTeacher = user.role === 'teacher' || isAdmin; // the admin can do everything the teacher can
    const KINDS = ['booking', 'homework', 'feedback', 'activity', 'invoice', 'config', 'credit', 'student', 'lesson', 'lessonwork', 'resource', 'request', 'message', 'notice', 'contentreq'];
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const parseRow = (r: { data: unknown }) => (typeof r.data === 'string' ? JSON.parse(r.data) : r.data) as Record<string, unknown>;
    // Lesson requests: the teacher whose hours students ask for, her hours, and the times already taken.
    const mainTeacher = async () => (await db.query<{ id: string }>("select id from public.lwd_users where role = 'teacher' order by created_at limit 1"))[0]?.id ?? null;
    const availabilityOf = async (teacherId: string) => { const rows = await db.query<{ data: unknown }>("select data from public.lwd_platform where kind = 'config' and id = $1", [`config-${teacherId}`]); return cleanAvailability(rows[0] ? parseRow(rows[0]).availability : null); };
    const busyTimes = async (teacherId: string, ...exceptIds: string[]): Promise<Busy[]> => {
      const rows = await db.query<{ data: unknown; kind: string }>("select data, kind from public.lwd_platform where (kind = 'booking' and teacher_id = $1) or kind = 'request'", [teacherId]);
      return rows.map((r) => ({ kind: r.kind, d: parseRow(r) })).filter(({ kind, d }) => !exceptIds.includes(str(d.id)) && (kind === 'booking' ? d.status === 'scheduled' : d.status === 'pending')).map(({ d }) => ({ startsAt: str(d.startsAt), durationMin: Number(d.durationMin) || 0 }));
    };
    // A lesson a student asks to move: theirs (any lesson, for the teacher), still booked, and not started yet.
    const lessonToMove = async (bookingId: string) => {
      const rows = await db.query<{ data: unknown }>("select data from public.lwd_platform where kind = 'booking' and id = $1 and (student_id = $2 or $3::boolean)", [bookingId, user.id, isTeacher]);
      if (!rows[0]) throw new HttpError(404, 'not_found', 'Lesson not found.');
      const bk = parseRow(rows[0]);
      if (bk.status !== 'scheduled') throw new HttpError(400, 'invalid', 'That lesson is not booked any more.');
      if (!(Date.parse(str(bk.startsAt)) > now())) throw new HttpError(400, 'invalid', 'That lesson has already started.');
      return bk;
    };
    const studentExists = async (id: string) => UUID.test(id) && (await db.query("select 1 from public.lwd_users where id = $1 and role = 'student'", [id])).length > 0;
    const qs = new URL(req.url).searchParams;

    if (path === 'platform/people' && method === 'GET') {
      const rows = isTeacher
        ? await db.query<{ id: string; username: string; first_name: string }>("select id, username, first_name from public.lwd_users where role = 'student' order by lower(first_name), username_norm")
        : [{ id: user.id, username: user.username, first_name: user.first_name }];
      return { status: 200, json: { people: rows.map((r) => ({ id: r.id, username: r.username, firstName: r.first_name, role: r.id === user.id ? user.role : 'student' })) } };
    }

    if (path === 'platform/students' && method === 'POST') {
      // The teacher creates a student's account and passes on the login details (the student can change the password later).
      if (!isTeacher) throw new HttpError(403, 'forbidden', 'Only the teacher can add students.');
      const b = await body(req);
      const username = str(b.username).trim();
      const firstName = str(b.firstName).trim();
      const generated = !str(b.password);
      const password = generated ? temporaryPassword() : str(b.password);
      const err = validateUsername(username) ?? validateFirstName(firstName) ?? validatePassword(password, username);
      if (err) throw new HttpError(400, 'invalid', err);
      const norm = normaliseUsername(username);
      if ((await db.query('select 1 from public.lwd_users where username_norm = $1', [norm])).length) throw new HttpError(409, 'username_taken', 'That username is already taken — try another.');
      const recoveryCode = newRecoveryCode();
      let made: UserRow;
      try {
        made = (await db.query<UserRow>(
          "insert into public.lwd_users (username, username_norm, first_name, password_hash, recovery_hash, created_at, password_changed_at, role) values ($1, $2, $3, $4, $5, $6, $6, 'student') returning id, username, first_name, password_hash, recovery_hash, role",
          [username, norm, firstName, await hasher.hash(password), await sha256Hex(normaliseRecoveryCode(recoveryCode)), iso(now())],
        ))[0];
      } catch (e) {
        if (String((e as Error).message).includes('unique') || String((e as { code?: string }).code) === '23505') throw new HttpError(409, 'username_taken', 'That username is already taken — try another.');
        throw e;
      }
      return { status: 201, json: { user: publicUser(made), recoveryCode, ...(generated ? { password } : {}) } };
    }

    const progressOf = path.match(/^platform\/progress\/([0-9a-f-]{36})$/i);
    if (progressOf && method === 'GET') {
      const sid = progressOf[1];
      if (sid !== user.id && !isTeacher) throw new HttpError(403, 'forbidden', 'You can only see your own progress.');
      if (sid !== user.id && !(await studentExists(sid))) throw new HttpError(404, 'not_found', 'Unknown student.');
      const rows = await db.query<{ data: unknown; updated_at: string | Date }>('select data, updated_at from public.lwd_progress where user_id = $1', [sid]);
      const r = rows[0];
      return { status: 200, json: r ? { data: parseRow(r), updatedAt: new Date(r.updated_at).toISOString() } : { data: null, updatedAt: null } };
    }

    // ── the teacher's files (PDFs and photos attached to homework or kept in a student's learning bank) ──
    // Which rows point at a file: a learning-bank item, or homework with the file attached.
    // The database driver in production stores a row's data as a JSON *string* (see the lesson room below), and a
    // string has no fields to look inside, so each row is unwrapped first. Without that no row ever matched on the
    // live site: a student was told "That file is not available" for a file sitting in their own learning bank.
    const DATA = "(case when jsonb_typeof(data) = 'string' then (data #>> '{}')::jsonb else data end)";
    const fileRefs = (fileId: string, studentId?: string) => db.query(
      `select 1 from public.lwd_platform where ((kind = 'resource' and ${DATA}->'file'->>'id' = $1) or (kind = 'homework' and ${DATA}->'activity'->'files' @> $2::jsonb))${studentId ? ' and student_id = $3' : ''} limit 1`,
      studentId ? [fileId, JSON.stringify([{ id: fileId }]), studentId] : [fileId, JSON.stringify([{ id: fileId }])]);
    const filesIn = (kind: string, d: Record<string, unknown>): string[] => {
      const list = kind === 'resource' ? [d.file] : kind === 'homework' ? ((d.activity as Record<string, unknown> | undefined)?.files as unknown[] | undefined) ?? [] : [];
      return (Array.isArray(list) ? list : []).map((f) => str((f as Record<string, unknown> | null)?.id)).filter((id) => FILE_ID.test(id));
    };

    if (path === 'platform/files' && method === 'POST') {
      if (!isTeacher) throw new HttpError(403, 'forbidden', 'Only the teacher can upload files.');
      if (!config.files) throw new HttpError(503, 'files_off', 'File uploads are not switched on yet.');
      const b = await body(req);
      const name = str(b.name).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 120), mime = str(b.mime), size = Number(b.size);
      if (!name || !FILE_TYPES.includes(mime)) throw new HttpError(400, 'invalid', 'Upload a PDF, a photo, or a Word, PowerPoint or Excel file.');
      if (!(size > 0) || size > FILE_MAX_BYTES) throw new HttpError(400, 'invalid', 'That file is too big. The limit is 20 MB.');
      const id = `f-${crypto.randomUUID()}`;
      return { status: 201, json: { file: { id, name, mime, size }, uploadUrl: await config.files.signUpload(id) } };
    }

    const fileOf = path.match(/^platform\/files\/([A-Za-z0-9-]{1,64})$/);
    if (fileOf && method === 'GET') {
      const id = fileOf[1];
      if (!FILE_ID.test(id)) throw new HttpError(400, 'invalid', 'Bad file id.');
      if (!config.files) throw new HttpError(503, 'files_off', 'File uploads are not switched on yet.');
      // The teacher can open any file; a student only one that their own homework or learning bank points at.
      if (!isTeacher && !(await fileRefs(id, user.id)).length) throw new HttpError(404, 'not_found', 'That file is not available.');
      return { status: 200, json: { url: await config.files.signDownload(id, 3600) } };
    }

    // The lessons a student can ask for: free slots only, never who has the other times.
    if (path === 'platform/slots' && method === 'GET') {
      const teacherId = isTeacher ? user.id : await mainTeacher();
      if (!teacherId) return { status: 200, json: { open: false, slots: [] } };
      const av = await availabilityOf(teacherId);
      const open = av.open && av.weekly.length > 0;
      // ?move=<lesson id>: the times that lesson could move to (its own length, and its own time counts as free).
      const moveOf = qs.get('move') ?? '';
      const moving = moveOf ? await lessonToMove(moveOf) : null;
      const length = moving ? Number(moving.durationMin) || av.slotMin : av.slotMin;
      const busy = open ? await busyTimes(teacherId, ...(moving ? [moveOf] : [])) : [];
      // `free` is her free time for students to choose from; `slots` (fixed lessons) is kept for older copies of the app.
      const free = open ? freeWindows(av, busy, now()) : [];
      const slots = open ? freeSlots(av, busy, now(), 300, length) : [];
      return { status: 200, json: { open, slotMin: av.slotMin, stepMin: av.stepMin, lengths: moving ? [length] : av.lengths, tz: av.tz, weeksAhead: av.weeksAhead, noticeHours: av.noticeHours, formats: av.formats, moves: true, ...(av.inPersonNote ? { inPersonNote: av.inPersonNote } : {}), ...(moving ? { moving: { id: moveOf, startsAt: str(moving.startsAt), durationMin: Number(moving.durationMin) } } : {}), free, slots } };
    }

    // ── the AI reader for the teacher's own homework ──
    // The teacher uses it for any student's homework and has nothing to manage. The switch is the administrator's
    // (Admin page). Every read is a row in lwd_ai_reads, and this month's rows are the count against the monthly
    // limit, so the reader stops at a set number of reads whatever the AI provider's account allows. Both live in
    // tables of their own (migration 20261210000000) that no general record route can reach.
    if (path.startsWith('platform/ai')) {
      const monthStart = `${iso(now()).slice(0, 7)}-01T00:00:00.000Z`;
      const switchedOn = async () => { const sw = await db.query<{ is_on: boolean }>('select is_on from public.lwd_ai_state where id = 1'); return sw[0] ? sw[0].is_on !== false : true; };
      // What went wrong with a call, in words for the person waiting, and whether the provider turned it away before
      // doing any work (then nothing was charged, and it is not counted).
      const failure = (e: unknown) => {
        const code = Number((e as { status?: number }).status), said = String((e as Error)?.message ?? '');
        const message = code === 402 || /credit balance|billing/i.test(said) ? 'The AI account is out of credit or has a billing problem. Tell the administrator.'
          : code === 401 || code === 403 ? 'The AI’s key is not being accepted. Tell the administrator.'
          : code === 404 ? 'The AI model is not available to this account. Tell the administrator.'
          : code === 413 ? 'That is too big for the AI. Try fewer or smaller files.'
          : code === 400 || code === 422 ? 'The AI could not take that. Try a PDF, a clearer photo or fewer pages.'
          : code === 429 ? 'The AI is busy, or the spending limit on the AI account has been reached. Try again in a few minutes.'
          : /timed? ?out|timeout|abort/i.test(`${(e as Error)?.name ?? ''} ${said}`) ? 'The AI took too long. Try again with less.'
          : 'The AI service is busy. Try again in a minute.';
        return { message, turnedAway: [400, 401, 402, 403, 404, 413, 422, 429].includes(code) };
      };

      // ── the helper on a student's own pages: off until the administrator turns it on for that student, with a
      // monthly limit of their own, counted apart from the teacher's reads ──
      const tutorRow = async (studentId: string) => (await db.query<{ monthly_limit: number | string }>('select monthly_limit from public.lwd_ai_students where student_id = $1', [studentId]))[0];
      const tutorUsed = async (studentId: string) => Number((await db.query<{ n: number | string }>("select count(*)::int as n from public.lwd_ai_reads where user_id = $1 and kind <> 'worksheet' and at >= $2", [studentId, monthStart]))[0]?.n ?? 0);

      if (path === 'platform/ai/me' && method === 'GET') {
        const row = await tutorRow(user.id);
        return { status: 200, json: { available: !!config.ai && !!row && (await switchedOn()), used: row ? await tutorUsed(user.id) : 0, limit: row ? Number(row.monthly_limit) : 0 } };
      }

      if (path === 'platform/ai/tutor' && method === 'POST') {
        if (!config.ai) throw new HttpError(503, 'ai_off', 'The AI helper is not set up yet.');
        const row = await tutorRow(user.id);
        if (!row || !(await switchedOn())) throw new HttpError(403, 'ai_off', 'The AI helper is not switched on for you.');
        const cap = Number(row.monthly_limit);
        const built = tutorRequest(await body(req));
        if (!built) throw new HttpError(400, 'invalid', 'There is nothing there for the AI helper to work on.');
        // Counted and checked against this student's limit in one statement, before anything is spent.
        const counted = await db.query<{ id: number | string }>("insert into public.lwd_ai_reads (user_id, at, kind) select $1, $2, $3 where (select count(*) from public.lwd_ai_reads where user_id = $1 and kind <> 'worksheet' and at >= $4) < $5 returning id", [user.id, iso(now()), built.kind, monthStart, cap]);
        if (!counted[0]) throw new HttpError(429, 'ai_limit', `You have used this month’s AI help (${cap}). It starts again next month.`);
        let res: Awaited<ReturnType<AiClient['create']>>;
        try {
          const { request } = built;
          res = await config.ai.client.create({ model: config.ai.studentModel ?? config.ai.model ?? AI_MODEL, max_tokens: request.maxTokens, system: request.system, messages: [{ role: 'user', content: request.content }], output_config: { effort: 'low', ...(request.schema ? { format: { type: 'json_schema', schema: request.schema } } : {}) } });
        } catch (e) {
          console.error('ai: helper call failed', e);
          const f = failure(e);
          if (f.turnedAway) await db.query('delete from public.lwd_ai_reads where id = $1', [counted[0].id]).catch(() => undefined);
          throw new HttpError(502, 'ai_failed', f.message);
        }
        if (res.stop_reason === 'refusal') throw new HttpError(422, 'ai_declined', 'The AI helper would not answer that. Ask Dina instead.');
        const result = tutorResult(built.kind, res.content.filter((c) => c.type === 'text').map((c) => c.text ?? '').join(''));
        if (!result) throw new HttpError(502, 'ai_failed', 'The AI helper gave an answer that could not be used. Try again.');
        return { status: 200, json: { ...result, used: await tutorUsed(user.id), limit: cap } };
      }

      if (!isTeacher) throw new HttpError(403, 'forbidden', 'Only the teacher can use this.');

      // Which students have the helper, and each one's limit and use this month: the administrator's to see and set.
      if (path === 'platform/ai/students') {
        if (!isAdmin) throw new HttpError(403, 'forbidden', 'Only the administrator can change who has the AI helper.');
        if (method === 'POST') {
          const b = await body(req);
          const sid = str(b.studentId);
          if (!UUID.test(sid)) throw new HttpError(400, 'invalid', 'Choose a student.');
          if (b.on === false) await db.query('delete from public.lwd_ai_students where student_id = $1', [sid]);
          else {
            if (!(await studentExists(sid))) throw new HttpError(404, 'not_found', 'Unknown student.');
            const wanted = Number(b.monthlyLimit);
            const cap = Number.isFinite(wanted) && wanted >= 0 ? Math.min(5000, Math.floor(wanted)) : null;
            await db.query('insert into public.lwd_ai_students (student_id, monthly_limit, updated_at) values ($1, $2, $3) on conflict (student_id) do update set monthly_limit = coalesce($4, public.lwd_ai_students.monthly_limit), updated_at = excluded.updated_at', [sid, cap ?? TUTOR_MONTHLY_LIMIT, iso(now()), cap]);
          }
        } else if (method !== 'GET') throw new HttpError(404, 'not_found', 'Not found.');
        const rows = await db.query<{ student_id: string; monthly_limit: number | string; used: number | string }>("select s.student_id, s.monthly_limit, (select count(*)::int from public.lwd_ai_reads r where r.user_id = s.student_id and r.kind <> 'worksheet' and r.at >= $1) as used from public.lwd_ai_students s order by s.updated_at", [monthStart]);
        return { status: 200, json: { students: rows.map((r) => ({ studentId: r.student_id, monthlyLimit: Number(r.monthly_limit), used: Number(r.used) })) } };
      }

      const limit = config.ai?.monthlyLimit ?? AI_MONTHLY_LIMIT;
      const readState = async () => {
        const n = await db.query<{ n: number | string }>("select count(*)::int as n from public.lwd_ai_reads where kind = 'worksheet' and at >= $1", [monthStart]);
        return { on: await switchedOn(), used: Number(n[0]?.n ?? 0) };
      };
      type AiState = Awaited<ReturnType<typeof readState>>;
      const status = (st: AiState) => ({ available: !!config.ai, on: st.on, used: st.used, limit });

      if (path === 'platform/ai' && method === 'GET') return { status: 200, json: status(await readState()) };

      if (path === 'platform/ai/switch' && method === 'POST') {
        // Off and on is the administrator's decision (it is about what is spent); the teacher is not offered it.
        if (!isAdmin) throw new HttpError(403, 'forbidden', 'Only the administrator can switch the AI reader on or off.');
        const b = await body(req);
        await db.query('insert into public.lwd_ai_state (id, is_on, updated_at, updated_by) values (1, $1, $2, $3) on conflict (id) do update set is_on = excluded.is_on, updated_at = excluded.updated_at, updated_by = excluded.updated_by', [b.on === true, iso(now()), user.id]);
        return { status: 200, json: status(await readState()) };
      }

      if (path === 'platform/ai/worksheet' && method === 'POST') {
        if (!config.ai) throw new HttpError(503, 'ai_off', 'The AI reader is not set up yet.');
        const gate = (st: AiState) => {
          if (!st.on) throw new HttpError(403, 'ai_off', 'The AI reader is switched off.');
          if (st.used >= limit) throw new HttpError(429, 'ai_limit', `The AI reader has reached this month’s limit of ${limit} reads. It starts again next month.`);
        };
        gate(await readState());
        const b = await body(req);
        const task = str(b.task).trim().slice(0, 2000);
        const sentFiles = (Array.isArray(b.files) ? b.files : []) as Record<string, unknown>[];
        const list = sentFiles.slice(0, AI_MAX_FILES);
        if (!task && !list.length) throw new HttpError(400, 'invalid', 'Upload a file or type the task first.');
        const content: Record<string, unknown>[] = [];
        // Files left out of the read, each with the reason, for the teacher (never sent to the model).
        const unread: string[] = sentFiles.slice(AI_MAX_FILES, 40).map((f) => `${clip(f?.name, 120) || 'file'} (one read takes up to ${AI_MAX_FILES} files)`);
        const get = config.ai.fetch ?? fetch;
        const mb = (n: number) => `${(n / 1_048_576).toFixed(1)} MB`;
        let total = 0;
        for (const f of list) {
          const id = str(f.id), name = clip(f.name, 120) || 'file', mime = str(f.mime), role = f.role === 'learning' ? 'LEARNING' : 'QUESTIONS';
          if (!FILE_ID.test(id) || !FILE_TYPES.includes(mime)) throw new HttpError(400, 'invalid', 'One of the files could not be used.');
          const given = str(f.text).slice(0, AI_MAX_TEXT);
          const direct = mime === 'application/pdf' ? 'document' : ['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(mime) ? 'image' : null;
          let block: Record<string, unknown> | null = null;
          let why = direct ? 'it could not be fetched' : /wordprocessingml|text\/plain/.test(mime) ? 'no text could be read from it' : 'the AI reads PDFs, photos (JPG, PNG), Word (.docx) and text files';
          if (direct && config.files) {
            // The model reads a PDF or a photo itself (layout, tables, a scan), straight from the file store. A long
            // PDF is charged by the page and a big photo is refused by the model, so both are left out with the reason.
            const pages = Number(f.pages) || 0;
            if (direct === 'document' && pages > AI_MAX_PAGES) why = `it has ${pages} pages and the AI reads PDFs of up to ${AI_MAX_PAGES}: upload just the pages you need`;
            else {
              try {
                const res = await get(await config.files.signDownload(id, 120));
                const bytes = res.ok ? new Uint8Array(await res.arrayBuffer()) : null;
                const cap = direct === 'image' ? AI_MAX_IMAGE_BYTES : AI_MAX_PDF_BYTES;
                if (!bytes || !bytes.length) why = 'it could not be fetched';
                else if (bytes.length > cap) why = `it is ${mb(bytes.length)} and the AI reads ${direct === 'image' ? 'photos' : 'PDFs'} of up to ${mb(cap)}`;
                else if (direct === 'document' && roughPdfPages(bytes) > AI_MAX_PAGES) why = `it has ${roughPdfPages(bytes)} pages and the AI reads PDFs of up to ${AI_MAX_PAGES}: upload just the pages you need`;
                else if (total + bytes.length > AI_MAX_TOTAL_BYTES) why = `together the files are over ${mb(AI_MAX_TOTAL_BYTES)}: read fewer at once`;
                else { total += bytes.length; block = { type: direct, source: { type: 'base64', media_type: mime, data: base64(bytes) } }; }
              } catch (e) { console.error('ai: file read failed', e); }
            }
          }
          if (!block && !direct && given.trim()) block = { type: 'text', text: given };
          if (!block) { unread.push(`${name} (${why})`); continue; }
          // The file's name stays here: it often carries a student's name, and the model does not need it.
          content.push({ type: 'text', text: `File ${list.indexOf(f) + 1}, marked ${role}:` }, block);
        }
        if (!content.length && !task) throw new HttpError(400, 'invalid', `Nothing could be read. ${unread.join('; ')}.`);
        if (task) content.push({ type: 'text', text: `The task the teacher typed: ${task}` });
        content.push({ type: 'text', text: 'Return the draft as JSON.' });
        // Fetching the files takes a moment: the switch and the limit are looked at again just before anything is spent.
        gate(await readState());
        // Counted before the call, so a read that is cut off or times out still counts toward the limit. The count is
        // taken and checked in one statement, so reads sent at the same moment cannot all slip under the limit.
        const counted = await db.query<{ id: number | string }>("insert into public.lwd_ai_reads (user_id, at, kind) select $1, $2, 'worksheet' where (select count(*) from public.lwd_ai_reads where kind = 'worksheet' and at >= $3) < $4 returning id", [user.id, iso(now()), monthStart, limit]);
        if (!counted[0]) throw new HttpError(429, 'ai_limit', `The AI reader has reached this month’s limit of ${limit} reads. It starts again next month.`);
        let res: Awaited<ReturnType<AiClient['create']>>;
        try {
          res = await config.ai.client.create({ model: config.ai.model ?? AI_MODEL, max_tokens: 8000, system: WORKSHEET_SYSTEM, messages: [{ role: 'user', content }], output_config: { effort: 'low', format: { type: 'json_schema', schema: WORKSHEET_SCHEMA } } });
        } catch (e) {
          console.error('ai: call failed', e);
          // The provider turned the request away before doing any work: nothing was charged, so it is not counted.
          const f = failure(e);
          if (f.turnedAway) await db.query('delete from public.lwd_ai_reads where id = $1', [counted[0].id]).catch(() => undefined);
          const message = /took too long/.test(f.message) ? 'The AI reader took too long. Try fewer pages, or read the questions on their own.' : f.message.replace('The AI could not take that.', 'The AI could not take one of these files.').replace('That is too big for the AI. Try fewer or smaller files.', 'These files are too big for the AI reader together. Read fewer or smaller files.');
          throw new HttpError(502, 'ai_failed', message);
        }
        if (res.stop_reason === 'refusal') throw new HttpError(422, 'ai_declined', 'The AI reader would not read this material. You can still assign it as it is.');
        const draft = parseDraft(res.content.filter((c) => c.type === 'text').map((c) => c.text ?? '').join(''));
        if (!draft) throw new HttpError(502, 'ai_failed', res.stop_reason === 'max_tokens' ? 'That was too long for the AI reader. Try fewer pages.' : 'The AI reader gave an answer that could not be used. Try again.');
        return { status: 200, json: { draft, unread, ...status(await readState()) } };
      }
    }

    if (path === 'platform/records' && method === 'GET') {
      const kind = qs.get('kind') ?? '';
      if (!KINDS.includes(kind)) throw new HttpError(400, 'invalid', 'Unknown record kind.');
      const sid = qs.get('studentId');
      if (sid && !UUID.test(sid)) throw new HttpError(400, 'invalid', 'Bad student id.');
      const params: unknown[] = [kind];
      let where = 'kind = $1';
      if (!isTeacher || kind === 'notice') { params.push(user.id); where += ` and student_id = $${params.length}`; }
      else if (sid) { params.push(sid); where += ` and student_id = $${params.length}`; }
      const rows = await db.query<{ data: unknown }>(`select data from public.lwd_platform where ${where} order by updated_at desc limit 2000`, params);
      if (kind === 'lesson' && !isTeacher) {
        // A student is given each plan only as far as it has been opened to them.
        const works = (await db.query<{ data: unknown }>("select data from public.lwd_platform where kind = 'lessonwork' and student_id = $1", [user.id])).map((x) => parseRow(x) as unknown as LessonWork);
        return { status: 200, json: { records: rows.map((x) => parseRow(x) as unknown as LessonPlan).map((plan) => studentView(plan, works.find((w) => w.lessonId === plan.id) ?? null)) } };
      }
      return { status: 200, json: { records: rows.map(parseRow) } };
    }

    if (path === 'platform/records' && method === 'PUT') {
      const b = await body(req);
      const kind = str(b.kind);
      const id = str(b.id);
      const studentId = str(b.studentId) || user.id;
      if (!KINDS.includes(kind)) throw new HttpError(400, 'invalid', 'Unknown record kind.');
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) throw new HttpError(400, 'invalid', 'Bad record id.');
      if (!UUID.test(studentId)) throw new HttpError(400, 'invalid', 'Bad student id.');
      if (!b.data || typeof b.data !== 'object' || Array.isArray(b.data)) throw new HttpError(400, 'invalid', 'Missing record data.');
      if (kind === 'lessonwork') throw new HttpError(403, 'forbidden', 'Answers are recorded by the lesson itself.');
      if (kind === 'notice') throw new HttpError(403, 'forbidden', 'Updates are written by the app itself.');
      if (!isTeacher) {
        if ((kind !== 'activity' && kind !== 'request' && kind !== 'message') || studentId !== user.id) throw new HttpError(403, 'forbidden', 'Only the teacher can do that.');
      } else if (kind === 'config') {
        if (studentId !== user.id) throw new HttpError(400, 'invalid', 'Settings belong to the teacher.'); // the teacher's own row
      } else if (kind === 'contentreq') {
        if (studentId !== user.id && !isAdmin) throw new HttpError(400, 'invalid', 'A request belongs to the teacher who made it.'); // the teacher's own row; the administrator answers it
      } else if (!(await studentExists(studentId))) throw new HttpError(404, 'not_found', 'Unknown student.');
      if (kind === 'student' && id !== `student-${studentId}`) throw new HttpError(400, 'invalid', 'A student has one settings row.'); // one row per student, so a stale ceiling can never shadow a newer one
      if (kind === 'student') {
        // The level range: "up to" (maxLevel) and "from" (minLevel), the same check as in the app.
        const d = b.data as Record<string, unknown>;
        const problem = levelRangeProblem(d.minLevel, d.maxLevel);
        if (problem) throw new HttpError(400, 'invalid', problem);
      }
      const before = await db.query<{ data: unknown }>('select data from public.lwd_platform where id = $1 and kind = $2', [id, kind]);
      const prev = before[0] ? parseRow(before[0]) : null;
      let rec: Record<string, unknown> = { ...(b.data as Record<string, unknown>), id, studentId };
      if (kind !== 'activity') rec.teacherId = user.id; // never trust the client's teacherId
      let messageEvent: 'sent' | 'read' | 'answered' | null = null;
      let requestEvent: 'new' | 'changed' | 'answered' | null = null;
      if (kind === 'contentreq') {
        if (prev && str(prev.teacherId) !== studentId) throw new HttpError(404, 'not_found', 'Request not found.');
        const out = requestWrite(prev as unknown as ContentRequest | null, b.data as Record<string, unknown>, { userId: user.id, isAdmin }, id, iso(now()));
        if ('error' in out) throw new HttpError(out.error.startsWith('Only') || out.error.startsWith('This request belongs') ? 403 : 400, 'invalid', out.error);
        rec = out.request as unknown as Record<string, unknown>;
        requestEvent = out.event;
      }
      if (kind === 'message') {
        // A message is written once; after that only "read" and the student's answer to a change can be added.
        if (prev && str(prev.studentId) !== studentId) throw new HttpError(404, 'not_found', 'Message not found.');
        const teacherId = prev ? str(prev.teacherId) : isTeacher ? user.id : await mainTeacher();
        if (!teacherId) throw new HttpError(400, 'invalid', 'There is no teacher to write to yet.');
        const out = messageWrite(prev as unknown as Message | null, b.data as Record<string, unknown>, { isTeacher }, { id, studentId, teacherId }, iso(now()));
        if ('error' in out) throw new HttpError(400, 'invalid', out.error);
        rec = out.message as unknown as Record<string, unknown>;
        messageEvent = out.event;
      }
      if (kind === 'request') {
        // A student asks for one of the free slots, or cancels a request still waiting; the teacher accepts or declines.
        const teacherId = isTeacher ? user.id : await mainTeacher();
        if (!teacherId) throw new HttpError(400, 'invalid', 'There is no teacher to ask yet.');
        const status = str(rec.status);
        if (!isTeacher && !prev && str(rec.moveOf)) {
          // Asking to move one of their lessons to another free time. It keeps its length, type and place.
          if (status !== 'pending') throw new HttpError(400, 'invalid', 'A new request starts as waiting.');
          const moveOf = str(rec.moveOf), bk = await lessonToMove(moveOf), startsAt = str(rec.startsAt), durationMin = Number(bk.durationMin);
          const waiting = (await db.query<{ data: unknown }>("select data from public.lwd_platform where kind = 'request' and student_id = $1", [user.id])).map(parseRow).filter((d) => d.status === 'pending');
          if (waiting.some((d) => d.moveOf === moveOf)) throw new HttpError(409, 'already_asked', 'You have already asked to move this lesson. Cancel that request first.');
          const av = await availabilityOf(teacherId);
          if (!av.open || !isFreeTime(av, await busyTimes(teacherId, id, moveOf), startsAt, durationMin, now())) throw new HttpError(409, 'taken', 'That time is no longer free. Please choose another.');
          if (waiting.length >= MAX_PENDING_REQUESTS) throw new HttpError(429, 'too_many', `You already have ${MAX_PENDING_REQUESTS} requests waiting. Wait for an answer, or cancel one.`);
          const note = str(rec.note).trim().slice(0, 300), topic = str(bk.topic).replace(/\s+/g, ' ').trim().slice(0, 120);
          rec = { id, studentId, teacherId, startsAt: new Date(Date.parse(startsAt)).toISOString(), durationMin, tz: str(rec.tz).slice(0, 64), moveOf, fromStartsAt: str(bk.startsAt), format: bk.format === 'in-person' ? 'in-person' : 'online', ...(bk.format === 'in-person' && str(bk.location) ? { location: str(bk.location).slice(0, 120) } : {}), ...(topic ? { topic } : {}), ...(note ? { note } : {}), status: 'pending', createdAt: iso(now()), updatedAt: iso(now()) };
        } else if (!isTeacher && !prev) {
          if (status !== 'pending') throw new HttpError(400, 'invalid', 'A new request starts as waiting.');
          const startsAt = str(rec.startsAt), durationMin = Number(rec.durationMin);
          const av = await availabilityOf(teacherId);
          if (!isFreeSlot(av, await busyTimes(teacherId, id), startsAt, durationMin, now())) throw new HttpError(409, 'taken', 'That time is no longer free. Please choose another.');
          const details = requestDetails(rec, av);
          if ('error' in details) throw new HttpError(400, 'invalid', details.error);
          const waiting = (await db.query<{ data: unknown }>("select data from public.lwd_platform where kind = 'request' and student_id = $1", [user.id])).map(parseRow).filter((d) => d.status === 'pending');
          if (waiting.length >= MAX_PENDING_REQUESTS) throw new HttpError(429, 'too_many', `You already have ${MAX_PENDING_REQUESTS} requests waiting. Wait for an answer, or cancel one.`);
          rec = { id, studentId, teacherId, startsAt: new Date(Date.parse(startsAt)).toISOString(), durationMin, tz: str(rec.tz).slice(0, 64), ...details, status: 'pending', createdAt: iso(now()), updatedAt: iso(now()) };
        } else if (!isTeacher) {
          if (prev!.status !== 'pending' || status !== 'cancelled') throw new HttpError(400, 'invalid', 'Only a waiting request can be cancelled.');
          rec = { ...prev!, id, studentId, status: 'cancelled', updatedAt: iso(now()) };
        } else {
          if (!prev) throw new HttpError(404, 'not_found', 'Unknown request.');
          if (status !== 'accepted' && status !== 'declined') throw new HttpError(400, 'invalid', 'Accept or decline the request.');
          if (status === 'accepted' && prev.moveOf) {
            // Accepting a move means the lesson itself has moved: never a second lesson booked beside it.
            const bk = (await db.query<{ data: unknown }>("select data from public.lwd_platform where kind = 'booking' and id = $1", [str(prev.moveOf)])).map(parseRow)[0];
            if (str(rec.bookingId) !== str(prev.moveOf) || !bk || bk.status !== 'scheduled' || Date.parse(str(bk.startsAt)) !== Date.parse(str(prev.startsAt))) throw new HttpError(409, 'not_moved', 'This asks to move a lesson already booked. Move that lesson to the time asked, then accept.');
          }
          rec = { ...prev, id, studentId, teacherId, status, ...(status === 'declined' && str(rec.reply).trim() ? { reply: str(rec.reply).trim().slice(0, 300) } : {}), ...(status === 'accepted' && str(rec.bookingId) ? { bookingId: str(rec.bookingId).slice(0, 64) } : {}), updatedAt: iso(now()) };
        }
      }
      if (kind === 'lesson') rec = { id, studentId, teacherId: user.id, ...cleanPlan(rec), createdAt: str(prev?.createdAt) || iso(now()), updatedAt: iso(now()) };
      if (kind === 'resource') {
        const f = (rec.file ?? {}) as Record<string, unknown>;
        if (!FILE_ID.test(str(f.id)) || !FILE_TYPES.includes(str(f.mime))) throw new HttpError(400, 'invalid', 'Attach a file first.');
        rec = { id, studentId, teacherId: user.id, title: str(rec.title).trim().slice(0, 120) || 'Learning', file: { id: str(f.id), name: str(f.name).slice(0, 120), mime: str(f.mime), size: Number(f.size) || 0 }, createdAt: str(prev?.createdAt) || iso(now()) };
      }
      // A lesson booked under the wrong student can be moved to the right one: it keeps its id and changes hands.
      const movedFrom = kind === 'booking' && isTeacher && prev && str(prev.studentId) && str(prev.studentId) !== studentId ? str(prev.studentId) : '';
      if (movedFrom) {
        const moved = await db.query<{ id: string }>("update public.lwd_platform set student_id = $2 where id = $1 and kind = 'booking' and (teacher_id = $3 or $4::boolean) returning id", [id, studentId, user.id, isAdmin]);
        if (!moved[0]) throw new HttpError(404, 'not_found', 'Lesson not found.');
      }
      if (kind === 'booking' && rec.status === 'scheduled') {
        const start = Date.parse(str(rec.startsAt));
        const dur = Number(rec.durationMin);
        if (!Number.isFinite(start) || !(dur > 0)) throw new HttpError(400, 'invalid', 'Choose a date, time and duration.');
        const others = await db.query<{ data: unknown }>("select data from public.lwd_platform where kind = 'booking' and teacher_id = $1 and id <> $2", [user.id, id]);
        for (const o of others) {
          const d = parseRow(o);
          if (d.status !== 'scheduled') continue;
          const s2 = Date.parse(str(d.startsAt));
          if (start < s2 + Number(d.durationMin) * MIN && s2 < start + dur * MIN) throw new HttpError(409, 'overlap', 'That time overlaps another lesson.', { clash: d });
        }
      }
      const rows = await db.query<{ id: string }>(
        'insert into public.lwd_platform (id, kind, teacher_id, student_id, data, updated_at) values ($1, $2, $3, $4, $5::jsonb, $6) on conflict (id) do update set data = excluded.data, updated_at = excluded.updated_at where public.lwd_platform.kind = excluded.kind and public.lwd_platform.student_id = excluded.student_id returning id',
        [id, kind, isTeacher ? user.id : null, studentId, JSON.stringify(rec), iso(now())],
      );
      if (!rows[0]) throw new HttpError(409, 'conflict', 'That record id is already used for something else.');
      // Tell the student about what the teacher just did (only real changes, never the student's own actions).
      if (isTeacher && studentId !== user.id && kind !== 'message') {
        const from = user.first_name;
        let msg = movedFrom ? null : changeNotice(kind, prev, rec, from);
        if (movedFrom) {
          // Moved to another student: the new one is told it is booked, the old one that it is no longer theirs.
          if (rec.status === 'scheduled') msg = changeNotice('booking', null, rec, from);
          if (prev?.status === 'scheduled') await tell([movedFrom], changeNotice('booking', prev, { ...prev, status: 'cancelled' }, from)!);
        }
        if (msg && !prev && (kind === 'homework' || kind === 'resource')) {
          // A weekly plan, or several files, arrive as several rows at once: one notification, not one per row.
          const bucket = `push:${kind === 'homework' ? 'hw' : 'res'}:${studentId}`;
          if ((await failures(bucket, MIN)) === 0) await db.query('insert into public.lwd_attempts (bucket, at) values ($1, $2)', [bucket, iso(now())]);
          else msg = null;
        }
        if (msg) await tell([studentId], msg);
      }
      // A message reaches the other person's phone (it shows in their Messages, so it is not added to Updates);
      // a student's answer to a change is an update for the teacher.
      if (kind === 'message' && messageEvent) {
        const m = rec as unknown as Message;
        const n = messageNotice(m, messageEvent, user.first_name);
        if (n) {
          const to = m.from === 'student' || messageEvent === 'answered' ? (await db.query<{ id: string }>("select id from public.lwd_users where role = 'teacher'")).map((r) => r.id) : [m.studentId];
          if (messageEvent === 'answered') await tell(to, n); else await notify(to, n);
        }
      }
      // A request for words reaches the administrators; their answer reaches the teacher who asked.
      if (kind === 'contentreq' && requestEvent === 'new') {
        const admins = (await db.query<{ id: string }>("select id from public.lwd_users where role = 'admin'")).map((r) => r.id).filter((x) => x !== user.id);
        await tell(admins, { title: `${user.first_name} asks for a change to the words`, body: clip(rec.words || rec.note), url: '#/words', tag: `creq-${id}` });
      }
      if (kind === 'contentreq' && requestEvent === 'answered' && str(rec.teacherId) !== user.id) {
        await tell([str(rec.teacherId)], { title: rec.status === 'done' ? 'Your words request is done' : rec.status === 'declined' ? 'Your words request was not done' : 'Your words request is open again', body: clip(rec.reply) || clip(rec.words || rec.note), url: '#/words', tag: `creq-${id}` });
      }
      // A new request reaches the teacher.
      if (kind === 'request' && !isTeacher && !prev) {
        const teachers = (await db.query<{ id: string }>("select id from public.lwd_users where role = 'teacher'")).map((r) => r.id);
        const tz = (await availabilityOf(str(rec.teacherId))).tz;
        const fmt = (at: unknown) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(str(at)));
        const n = teacherNotice('request', null, rec, user.first_name, fmt);
        if (n) await tell(teachers, n);
      }
      return { status: 200, json: { record: rec } };
    }

    // ── the red dot: how many updates and messages are waiting, and marking them seen ──
    const unreadMessages = (sid?: string) => isTeacher
      ? db.query<{ student_id: string; n: number }>(`select student_id, count(*)::int as n from public.lwd_platform where kind = 'message' and ${DATA}->>'from' = 'student' and ${DATA}->>'readAt' is null${sid ? ' and student_id = $1' : ''} group by student_id`, sid ? [sid] : [])
      // A change waiting for the student's answer is counted on its own (asks), not as an unread message.
      : db.query<{ student_id: string; n: number }>(`select student_id, count(*)::int as n from public.lwd_platform where kind = 'message' and ${DATA}->>'from' = 'teacher' and ${DATA}->>'readAt' is null and not (coalesce(${DATA}->>'ask', '') = 'true' and ${DATA}->'answer' is null) and student_id = $1 group by student_id`, [user.id]);
    if (path === 'platform/updates' && method === 'GET') {
      const notices = (await db.query<{ n: number }>(`select count(*)::int as n from public.lwd_platform where kind = 'notice' and student_id = $1 and ${DATA}->>'readAt' is null`, [user.id]))[0]?.n ?? 0;
      const per = await unreadMessages();
      const byStudent = Object.fromEntries(per.map((r) => [r.student_id, Number(r.n)]));
      const asks = isTeacher ? 0 : (await db.query<{ n: number }>(`select count(*)::int as n from public.lwd_platform where kind = 'message' and student_id = $1 and ${DATA}->>'from' = 'teacher' and ${DATA}->>'ask' = 'true' and ${DATA}->'answer' is null`, [user.id]))[0]?.n ?? 0;
      return { status: 200, json: { notices: Number(notices), messages: per.reduce((t, r) => t + Number(r.n), 0), asks: Number(asks), ...(isTeacher ? { byStudent } : {}) } };
    }
    if (path === 'platform/updates/read' && method === 'POST') {
      // Updates: all of yours are marked seen. Messages: one conversation (the teacher names the student).
      const b = await body(req);
      const at = iso(now());
      if (b.notices === true) {
        await db.query(`update public.lwd_platform set data = jsonb_set(${DATA}, '{readAt}', to_jsonb($2::text)) where kind = 'notice' and student_id = $1 and ${DATA}->>'readAt' is null`, [user.id, at]);
        // Old updates go: the list is for what changed recently.
        await db.query(`delete from public.lwd_platform where kind = 'notice' and student_id = $1 and (updated_at < $2 or id in (select id from public.lwd_platform where kind = 'notice' and student_id = $1 order by updated_at desc offset ${NOTICES_KEPT}))`, [user.id, iso(now() - 90 * 24 * 60 * MIN)]);
      }
      if (b.messages === true) {
        const sid = isTeacher ? str(b.studentId) : user.id;
        if (!UUID.test(sid)) throw new HttpError(400, 'invalid', 'Bad student id.');
        await db.query(`update public.lwd_platform set data = jsonb_set(${DATA}, '{readAt}', to_jsonb($3::text)) where kind = 'message' and student_id = $1 and ${DATA}->>'from' = $2 and ${DATA}->>'readAt' is null`, [sid, isTeacher ? 'student' : 'teacher', at]);
      }
      return { status: 204 };
    }

    if (path === 'platform/homework/submit' && method === 'POST') {
      const b = await body(req);
      const result = b.result as Record<string, unknown> | undefined;
      if (!result || typeof result !== 'object' || Array.isArray(result)) throw new HttpError(400, 'invalid', 'Missing result.');
      const rows = await db.query<{ data: unknown; student_id: string }>("select data, student_id from public.lwd_platform where id = $1 and kind = 'homework'", [str(b.id)]);
      const row = rows[0];
      if (!row) throw new HttpError(404, 'not_found', 'Homework not found.');
      if (!isTeacher && row.student_id !== user.id) throw new HttpError(403, 'forbidden', 'This homework belongs to someone else.');
      const cur = parseRow(row);
      const next = { ...cur, status: cur.status === 'reviewed' ? 'reviewed' : 'submitted', result: { ...result, completedAt: str(result.completedAt) || iso(now()) } };
      await db.query('update public.lwd_platform set data = $2::jsonb, updated_at = $3 where id = $1', [str(b.id), JSON.stringify(next), iso(now())]);
      // Adaptive follow-up (re-try or stretch) for plan items, created once per source item.
      let followUp: AdaptHomework | null = null;
      const fid = `${str(b.id)}-fu`;
      if (!(await db.query('select 1 from public.lwd_platform where id = $1', [fid])).length) {
        const lvl = await db.query<{ data: unknown }>("select data from public.lwd_platform where kind = 'student' and student_id = $1", [row.student_id]);
        const maxLevel = lvl[0] ? ((parseRow(lvl[0]).maxLevel as string | null) ?? null) : null;
        followUp = followUpFor(next as unknown as AdaptHomework, iso(now()), fid, { maxLevel });
        if (followUp) await db.query("insert into public.lwd_platform (id, kind, teacher_id, student_id, data, updated_at) values ($1, 'homework', $2, $3, $4::jsonb, $5) on conflict (id) do nothing", [fid, followUp.teacherId, row.student_id, JSON.stringify(followUp), iso(now())]);
      }
      if (!isTeacher && cur.status !== 'submitted' && cur.status !== 'reviewed') await tell([str(cur.teacherId)], { title: `${user.first_name} handed in homework`, body: clip((cur.activity as Record<string, unknown> | undefined)?.title) || 'Tap to review it.', url: '#/teach/homework', tag: `sub-${str(b.id)}` });
      return { status: 200, json: { record: next, followUp } };
    }

    // ── the lesson room ──
    // One call does everything a device needs every couple of seconds: it returns the plan and the student's work.
    // For the student it also says "I am here" and, when `blockId` is given, records an answer.
    if (path === 'platform/lessons/sync' && method === 'POST') {
      const b = await body(req);
      const lid = str(b.id);
      const rows = await db.query<{ data: unknown; student_id: string }>("select data, student_id from public.lwd_platform where id = $1 and kind = 'lesson'", [lid]);
      const row = rows[0];
      if (!row || (!isTeacher && row.student_id !== user.id)) throw new HttpError(404, 'not_found', 'Lesson not found.');
      const plan = parseRow(row) as unknown as LessonPlan;
      const wrows = await db.query<{ data: unknown }>("select data from public.lwd_platform where id = $1 and kind = 'lessonwork'", [workId(lid)]);
      let work = wrows[0] ? (parseRow(wrows[0]) as unknown as LessonWork) : null;
      if (isTeacher) return { status: 200, json: { plan, work, now: iso(now()) } };
      // The student's row is changed in place, one field at a time, never rewritten whole: a check-in ("I am here")
      // that crosses with an answer in flight must not be able to wipe that answer.
      const blank = emptyWork(lid, user.id, iso(now()));
      // The row is written as a real JSON object (the text is cast inside the statement). The database driver in
      // production encodes a value passed straight as jsonb a second time, which stores a JSON *string*; a string
      // cannot be edited in place, so the updates below also unwrap any row that was stored that way.
      await db.query("insert into public.lwd_platform (id, kind, teacher_id, student_id, data, updated_at) values ($1, 'lessonwork', $2, $3, ($4::text)::jsonb, $5) on conflict (id) do nothing", [blank.id, plan.teacherId, user.id, JSON.stringify(blank), iso(now())]);
      const blockId = str(b.blockId);
      if (blockId) {
        const block = plan.blocks.find((x) => x.id === blockId);
        if (!block || !block.open) throw new HttpError(403, 'forbidden', 'That part of the lesson is not open yet.');
        const value = str(b.value).slice(0, 2000);
        const correct = checkBlock(block, value);
        const answer = { value, at: iso(now()), ...(correct === undefined ? {} : { correct }) };
        await db.query("update public.lwd_platform set data = jsonb_set(jsonb_set(jsonb_set(jsonb_set((case when jsonb_typeof(data) = 'string' then (data #>> '{}')::jsonb else data end), '{answers}', coalesce((case when jsonb_typeof(data) = 'string' then (data #>> '{}')::jsonb else data end) -> 'answers', '{}'::jsonb), true), '{seenAt}', to_jsonb($2::text)), '{updatedAt}', to_jsonb($2::text)), array['answers', $3::text], ($4::text)::jsonb, true), updated_at = $5 where id = $1 and kind = 'lessonwork' and student_id = $6", [blank.id, iso(now()), blockId, JSON.stringify(answer), iso(now()), user.id]);
      } else {
        await db.query("update public.lwd_platform set data = jsonb_set((case when jsonb_typeof(data) = 'string' then (data #>> '{}')::jsonb else data end), '{seenAt}', to_jsonb($2::text)) where id = $1 and kind = 'lessonwork' and student_id = $3", [blank.id, iso(now()), user.id]);
      }
      const after = await db.query<{ data: unknown }>("select data from public.lwd_platform where id = $1 and kind = 'lessonwork'", [blank.id]);
      work = after[0] ? (parseRow(after[0]) as unknown as LessonWork) : blank;
      return { status: 200, json: { plan: studentView(plan, work), work, now: iso(now()) } };
    }

    if (path === 'platform/writing' && method === 'POST') {
      // A student sends the teacher a piece of writing they did on their own (exam practice): it arrives as handed-in
      // written homework, ready to mark. A student can create nothing else, and only for themselves.
      if (isTeacher) throw new HttpError(403, 'forbidden', 'Only a student can send writing in.');
      const b = await body(req);
      const text = str(b.text).trim().slice(0, 6000), title = str(b.title).trim().slice(0, 120) || 'Writing practice', prompt = str(b.prompt).trim().slice(0, 1200);
      if (text.split(/\s+/).filter(Boolean).length < 5) throw new HttpError(400, 'invalid', 'Write a little more before sending it.');
      const bucket = `writing:${user.id}`;
      if ((await failures(bucket, DAY)) >= 5) throw new HttpError(429, 'too_many_attempts', 'You have sent five pieces today. Send more tomorrow.');
      const teacher = await db.query<{ id: string }>("select id from public.lwd_users where role = 'teacher' order by created_at limit 1");
      if (!teacher[0]) throw new HttpError(503, 'no_teacher', 'There is no teacher to send this to yet.');
      await db.query('insert into public.lwd_attempts (bucket, at) values ($1, $2)', [bucket, iso(now())]);
      const id = `self-${base64url(randomBytes(9))}`;
      const minWords = Number(b.minWords) > 0 ? Math.min(600, Math.floor(Number(b.minWords))) : undefined;
      const rec = { id, studentId: user.id, teacherId: teacher[0].id, activity: { kind: 'written', title, prompt, ...(minWords ? { minWords } : {}) }, instructions: '', assignedAt: iso(now()), dueAt: iso(now()), status: 'submitted', selfSet: true, result: { completedAt: iso(now()), text, summary: `${text.split(/\s+/).filter(Boolean).length} words` } };
      await db.query("insert into public.lwd_platform (id, kind, teacher_id, student_id, data, updated_at) values ($1, 'homework', $2, $3, $4::jsonb, $5)", [id, teacher[0].id, user.id, JSON.stringify(rec), iso(now())]);
      await tell([teacher[0].id], { title: `${user.first_name} sent you some writing`, body: clip(title) || 'Tap to mark it.', url: '#/teach/homework', tag: `sub-${id}` });
      return { status: 201, json: { record: rec } };
    }

    if (path === 'platform/invoices/report-paid' && method === 'POST') {
      // The student says "I've paid this". It never changes the invoice's status: the teacher confirms payment herself.
      const b = await body(req);
      const rows = await db.query<{ data: unknown; student_id: string }>("select data, student_id from public.lwd_platform where id = $1 and kind = 'invoice'", [str(b.id)]);
      const row = rows[0];
      if (!row || (!isTeacher && row.student_id !== user.id)) throw new HttpError(404, 'not_found', 'Invoice not found.');
      if (isTeacher) throw new HttpError(403, 'forbidden', 'Only the student can report a payment.');
      const cur = parseRow(row);
      if (cur.status !== 'sent') throw new HttpError(400, 'invalid', cur.status === 'paid' ? 'This invoice is already marked as paid.' : 'This invoice cannot be paid.');
      const pm = str(b.method).trim().slice(0, 40), note = str(b.note).trim().slice(0, 200);
      const next = { ...cur, paymentReported: { at: iso(now()), ...(pm ? { method: pm } : {}), ...(note ? { note } : {}) }, updatedAt: iso(now()) };
      await db.query('update public.lwd_platform set data = $2::jsonb, updated_at = $3 where id = $1', [str(b.id), JSON.stringify(next), iso(now())]);
      if (!cur.paymentReported) await tell([str(cur.teacherId)], { title: `${user.first_name} says an invoice is paid`, body: `${clip(cur.number, 30) || 'Invoice'}${pm ? ` · ${pm}` : ''}. Tap to confirm it.`, url: '#/teach/invoices', tag: `inv-${str(b.id)}` });
      return { status: 200, json: { record: next } };
    }

    if (path === 'platform/records/delete' && method === 'POST') {
      const b = await body(req);
      if (!isTeacher) throw new HttpError(403, 'forbidden', 'Only the teacher can do that.');
      const gone = await db.query<{ kind: string; data: unknown }>("delete from public.lwd_platform where id = $1 and kind in ('homework', 'feedback', 'invoice', 'credit', 'lesson', 'resource') returning kind, data", [str(b.id)]);
      // A file nothing points at any more is removed from the store (never the reason a delete fails).
      if (config.files && gone[0]) {
        try {
          const unused: string[] = [];
          for (const fid of filesIn(gone[0].kind, parseRow(gone[0]))) if (!(await fileRefs(fid)).length) unused.push(fid);
          if (unused.length) await config.files.remove(unused);
        } catch (e) { console.error('file cleanup failed', e); }
      }
      await db.query("delete from public.lwd_platform where id = $1 and kind = 'lessonwork'", [workId(str(b.id))]);
      return { status: 204 };
    }

    // ── administration (admin role only) ──
    if (path.startsWith('admin/')) {
      if (!isAdmin) throw new HttpError(403, 'forbidden', 'Administrators only.');

      if (path === 'admin/overview' && method === 'GET') {
        const [roles, kinds, active7, active1, progress, attempts] = await Promise.all([
          db.query<{ role: string; n: number }>('select role, count(*)::int as n from public.lwd_users group by role'),
          db.query<{ kind: string; n: number }>('select kind, count(*)::int as n from public.lwd_platform group by kind'),
          db.query<{ n: number }>('select count(distinct user_id)::int as n from public.lwd_sessions where last_used_at > $1', [iso(now() - 7 * DAY)]),
          db.query<{ n: number }>('select count(distinct user_id)::int as n from public.lwd_sessions where last_used_at > $1', [iso(now() - DAY)]),
          db.query<{ n: number; latest: string | Date | null }>('select count(*)::int as n, max(updated_at) as latest from public.lwd_progress'),
          db.query<{ n: number }>('select count(*)::int as n from public.lwd_attempts where at > $1', [iso(now() - DAY)]),
        ]);
        return { status: 200, json: {
          users: Object.fromEntries(roles.map((r) => [r.role, Number(r.n)])),
          records: Object.fromEntries(kinds.map((k) => [k.kind, Number(k.n)])),
          activeUsers7d: Number(active7[0]?.n ?? 0), activeUsers24h: Number(active1[0]?.n ?? 0),
          progressSaves: Number(progress[0]?.n ?? 0), latestProgressAt: progress[0]?.latest ? new Date(progress[0].latest).toISOString() : null,
          loginAttempts24h: Number(attempts[0]?.n ?? 0),
        } };
      }

      if (path === 'admin/users' && method === 'GET') {
        const rows = await db.query<{ id: string; username: string; first_name: string; role: string; created_at: string | Date; last_seen: string | Date | null; progress_at: string | Date | null; homework: number; bookings: number }>(
          `select u.id, u.username, u.first_name, u.role, u.created_at,
                  (select max(s.last_used_at) from public.lwd_sessions s where s.user_id = u.id) as last_seen,
                  (select p.updated_at from public.lwd_progress p where p.user_id = u.id) as progress_at,
                  (select count(*)::int from public.lwd_platform r where r.student_id = u.id and r.kind = 'homework') as homework,
                  (select count(*)::int from public.lwd_platform r where r.student_id = u.id and r.kind = 'booking') as bookings
             from public.lwd_users u order by case u.role when 'admin' then 0 when 'teacher' then 1 else 2 end, lower(u.first_name), u.username_norm`);
        return { status: 200, json: { users: rows.map((r) => ({ id: r.id, username: r.username, firstName: r.first_name, role: r.role, createdAt: new Date(r.created_at).toISOString(), lastSeenAt: r.last_seen ? new Date(r.last_seen).toISOString() : null, progressAt: r.progress_at ? new Date(r.progress_at).toISOString() : null, homework: Number(r.homework), bookings: Number(r.bookings) })) } };
      }

      if (path === 'admin/reports' && method === 'GET') {
        const rows = await db.query<{ id: number | string; at: string | Date; kind: string; message: string; page: string; detail: string; device: string; build: string; username: string; first_name: string; role: string }>(
          'select r.id, r.at, r.kind, r.message, r.page, r.detail, r.device, r.build, u.username, u.first_name, u.role from public.lwd_reports r join public.lwd_users u on u.id = r.user_id order by r.at desc limit 200');
        return { status: 200, json: { reports: rows.map((r) => ({ id: Number(r.id), at: new Date(r.at).toISOString(), kind: r.kind, message: r.message, where: r.page, detail: r.detail, device: r.device, build: r.build, username: r.username, firstName: r.first_name, role: r.role })) } };
      }
      if (path === 'admin/reports/clear' && method === 'POST') {
        const b = await body(req);
        if (b.id === undefined) await db.query('delete from public.lwd_reports');
        else await db.query('delete from public.lwd_reports where id = $1', [Number(b.id) || 0]);
        return { status: 204 };
      }

      const target = async (b: Record<string, unknown>) => {
        const id = str(b.userId);
        if (!UUID.test(id)) throw new HttpError(400, 'invalid', 'Bad user id.');
        const rows = await db.query<UserRow>('select id, username, first_name, password_hash, recovery_hash, role from public.lwd_users where id = $1', [id]);
        if (!rows[0]) throw new HttpError(404, 'not_found', 'No such account.');
        return rows[0];
      };

      if (path === 'admin/users/role' && method === 'POST') {
        const b = await body(req);
        const role = str(b.role);
        if (role !== 'student' && role !== 'teacher') throw new HttpError(400, 'invalid', 'Role must be student or teacher (admins are set in the server configuration).');
        const u = await target(b);
        if (u.id === user.id) throw new HttpError(400, 'invalid', 'You cannot change your own role.');
        if (u.role === 'admin') throw new HttpError(400, 'invalid', 'That account is an administrator.');
        await db.query('update public.lwd_users set role = $2 where id = $1', [u.id, role]);
        await db.query('delete from public.lwd_sessions where user_id = $1', [u.id]); // they log in again with the new role
        return { status: 200, json: { user: { id: u.id, username: u.username, firstName: u.first_name, role } } };
      }

      if (path === 'admin/users/reset-password' && method === 'POST') {
        const b = await body(req);
        const u = await target(b);
        if (u.role === 'admin' && u.id !== user.id) throw new HttpError(400, 'invalid', 'Another administrator’s password cannot be reset here.');
        const generated = !str(b.password);
        const password = generated ? temporaryPassword() : str(b.password);
        const err = validatePassword(password, u.username);
        if (err) throw new HttpError(400, 'invalid', err);
        const recoveryCode = newRecoveryCode();
        await db.query('update public.lwd_users set password_hash = $2, recovery_hash = $3, password_changed_at = $4 where id = $1', [u.id, await hasher.hash(password), await sha256Hex(normaliseRecoveryCode(recoveryCode)), iso(now())]);
        await db.query('delete from public.lwd_sessions where user_id = $1 and token_hash <> $2', [u.id, tokenHash]);
        await clear(`login:user:${normaliseUsername(u.username)}`);
        return { status: 200, json: { user: { id: u.id, username: u.username, firstName: u.first_name, role: u.role }, recoveryCode, ...(generated ? { password } : {}) } };
      }

      if (path === 'admin/users/delete' && method === 'POST') {
        const b = await body(req);
        const u = await target(b);
        if (u.id === user.id) throw new HttpError(400, 'invalid', 'Use your own account page to delete your account.');
        if (u.role === 'admin') throw new HttpError(400, 'invalid', 'Administrator accounts cannot be removed here.');
        await db.query('delete from public.lwd_users where id = $1', [u.id]); // cascades to sessions, progress and platform records
        return { status: 204 };
      }

      throw new HttpError(404, 'not_found', 'Not found.');
    }

    throw new HttpError(404, 'not_found', 'Not found.');
  }

  return async function handle(req: Request): Promise<Response> {
    const origin = req.headers.get('origin');
    const allowAny = config.allowedOrigins.includes('*');
    const originOk = !origin || allowAny || config.allowedOrigins.includes(origin);
    const headers = new Headers({
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
    });
    if (origin && originOk) {
      headers.set('access-control-allow-origin', origin);
      headers.set('vary', 'Origin');
      headers.set('access-control-allow-headers', 'authorization, content-type');
      headers.set('access-control-allow-methods', 'GET, POST, PUT, OPTIONS');
      headers.set('access-control-max-age', '600');
    }
    if (req.method === 'OPTIONS') return new Response(null, { status: originOk ? 204 : 403, headers });
    if (!originOk) return new Response(JSON.stringify({ error: 'forbidden_origin', message: 'Origin not allowed.' }), { status: 403, headers });

    const url = new URL(req.url);
    const parts = url.pathname.split('/').filter(Boolean);
    const at = parts.lastIndexOf('account');
    const path = (at >= 0 ? parts.slice(at + 1) : parts).join('/');
    const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown';

    try {
      const r = await route(req, path, ip);
      return new Response(r.status === 204 ? null : JSON.stringify(r.json ?? {}), { status: r.status, headers });
    } catch (e) {
      if (e instanceof HttpError) return new Response(JSON.stringify({ error: e.code, message: e.message, ...e.extra }), { status: e.status, headers });
      console.error('account error', e);
      return new Response(JSON.stringify({ error: 'server_error', message: 'Something went wrong. Please try again.' }), { status: 500, headers });
    }
  };
}

// ── Argon2id hasher (hash-wasm), OWASP 2024 parameters: m=19 MiB, t=2, p=1 ──
interface HashWasm {
  argon2id(o: { password: string; salt: Uint8Array; parallelism: number; iterations: number; memorySize: number; hashLength: number; outputType: 'encoded' }): Promise<string>;
  argon2Verify(o: { password: string; hash: string }): Promise<boolean>;
}
export function argon2Hasher(lib: HashWasm): Hasher {
  return {
    hash: (password) => lib.argon2id({ password, salt: randomBytes(16), parallelism: 1, iterations: 2, memorySize: 19456, hashLength: 32, outputType: 'encoded' }),
    verify: async (password, encoded) => {
      try {
        return await lib.argon2Verify({ password, hash: encoded });
      } catch {
        return false;
      }
    },
  };
}
