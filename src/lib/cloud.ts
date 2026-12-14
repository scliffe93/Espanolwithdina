// ───────────────────────────────────────────────────────────────
// Learning with Dina — cloud account client.
// The API URL comes from VITE_LWD_API_URL at build time. When it isn't
// set, accounts are simply unavailable and the app stays local-only.
// No secrets live here: the browser only ever holds the learner's own
// session token (Authorization: Bearer), never any server key.
// ───────────────────────────────────────────────────────────────

export const API_URL = ((import.meta.env.VITE_LWD_API_URL as string | undefined) ?? '').replace(/\/+$/, '');
export const cloudConfigured = !!API_URL;

export interface CloudUser { id: string; username: string; firstName: string; /** Set by the teaching platform backend; absent on plain learner accounts. */ role?: 'student' | 'teacher' | 'admin' }
export interface Session { token: string; user: CloudUser; remember: boolean; expiresAt: string }

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public data: Record<string, unknown> = {}) {
    super(message);
  }
}

const SESSION_KEY = 'lwd-session';
const DEVICE_KEY = 'lwd-device';

function storages(): Storage[] {
  const out: Storage[] = [];
  try { out.push(window.localStorage); } catch { /* blocked */ }
  try { out.push(window.sessionStorage); } catch { /* blocked */ }
  return out;
}

/** Remember me → localStorage (survives restarts). Otherwise sessionStorage (cleared when the browser closes). */
export function saveSession(s: Session | null) {
  for (const st of storages()) try { st.removeItem(SESSION_KEY); } catch { /* ignore */ }
  if (!s) return;
  try {
    (s.remember ? window.localStorage : window.sessionStorage).setItem(SESSION_KEY, JSON.stringify(s));
  } catch { /* storage unavailable: session lasts for this page only */ }
}

export function loadSession(): Session | null {
  for (const st of storages()) {
    try {
      const raw = st.getItem(SESSION_KEY);
      if (!raw) continue;
      const s = JSON.parse(raw) as Session;
      if (s?.token && s.user?.id && new Date(s.expiresAt).getTime() > Date.now()) return s;
    } catch { /* ignore corrupt */ }
  }
  return null;
}

export function deviceId(): string {
  try {
    let id = window.localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
      window.localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return 'unknown-device';
  }
}

async function request<T>(path: string, opts: { method?: string; body?: unknown; token?: string; keepalive?: boolean } = {}): Promise<T> {
  if (!cloudConfigured) throw new ApiError(0, 'not_configured', 'Online accounts aren’t set up for this copy of the app yet.');
  const method = opts.method ?? (opts.body ? 'POST' : 'GET');
  // Reading, and a lesson check-in, are safe to repeat: on a dropped connection or a server error the app tries
  // twice more by itself before anyone is told.
  const repeatable = method === 'GET' || path === 'platform/lessons/sync';
  let res: Response | undefined;
  for (let attempt = 0; attempt < (repeatable ? 3 : 1); attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, attempt === 1 ? 500 : 1300));
    try {
      res = await fetch(`${API_URL}/${path}`, {
        method,
        headers: { 'content-type': 'application/json', ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
        body: opts.body ? JSON.stringify(opts.body) : undefined,
        keepalive: opts.keepalive,
        cache: 'no-store',
      });
      if (res.status < 500) break;
    } catch { res = undefined; }
  }
  if (!res) throw new ApiError(0, 'offline', 'You appear to be offline. Your progress is saved on this device and will sync when you reconnect.');
  if (res.status === 204) return undefined as T;
  let json: Record<string, unknown> = {};
  try { json = await res.json(); } catch { /* empty */ }
  if (!res.ok) throw new ApiError(res.status, String(json.error ?? 'error'), String(json.message ?? 'Something went wrong.'), json);
  return json as T;
}

type AuthResult = { token: string; expiresAt: string; user: CloudUser; recoveryCode?: string };

export const api = {
  register: (username: string, password: string, firstName: string, remember: boolean) => request<AuthResult>('register', { body: { username, password, firstName, remember } }),
  login: (username: string, password: string, remember: boolean) => request<AuthResult>('login', { body: { username, password, remember } }),
  recover: (username: string, recoveryCode: string, newPassword: string, remember: boolean) => request<AuthResult>('recover', { body: { username, recoveryCode, newPassword, remember } }),
  logout: (token: string) => request<void>('logout', { method: 'POST', token }),
  me: (token: string) => request<{ user: CloudUser }>('me', { token }),
  changePassword: (token: string, currentPassword: string, newPassword: string) => request<{ ok: true }>('change-password', { token, body: { currentPassword, newPassword } }),
  newRecoveryCode: (token: string, password: string) => request<{ recoveryCode: string }>('recovery-code', { token, body: { password } }),
  deleteAccount: (token: string, password: string) => request<void>('delete-account', { token, body: { password } }),
  getProgress: (token: string) => request<{ data: unknown; version: number; updatedAt: string | null }>('progress', { token }),
  putProgress: (token: string, data: unknown, baseVersion: number, keepalive = false) =>
    request<{ version: number; updatedAt: string }>('progress', { method: 'PUT', token, body: { data, baseVersion, deviceId: deviceId() }, keepalive }),
};

/** Phone notifications: each device opts in with its browser push subscription. */
export const pushApi = {
  key: (token: string) => request<{ key: string | null }>('push/key', { token }),
  subscribe: (token: string, sub: { endpoint: string; keys: { p256dh: string; auth: string } }, test = false) => request<{ ok: true }>('push/subscribe', { token, body: { ...sub, test } }),
  unsubscribe: (token: string, endpoint: string) => request<void>('push/unsubscribe', { token, body: { endpoint } }),
};

/** The daily practice reminder: a time of day this person chose. `available` is false until the server can send timed notifications. */
export interface Reminder { enabled: boolean; time: string; tz: string | null; available?: boolean }
export const reminderApi = {
  get: (token: string) => request<Reminder>('reminder', { token }),
  put: (token: string, r: { enabled: boolean; time: string; tz: string }) => request<Reminder>('reminder', { method: 'PUT', token, body: r }),
};

/** Problems the app ran into on this device, sent to the administrator so they can be fixed. */
export interface ProblemReport { id: number; at: string; kind: string; message: string; where: string; detail: string; device: string; build: string; username: string; firstName: string; role: string }
export const reportApi = {
  send: (token: string, r: { kind: string; message: string; where: string; detail?: string; device: string; build: string }) => request<{ ok: true }>('report', { token, body: r }),
};

export interface PlatformPerson { id: string; username: string; firstName: string; role: 'student' | 'teacher' | 'admin' }
export type PlatformKind = 'booking' | 'homework' | 'feedback' | 'activity' | 'invoice' | 'config' | 'credit' | 'student' | 'lesson' | 'resource' | 'request' | 'message' | 'notice' | 'contentreq';

/** Teaching platform endpoints (same Edge Function). Every call is scoped server-side to the signed-in person's role. */
export const platformApi = {
  people: (token: string) => request<{ people: PlatformPerson[] }>('platform/people', { token }),
  progress: (token: string, studentId: string) => request<{ data: unknown; updatedAt: string | null }>(`platform/progress/${encodeURIComponent(studentId)}`, { token }),
  records: <T>(token: string, kind: PlatformKind, studentId?: string) => request<{ records: T[] }>(`platform/records?kind=${kind}${studentId ? `&studentId=${encodeURIComponent(studentId)}` : ''}`, { token }),
  put: <T>(token: string, kind: PlatformKind, id: string, studentId: string, data: T) => request<{ record: T }>('platform/records', { method: 'PUT', token, body: { kind, id, studentId, data } }),
  submitHomework: <T>(token: string, id: string, result: unknown) => request<{ record: T }>('platform/homework/submit', { token, body: { id, result } }),
  syncLesson: <P, W>(token: string, id: string, answer?: { blockId: string; value: string }) => request<{ plan: P; work: W | null; now: string }>('platform/lessons/sync', { token, body: { id, ...(answer ?? {}) } }),
  sendWriting: <T>(token: string, input: { title: string; prompt: string; text: string; minWords?: number }) => request<{ record: T }>('platform/writing', { token, body: input }),
  reportInvoicePaid: <T>(token: string, id: string, info: { method?: string; note?: string }) => request<{ record: T }>('platform/invoices/report-paid', { token, body: { id, ...info } }),
  ai: <T>(token: string) => request<T>('platform/ai', { token }),
  aiMe: <T>(token: string) => request<T>('platform/ai/me', { token }),
  aiTutor: <T>(token: string, input: unknown) => request<T>('platform/ai/tutor', { token, body: input }),
  aiStudents: <T>(token: string) => request<T>('platform/ai/students', { token }),
  aiSetStudent: <T>(token: string, studentId: string, on: boolean, monthlyLimit?: number) => request<T>('platform/ai/students', { token, body: { studentId, on, ...(monthlyLimit === undefined ? {} : { monthlyLimit }) } }),
  aiSwitch: <T>(token: string, on: boolean) => request<T>('platform/ai/switch', { token, body: { on } }),
  aiWorksheet: <T>(token: string, input: unknown) => request<T>('platform/ai/worksheet', { token, body: input }),
  newFile: (token: string, file: { name: string; mime: string; size: number }) => request<{ file: { id: string; name: string; mime: string; size: number }; uploadUrl: string }>('platform/files', { token, body: file }),
  fileUrl: (token: string, id: string) => request<{ url: string }>(`platform/files/${encodeURIComponent(id)}`, { token }),
  slots: <T>(token: string, moveOf?: string) => request<T>(moveOf ? `platform/slots?move=${encodeURIComponent(moveOf)}` : 'platform/slots', { token }),
  updates: (token: string) => request<{ notices: number; messages: number; byStudent?: Record<string, number> }>('platform/updates', { token }),
  updatesRead: (token: string, what: { notices?: boolean; messages?: boolean; studentId?: string }) => request<void>('platform/updates/read', { token, body: what }),
  remove: (token: string, id: string) => request<void>('platform/records/delete', { method: 'POST', token, body: { id } }),
  addStudent: (token: string, input: { username: string; firstName: string; password?: string }) => request<{ user: PlatformPerson; recoveryCode: string; password?: string }>('platform/students', { token, body: input }),
};

export interface AdminUser { id: string; username: string; firstName: string; role: 'student' | 'teacher' | 'admin'; createdAt: string; lastSeenAt: string | null; progressAt: string | null; homework: number; bookings: number }
export interface AdminOverview { users: Record<string, number>; records: Record<string, number>; activeUsers7d: number; activeUsers24h: number; progressSaves: number; latestProgressAt: string | null; loginAttempts24h: number }
/** Administration endpoints (admin role only). */
export const adminApi = {
  overview: (token: string) => request<AdminOverview>('admin/overview', { token }),
  users: (token: string) => request<{ users: AdminUser[] }>('admin/users', { token }),
  setRole: (token: string, userId: string, role: 'student' | 'teacher') => request<{ user: PlatformPerson }>('admin/users/role', { token, body: { userId, role } }),
  resetPassword: (token: string, userId: string, password?: string) => request<{ user: PlatformPerson; recoveryCode: string; password?: string }>('admin/users/reset-password', { token, body: { userId, password } }),
  remove: (token: string, userId: string) => request<void>('admin/users/delete', { token, body: { userId } }),
  reports: (token: string) => request<{ reports: ProblemReport[] }>('admin/reports', { token }),
  clearReports: (token: string, id?: number) => request<void>('admin/reports/clear', { token, body: id === undefined ? {} : { id } }),
};

const KNOWN_KEY = 'lwd-known-accounts';
export interface KnownAccount { username: string; firstName: string; role?: 'student' | 'teacher' | 'admin'; at: number }
/** Accounts that have signed in on this device (no secrets: just who, for the quick-pick on the front page). */
export function knownAccounts(): KnownAccount[] {
  try { const v = JSON.parse(window.localStorage.getItem(KNOWN_KEY) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
export function rememberAccount(u: CloudUser) {
  try {
    const rest = knownAccounts().filter((k) => k.username.toLowerCase() !== u.username.toLowerCase());
    window.localStorage.setItem(KNOWN_KEY, JSON.stringify([{ username: u.username, firstName: u.firstName, role: u.role, at: Date.now() }, ...rest].slice(0, 8)));
  } catch { /* storage unavailable */ }
}
export function forgetAccount(username: string) {
  try { window.localStorage.setItem(KNOWN_KEY, JSON.stringify(knownAccounts().filter((k) => k.username.toLowerCase() !== username.toLowerCase()))); } catch { /* ignore */ }
}

/** Client-side mirror of the server's password rules (the server is authoritative). */
export function passwordProblem(pw: string, username: string): string | null {
  if (pw.length < 8) return 'Use at least 8 characters.';
  if (pw.length > 128) return 'Use at most 128 characters.';
  const u = username.trim().toLowerCase();
  if (u.length >= 4 && pw.toLowerCase().includes(u)) return 'Your password shouldn’t contain your username.';
  return null;
}
