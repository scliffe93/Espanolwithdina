// The teacher's requests for the app's own content: words or pictures to add to (or take out of) the picture word
// bank, a new topic, and anything else in what students learn. The app's owner reads them (in the app, or with
// `node scripts/content-requests.mjs`) and makes the change in the code. Pure rules, shared by the server and the demo.

export type RequestWhat = 'add-words' | 'remove-words' | 'new-topic' | 'other';
export type RequestStatus = 'open' | 'done' | 'declined' | 'withdrawn';
export interface ContentRequest {
  id: string;
  teacherId: string;
  what: RequestWhat;
  /** The picture-bank topic it is about (its id), when there is one. */
  topicId?: string;
  /** Word ids it is about (for taking words out). */
  wordIds?: string[];
  /** The words asked for, as the teacher wrote them: one per line, Spanish and English. */
  words?: string;
  note?: string;
  /** The students it is for, so the lessons can be tailored to them. */
  forStudentIds?: string[];
  status: RequestStatus;
  /** The owner's answer when it is done or declined. */
  reply?: string;
  createdAt: string;
  updatedAt: string;
}
export const REQUEST_WHAT_LABEL: Record<RequestWhat, string> = { 'add-words': 'Add words or pictures', 'remove-words': 'Take words out', 'new-topic': 'A new topic', other: 'Something else' };

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const text = (v: unknown, max: number) => str(v).replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const ids = (v: unknown, max: number) => (Array.isArray(v) ? [...new Set(v.map(str).filter((x) => ID.test(x)))].slice(0, max) : []);

/**
 * What a save may store. A teacher writes a new request, changes it while it is open, or withdraws it; only the
 * administrator (the owner) marks it done or declined, with a reply. Returns the record or why it can't be saved.
 */
export function requestWrite(prev: ContentRequest | null, input: Record<string, unknown>, who: { userId: string; isAdmin: boolean }, id: string, nowIso: string): { request: ContentRequest; event: 'new' | 'changed' | 'answered' } | { error: string } {
  const status = str(input.status) as RequestStatus;
  if (prev && (status === 'done' || status === 'declined' || (status === 'open' && prev.status !== 'open' && prev.status !== 'withdrawn'))) {
    if (!who.isAdmin) return { error: 'Only the administrator can mark a request done.' };
    const reply = text(input.reply, 500);
    return { event: 'answered', request: { ...prev, status, ...(reply ? { reply } : {}), updatedAt: nowIso } };
  }
  if (prev && prev.teacherId !== who.userId && !who.isAdmin) return { error: 'This request belongs to someone else.' };
  if (prev && prev.status !== 'open') return { error: 'This request is closed. Make a new one.' };
  if (prev && status === 'withdrawn') return { event: 'changed', request: { ...prev, status: 'withdrawn', updatedAt: nowIso } };
  const what = (['add-words', 'remove-words', 'new-topic', 'other'] as RequestWhat[]).includes(str(input.what) as RequestWhat) ? (str(input.what) as RequestWhat) : 'other';
  const words = text(input.words, 2000), note = text(input.note, 1000), topicId = ID.test(str(input.topicId)) ? str(input.topicId) : '';
  const wordIds = ids(input.wordIds, 60), forStudentIds = ids(input.forStudentIds, 40);
  if (what === 'remove-words' ? !wordIds.length && !words : !words && !note) return { error: what === 'remove-words' ? 'Choose the words to take out.' : 'Write the words you would like, or a note.' };
  return {
    event: prev ? 'changed' : 'new',
    request: { id, teacherId: prev?.teacherId ?? who.userId, what, ...(topicId ? { topicId } : {}), ...(wordIds.length ? { wordIds } : {}), ...(words ? { words } : {}), ...(note ? { note } : {}), ...(forStudentIds.length ? { forStudentIds } : {}), status: 'open', createdAt: prev?.createdAt ?? nowIso, updatedAt: nowIso },
  };
}
