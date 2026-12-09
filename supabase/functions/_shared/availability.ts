// ───────────────────────────────────────────────────────────────
// When students can ask for a lesson. The teacher gives her weekly hours
// (Monday 9:00–12:00, Wednesday 17:00–20:00…) in her own time zone, blocks
// out dates or parts of days (holidays, appointments), and chooses the
// lesson length, how much notice she needs and how far ahead students can
// look. Free slots are her hours cut into lessons, minus anything past the
// notice, blocked, or overlapping a lesson or a pending request.
// Shared by the server (which checks every request) and the app.
// ───────────────────────────────────────────────────────────────

export interface WeeklyHours { /** 1 = Monday … 7 = Sunday */ day: number; start: string; end: string }
export interface BlockedTime { from: string; to: string; /** Only part of each day, when given. */ start?: string; end?: string; note?: string }
export interface Availability {
  /** Students may ask for lessons. */
  open: boolean;
  weekly: WeeklyHours[];
  blocked: BlockedTime[];
  /** Lesson length offered, in minutes. */
  slotMin: number;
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

export const DEFAULT_AVAILABILITY: Availability = { open: false, weekly: [], blocked: [], slotMin: 60, tz: 'Europe/Madrid', noticeHours: 24, weeksAhead: 4, formats: ['online', 'in-person'] };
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
  return { open: r.open === true, weekly, blocked, slotMin: num(r.slotMin, 15, 180, 60), tz, noticeHours: num(r.noticeHours, 0, 24 * 14, 24), weeksAhead: num(r.weeksAhead, 1, 12, 4), formats: formats.length ? formats : ['online'], ...(inPersonNote ? { inPersonNote } : {}) };
}

/** Offset (minutes east of UTC) of `zone` at the instant `utcMs`. */
function offset(zone: string, utcMs: number): number {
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

/** Whether a student may ask for exactly this lesson now: one of her free times, of her usual length. */
export function isFreeSlot(av: Availability, busy: Busy[], startsAt: string, durationMin: number, nowMs: number): boolean {
  return durationMin === av.slotMin && isFreeTime(av, busy, startsAt, durationMin, nowMs);
}

/** Whether a lesson of this length could start at this time (used when moving a lesson, which keeps its length). */
export function isFreeTime(av: Availability, busy: Busy[], startsAt: string, durationMin: number, nowMs: number): boolean {
  const at = Date.parse(startsAt);
  return Number.isFinite(at) && durationMin >= 5 && durationMin <= 600 && freeSlots(av, busy, nowMs, Infinity, durationMin).some((s) => Date.parse(s.startsAt) === at);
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
