// Messages between the teacher and a student, and notices (the "Updates" list). One set of rules, used by the
// server (account-core.ts) and by the demo backend in the app, so both behave the same. Pure: no database, no clock.

export const MESSAGE_MAX = 2000;
export const ANSWER_NOTE_MAX = 300;

/** A change to a lesson that a message tells the student about. */
export type LessonChangeKind = 'moved' | 'changed' | 'cancelled';
export interface LessonChange {
  bookingId: string;
  change: LessonChangeKind;
  /** The lesson's time now (for a cancelled lesson, the time it had). */
  startsAt: string;
  /** For a moved lesson: the time it had before. */
  fromStartsAt?: string;
  tz?: string;
  topic?: string;
}
export type AnswerStatus = 'accepted' | 'declined';
export interface Message {
  id: string;
  teacherId: string;
  studentId: string;
  from: 'teacher' | 'student';
  body: string;
  createdAt: string;
  /** When the person it was sent to opened it. */
  readAt?: string;
  /** A message about a change to a lesson. */
  about?: LessonChange;
  /** The teacher asks the student to accept or decline the change. */
  ask?: boolean;
  answer?: { status: AnswerStatus; note?: string; at: string };
}
/** One line in someone's "Updates": what changed, for them. */
export interface Notice {
  id: string;
  userId: string;
  title: string;
  body: string;
  /** Where in the app it leads (a hash route such as "#/student/homework"). */
  url: string;
  tag: string;
  createdAt: string;
  readAt?: string;
}
export type NoticeText = Pick<Notice, 'title' | 'body' | 'url' | 'tag'>;

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const validIso = (v: unknown) => { const t = Date.parse(str(v)); return Number.isFinite(t) ? new Date(t).toISOString() : ''; };
/** Message text: trimmed, no more than two blank lines in a row, at most MESSAGE_MAX characters. */
export function cleanBody(v: unknown, max = MESSAGE_MAX): string {
  return str(v).replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
}
export function cleanChange(v: unknown): LessonChange | null {
  const c = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const bookingId = str(c.bookingId);
  const change = str(c.change) as LessonChangeKind;
  const startsAt = validIso(c.startsAt);
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(bookingId) || !['moved', 'changed', 'cancelled'].includes(change) || !startsAt) return null;
  const fromStartsAt = validIso(c.fromStartsAt), tz = str(c.tz).slice(0, 64), topic = str(c.topic).replace(/\s+/g, ' ').trim().slice(0, 120);
  return { bookingId, change, startsAt, ...(fromStartsAt ? { fromStartsAt } : {}), ...(tz ? { tz } : {}), ...(topic ? { topic } : {}) };
}

export type WriteResult = { message: Message; event: 'sent' | 'read' | 'answered' } | { error: string };

/**
 * What a write to a message may store. A new message comes from whoever sends it (a student cannot attach a lesson
 * change or ask for an answer). Once sent, a message never changes, except that the person it was sent to can mark it
 * read, and a student can answer a change they were asked about, once.
 */
export function messageWrite(prev: Message | null, input: Record<string, unknown>, who: { isTeacher: boolean }, ids: { id: string; studentId: string; teacherId: string }, nowIso: string): WriteResult {
  if (!prev) {
    const body = cleanBody(input.body);
    if (!body) return { error: 'Write a message first.' };
    if (!who.isTeacher) return { event: 'sent', message: { id: ids.id, teacherId: ids.teacherId, studentId: ids.studentId, from: 'student', body, createdAt: nowIso } };
    const about = input.about === undefined || input.about === null ? null : cleanChange(input.about);
    if (input.about && !about) return { error: 'That lesson change could not be read.' };
    const ask = input.ask === true && !!about && about.change !== 'cancelled';
    return { event: 'sent', message: { id: ids.id, teacherId: ids.teacherId, studentId: ids.studentId, from: 'teacher', body, createdAt: nowIso, ...(about ? { about } : {}), ...(ask ? { ask: true } : {}) } };
  }
  const forMe = who.isTeacher ? prev.from === 'student' : prev.from === 'teacher';
  const a = (input.answer && typeof input.answer === 'object' ? input.answer : null) as Record<string, unknown> | null;
  if (a) {
    if (who.isTeacher || !prev.ask || prev.from !== 'teacher') return { error: 'Only the student can answer this.' };
    if (prev.answer) return { error: 'You have already answered this.' };
    const status = str(a.status);
    if (status !== 'accepted' && status !== 'declined') return { error: 'Accept or decline the change.' };
    const note = cleanBody(a.note, ANSWER_NOTE_MAX);
    return { event: 'answered', message: { ...prev, readAt: prev.readAt ?? nowIso, answer: { status, ...(note ? { note } : {}), at: nowIso } } };
  }
  if (input.readAt) {
    if (!forMe) return { error: 'Only the person it was sent to can mark it read.' };
    return { event: 'read', message: prev.readAt ? prev : { ...prev, readAt: nowIso } };
  }
  return { error: 'A message can’t be changed once it has been sent.' };
}

/** Text without the formatting marks the app's text boxes store ({{red|…}}, {{b|…}}, [[…]]), for phone notifications. */
export const plainText = (t: string) => { let s = t, prev; do { prev = s; s = s.replace(/\{\{(red|yellow|green|blue|purple|b|i|u)\|([^{}\n]*?)\}\}/g, '$2'); } while (s !== prev); return s.replace(/\[\[([^[\]\n]{1,80})\]\]/g, '$1'); };
const clip = (v: unknown, n = 90) => { const t = plainText(str(v)).replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

/** The notice the other person gets for a message event; null when none is due (marking read). */
export function messageNotice(m: Message, event: 'sent' | 'read' | 'answered', fromName: string): NoticeText | null {
  if (event === 'read') return null;
  if (event === 'answered' && m.answer) {
    const what = m.about?.change === 'moved' ? 'the new time' : 'the change';
    return { title: m.answer.status === 'accepted' ? `${fromName} accepted ${what}` : `${fromName} can’t make ${what}`, body: m.answer.note ? clip(m.answer.note) : clip(m.about?.topic) || 'Tap to see the lesson.', url: `#/inbox?tab=messages&student=${m.studentId}`, tag: `ans-${m.id}` };
  }
  if (m.from === 'student') return { title: `Message from ${fromName}`, body: clip(m.body), url: `#/inbox?tab=messages&student=${m.studentId}`, tag: `msg-${m.studentId}` };
  const title = m.about?.change === 'moved' ? `${fromName} has moved a lesson` : m.about?.change === 'cancelled' ? `${fromName} has cancelled a lesson` : m.about ? `${fromName} has changed a lesson` : `Message from ${fromName}`;
  return { title, body: m.ask ? `${clip(m.body, 70)} Please accept or decline.` : clip(m.body), url: '#/inbox?tab=messages', tag: m.about ? `bk-${m.about.bookingId}` : `msg-${m.studentId}` };
}

/**
 * What the student is told when the teacher saves a record for them (the same words as the phone notification).
 * Null when nothing worth telling changed. `teacherName` is the teacher's first name.
 */
export function changeNotice(kind: string, prev: Record<string, unknown> | null, rec: Record<string, unknown>, teacherName: string): NoticeText | null {
  const from = teacherName, id = str(rec.id);
  if (kind === 'homework') {
    const title = clip((rec.activity as Record<string, unknown> | undefined)?.title) || 'Tap to see it.';
    if (!prev) return { title: `New homework from ${from}`, body: rec.plan ? 'Your plan for the week is ready.' : title, url: '#/student/homework', tag: 'hw-new' };
    if (rec.status === 'reviewed' && prev.status !== 'reviewed') return { title: `${from} has marked your homework`, body: title, url: '#/student/homework', tag: `hw-${id}` };
    return null;
  }
  if (kind === 'resource') return prev ? null : { title: `New learning from ${from}`, body: `${clip(rec.title)}. It stays in your learning bank.`, url: '#/student/learning', tag: 'res-new' };
  if (kind === 'feedback') return prev ? null : { title: `New feedback from ${from}`, body: clip(rec.body) || 'Tap to read it.', url: '#/student/feedback', tag: `fb-${id}` };
  if (kind === 'booking') {
    if (rec.status === 'scheduled' && !prev) return { title: `Lesson booked with ${from}`, body: 'Tap to see the day and time.', url: '#/student', tag: `bk-${id}` };
    if (prev && prev.status === 'scheduled' && rec.status === 'cancelled') return { title: 'Lesson cancelled', body: `${from} has cancelled a lesson. Tap for details.`, url: '#/student', tag: `bk-${id}` };
    if (prev && rec.status === 'scheduled' && prev.startsAt !== rec.startsAt) return { title: 'Lesson moved', body: `${clip(rec.topic) ? `${clip(rec.topic)}. ` : `${from} has changed the time of a lesson. `}Tap to see the new time.`, url: '#/student', tag: `bk-${id}` };
    return null;
  }
  if (kind === 'invoice') {
    const number = clip(rec.number, 30) || 'Invoice';
    if (rec.status === 'sent' && (!prev || prev.status === 'draft')) return { title: `New invoice from ${from}`, body: `${number}. Tap to see the amount and how to pay.`, url: '#/student/invoices', tag: `inv-${id}` };
    if (rec.status === 'paid' && prev && prev.status !== 'paid') return { title: 'Payment received', body: `${from} has marked ${number} as paid. Thank you.`, url: '#/student/invoices', tag: `inv-${id}` };
    return null;
  }
  if (kind === 'lesson') {
    const was = (prev?.live as { on?: boolean } | undefined)?.on === true, is = (rec.live as { on?: boolean } | undefined)?.on === true;
    return is && !was ? { title: `${from} has opened your lesson`, body: `${clip(rec.title)}. Tap to join on this device.`, url: `#/student/room/${id}`, tag: `lesson-${id}` } : null;
  }
  if (kind === 'request') {
    if (rec.status !== 'declined' || prev?.status !== 'pending') return null;
    return prev.moveOf
      ? { title: 'Time change not possible', body: clip(rec.reply) || `${from} can’t move your lesson to that time, so it stays as booked.`, url: '#/student/calendar', tag: `req-${id}` }
      : { title: 'Lesson request declined', body: clip(rec.reply) || `${from} can’t do that time. Tap to choose another.`, url: '#/student', tag: `req-${id}` };
  }
  if (kind === 'student') {
    const had = new Set(Array.isArray(prev?.unlocked) ? (prev!.unlocked as unknown[]) : []);
    const added = rec.stepped === true && Array.isArray(rec.unlocked) ? (rec.unlocked as unknown[]).filter((x) => !had.has(x)) : [];
    if (!added.length || prev?.stepped !== true) return null;
    const verbs = added.some((x) => String(x).startsWith('verbs-')), words = added.some((x) => !String(x).startsWith('verbs-'));
    return { title: verbs && words ? 'New verbs and words unlocked' : verbs ? 'New verbs unlocked' : 'New words unlocked', body: `${from} has released more for you to practise.`, url: verbs ? '#/verbs' : '#/review', tag: 'release' };
  }
  return null;
}

/** Notices kept per person: older ones go (the list is for what changed recently). */
export const NOTICES_KEPT = 100;

/**
 * What the teacher is told when a student does something (the same words as her phone notification). Null when
 * nothing is due. `fmt` writes a time in the teacher's own time zone.
 */
export function teacherNotice(kind: string, prev: Record<string, unknown> | null, rec: Record<string, unknown>, studentName: string, fmt: (iso: unknown) => string): NoticeText | null {
  const who = studentName, id = str(rec.id);
  if (kind === 'request' && !prev && rec.status === 'pending') {
    return rec.moveOf
      ? { title: `${who} asks to move a lesson`, body: `From ${fmt(rec.fromStartsAt)} to ${fmt(rec.startsAt)}. Tap to accept or decline.`, url: '#/teach/calendar', tag: `req-${id}` }
      : { title: `Lesson request from ${who}`, body: `${fmt(rec.startsAt)}, ${rec.format === 'in-person' ? `face to face (${clip(rec.location, 40)})` : 'online'}. Tap to accept or decline.`, url: '#/teach/calendar', tag: `req-${id}` };
  }
  if (kind === 'homework') {
    const title = clip((rec.activity as Record<string, unknown> | undefined)?.title);
    if (!prev && rec.status === 'submitted') return { title: `${who} sent you some writing`, body: title || 'Tap to mark it.', url: '#/teach/homework', tag: `sub-${id}` };
    if (prev && rec.status === 'submitted' && prev.status !== 'submitted' && prev.status !== 'reviewed') return { title: `${who} handed in homework`, body: title || 'Tap to review it.', url: '#/teach/homework', tag: `sub-${id}` };
    return null;
  }
  if (kind === 'invoice' && rec.paymentReported && !prev?.paymentReported) {
    const pm = clip((rec.paymentReported as Record<string, unknown>).method, 40);
    return { title: `${who} says an invoice is paid`, body: `${clip(rec.number, 30) || 'Invoice'}${pm ? ` · ${pm}` : ''}. Tap to confirm it.`, url: '#/teach/invoices', tag: `inv-${id}` };
  }
  return null;
}
