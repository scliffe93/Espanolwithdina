// ───────────────────────────────────────────────────────────────
// When students can ask for a lesson. The teacher gives her weekly hours
// (Monday 9:00–12:00, Wednesday 17:00–20:00…) in her own time zone, blocks
// out dates or parts of days (holidays, appointments), and chooses the
// lesson lengths students may pick, how often lessons may start (every 15,
// 30 or 60 minutes), how much notice she needs and how far ahead students
// can look. Her free time is her hours minus anything inside the notice,
// blocked, or taken by a lesson or a pending request; a student picks any
// start time on her steps with room for the length they want.
// Shared by the server (which checks every request) and the app.
// ───────────────────────────────────────────────────────────────

export interface WeeklyHours { /** 1 = Monday … 7 = Sunday */ day: number; start: string; end: string }
export interface BlockedTime { from: string; to: string; /** Only part of each day, when given. */ start?: string; end?: string; note?: string }
export interface Availability {
  /** Students may ask for lessons. */
  open: boolean;
  weekly: WeeklyHours[];
  blocked: BlockedTime[];
  /** Her usual lesson length, in minutes (picked first for students; one of `lengths`). */
  slotMin: number;
  /** The lesson lengths students may choose, in minutes. */
  lengths: number[];
  /** Lessons may start every this many minutes on the clock, in her time zone (15, 30 or 60). */
  stepMin: number;
  /** The teacher's time zone: her hours are in it. */
  tz: string;
  /** No requests for lessons starting sooner than this. */
  noticeHours: number;
  /** How far ahead students can ask. */
  weeksAhead: number;
  /** Which kinds of lesson she offers. */
  formats: LessonFormat[];
  /** For face-to-face lessons: where she teaches, shown to students (e.g. "Leeds city centre, or your home nearby"). */
  inPersonNote?: string;
}
export type LessonFormat = 'online' | 'in-person';
export interface Busy { startsAt: string; durationMin: number }
export interface Slot { startsAt: string; durationMin: number }
/** A stretch of free time. */
export interface FreeWindow { startsAt: string; endsAt: string }

export type RequestStatus = 'pending' | 'accepted' | 'declined' | 'cancelled';
export interface LessonRequest {
  id: string;
  studentId: string;
  teacherId?: string;
  startsAt: string;
  durationMin: number;
  /** The student's own time zone, for showing it back to them. */
  tz?: string;
  /** Online or face to face, and for face to face where the student would like to meet. */
  format?: LessonFormat;
  location?: string;
  /** What the student would like to work on. */
  topic?: string;
  note?: string;
  status: RequestStatus;
  /** The teacher's answer when she declines. */
  reply?: string;
  bookingId?: string;
  /** Set when the student asks to move a lesson already booked: that lesson's id, and its time when they asked. */
  moveOf?: string;
  fromStartsAt?: string;
  createdAt: string;
  updatedAt: string;
}

export const LESSON_LENGTHS = [30, 45, 60, 90, 120];
export const START_STEPS = [15, 30, 60];
export const DEFAULT_AVAILABILITY: Availability = { open: false, weekly: [], blocked: [], slotMin: 60, lengths: [30, 45, 60, 90], stepMin: 30, tz: 'Europe/Madrid', noticeHours: 24, weeksAhead: 4, formats: ['online', 'in-person'] };
export const MAX_PENDING_REQUESTS = 3;

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const knownZone = (tz: string) => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } };

/** Whatever was saved, as a well-formed Availability (bad entries dropped, numbers kept in range). */
export function cleanAvailability(raw: unknown): Availability {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const num = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d; };
  const weekly = (Array.isArray(r.weekly) ? r.weekly : []).slice(0, 40).map((w) => w as Record<string, unknown>)
    .map((w) => ({ day: num(w.day, 1, 7, 1), start: str(w.start), end: str(w.end) }))
    .filter((w) => HHMM.test(w.start) && HHMM.test(w.end) && mins(w.start) < mins(w.end));
  const blocked = (Array.isArray(r.blocked) ? r.blocked : []).slice(0, 60).map((b) => b as Record<string, unknown>)
    .map((b) => ({ from: str(b.from), to: str(b.to) || str(b.from), ...(HHMM.test(str(b.start)) && HHMM.test(str(b.end)) && mins(str(b.start)) < mins(str(b.end)) ? { start: str(b.start), end: str(b.end) } : {}), ...(str(b.note).trim() ? { note: str(b.note).trim().slice(0, 80) } : {}) }))
    .filter((b) => DATE.test(b.from) && DATE.test(b.to) && b.from <= b.to);
  const tz = knownZone(str(r.tz)) ? str(r.tz) : DEFAULT_AVAILABILITY.tz;
  const formats = Array.isArray(r.formats) ? (['online', 'in-person'] as LessonFormat[]).filter((f) => (r.formats as unknown[]).includes(f)) : (['online', 'in-person'] as LessonFormat[]);
  const inPersonNote = str(r.inPersonNote).trim().slice(0, 160);
  // Lengths students may pick: hours saved before there was a choice offer the usual ones.
  const picked = Array.isArray(r.lengths) ? [...new Set(r.lengths.map(Number))].filter((n) => LESSON_LENGTHS.includes(n)).sort((a, b) => a - b) : DEFAULT_AVAILABILITY.lengths;
  const usual = num(r.slotMin, 15, 180, 60);
  const lengths = picked.length ? picked : [usual];
  const slotMin = lengths.includes(usual) ? usual : lengths.includes(60) ? 60 : lengths[0];
  const stepMin = START_STEPS.includes(Number(r.stepMin)) ? Number(r.stepMin) : DEFAULT_AVAILABILITY.stepMin;
  return { open: r.open === true, weekly, blocked, slotMin, lengths, stepMin, tz, noticeHours: num(r.noticeHours, 0, 24 * 14, 24), weeksAhead: num(r.weeksAhead, 1, 12, 4), formats: formats.length ? formats : ['online'], ...(inPersonNote ? { inPersonNote } : {}) };
}

/** Offset (minutes east of UTC) of `zone` at the instant `utcMs`. */
export function offset(zone: string, utcMs: number): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(utcMs)).map((x) => [x.type, x.value]));
  return Math.round((Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second)) - utcMs) / 60_000);
}
/** A local date and time in `zone` as a UTC instant (ms). */
export function zonedMs(date: string, time: string, zone: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, Number(time.slice(0, 2)), Number(time.slice(3, 5)));
  let utc = guess - offset(zone, guess) * 60_000;
  utc = guess - offset(zone, utc) * 60_000;
  return utc;
}
/** The local date (YYYY-MM-DD) in `zone` at `ms`. */
export function localDate(ms: number, zone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
}
const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const weekday = (date: string) => { const d = new Date(`${date}T12:00:00Z`).getUTCDay(); return d === 0 ? 7 : d; };

/**
 * Every lesson a student could ask for: the teacher's weekly hours cut into lessons of her length, from the notice
 * period until her horizon, leaving out blocked times and anything overlapping a lesson or a request already made.
 * `lengthMin` is for moving a lesson of another length: the times still start on her usual steps, but each must
 * have room for the whole lesson.
 */
export function freeSlots(av: Availability, busy: Busy[], nowMs: number, limit = 300, lengthMin = av.slotMin): Slot[] {
  if (!av.open || !av.weekly.length) return [];
  const earliest = nowMs + av.noticeHours * 3_600_000;
  const today = localDate(nowMs, av.tz);
  const taken = busy.map((b) => [Date.parse(b.startsAt), Date.parse(b.startsAt) + b.durationMin * 60_000] as const).filter(([s, e]) => Number.isFinite(s) && Number.isFinite(e));
  const out: Slot[] = [];
  for (let i = 0; i <= av.weeksAhead * 7 && out.length < limit; i++) {
    const date = addDays(today, i);
    const blocks = av.blocked.filter((b) => b.from <= date && date <= b.to);
    if (blocks.some((b) => !b.start)) continue; // the whole day is blocked
    for (const w of av.weekly.filter((x) => x.day === weekday(date)).sort((a, b) => a.start.localeCompare(b.start))) {
      for (let t = mins(w.start); t + lengthMin <= mins(w.end); t += av.slotMin) {
        const hh = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
        const start = zonedMs(date, hh, av.tz), end = start + lengthMin * 60_000;
        if (start < earliest) continue;
        if (blocks.some((b) => t < mins(b.end!) && mins(b.start!) < t + lengthMin)) continue;
        if (taken.some(([s, e]) => start < e && s < end)) continue;
        if (!out.some((o) => Date.parse(o.startsAt) === start)) out.push({ startsAt: new Date(start).toISOString(), durationMin: lengthMin });
      }
    }
  }
  return out.sort((a, b) => a.startsAt.localeCompare(b.startsAt)).slice(0, limit);
}

type Span = [number, number];
/** `parts` with `cut` taken out. */
function without(parts: Span[], [cs, ce]: Span): Span[] {
  return parts.flatMap(([s, e]): Span[] => (ce <= s || e <= cs ? [[s, e]] : ([[s, Math.min(e, cs)], [Math.max(s, ce), e]] as Span[]).filter(([a, b]) => b > a)));
}

/**
 * Her free time from the notice period until her horizon: her weekly hours, less blocked times and anything taken by
 * a lesson or a pending request. Touching stretches are joined, so a lesson can run from one set of hours into the next.
 */
export function freeWindows(av: Availability, busy: Busy[], nowMs: number): FreeWindow[] {
  if (!av.open || !av.weekly.length) return [];
  const earliest = Math.ceil((nowMs + av.noticeHours * 3_600_000) / 60_000) * 60_000;
  const today = localDate(nowMs, av.tz);
  const taken = busy.map((b) => [Date.parse(b.startsAt), Date.parse(b.startsAt) + b.durationMin * 60_000] as Span).filter(([s, e]) => Number.isFinite(s) && Number.isFinite(e));
  let all: Span[] = [];
  for (let i = 0; i <= av.weeksAhead * 7; i++) {
    const date = addDays(today, i);
    const blocks = av.blocked.filter((b) => b.from <= date && date <= b.to);
    if (blocks.some((b) => !b.start)) continue; // the whole day is blocked
    for (const w of av.weekly.filter((x) => x.day === weekday(date))) {
      let parts: Span[] = [[zonedMs(date, w.start, av.tz), zonedMs(date, w.end, av.tz)]];
      for (const b of blocks) parts = without(parts, [zonedMs(date, b.start!, av.tz), zonedMs(date, b.end!, av.tz)]);
      all.push(...parts);
    }
  }
  for (const t of taken) all = without(all, t);
  all = without(all, [-Infinity, earliest]);
  const merged: Span[] = [];
  for (const [s, e] of all.sort((a, b) => a[0] - b[0])) {
    const last = merged[merged.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e); else merged.push([s, e]);
  }
  return merged.filter(([s, e]) => e - s >= 15 * 60_000).map(([s, e]) => ({ startsAt: new Date(s).toISOString(), endsAt: new Date(e).toISOString() }));
}

/** Whether an instant falls on her start steps (every `stepMin` minutes on the clock, in her time zone). */
export function onStep(ms: number, stepMin: number, tz: string): boolean {
  if (ms % 60_000 !== 0) return false;
  const local = ms / 60_000 + offset(tz, ms);
  return ((local % stepMin) + stepMin) % stepMin === 0;
}

/**
 * The start times within a stretch of free time for a lesson of `durationMin`: every `stepMin` on the clock in `tz`
 * (or, for an older server that only gave fixed times, every `stepMin` from the stretch's own start).
 */
export function startTimes(w: FreeWindow, durationMin: number, stepMin: number, tz: string, align: 'clock' | 'window' = 'clock'): number[] {
  const s = Date.parse(w.startsAt), e = Date.parse(w.endsAt), out: number[] = [];
  let t = Math.ceil(s / 60_000) * 60_000;
  if (align === 'clock') { const r = (((t / 60_000 + offset(tz, t)) % stepMin) + stepMin) % stepMin; if (r) t += (stepMin - r) * 60_000; }
  for (; t + durationMin * 60_000 <= e && out.length < 400; t += stepMin * 60_000) out.push(t);
  return out;
}

/** Whether a student may ask for this new lesson now: a length she offers, starting on her steps, in her free time. */
export function isFreeSlot(av: Availability, busy: Busy[], startsAt: string, durationMin: number, nowMs: number): boolean {
  return av.lengths.includes(durationMin) && isFreeTime(av, busy, startsAt, durationMin, nowMs);
}

/** Whether a lesson of this length could start at this time (also used when moving a lesson, which keeps its length). */
export function isFreeTime(av: Availability, busy: Busy[], startsAt: string, durationMin: number, nowMs: number): boolean {
  const at = Date.parse(startsAt);
  if (!Number.isFinite(at) || !(durationMin >= 5 && durationMin <= 600) || !onStep(at, av.stepMin, av.tz)) return false;
  const end = at + durationMin * 60_000;
  return freeWindows(av, busy, nowMs).some((w) => Date.parse(w.startsAt) <= at && end <= Date.parse(w.endsAt));
}

/**
 * The details a student gives with a request, checked against what the teacher offers: online or face to face (one
 * she offers), where to meet for face to face, and what they would like to work on. Returns an error message or the
 * clean details.
 */
export function requestDetails(raw: Record<string, unknown>, av: Availability): { error: string } | { format: LessonFormat; location?: string; topic?: string; note?: string } {
  const str = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
  const format = (raw.format === 'in-person' ? 'in-person' : raw.format === 'online' ? 'online' : av.formats[0]) as LessonFormat;
  if (!av.formats.includes(format)) return { error: format === 'in-person' ? 'Dina is not offering face-to-face lessons at the moment.' : 'Dina is only offering face-to-face lessons at the moment.' };
  const location = str(raw.location, 120), topic = str(raw.topic, 120), note = typeof raw.note === 'string' ? raw.note.trim().slice(0, 300) : '';
  if (format === 'in-person' && location.length < 3) return { error: 'Say where you would like to meet for a face-to-face lesson.' };
  return { format, ...(format === 'in-person' ? { location } : {}), ...(topic ? { topic } : {}), ...(note ? { note } : {}) };
}
