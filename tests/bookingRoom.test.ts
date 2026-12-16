import { describe, expect, it } from 'vitest';
import { blankRoom, openRoom, roomFor, roomIdFor } from '../src/lib/platform/bookingRoom';
import { addToBank, bankCandidates, bankOf, markedPieces, toggleMark, unmark, withBoard, wordsToBank, partsOf } from '../src/lib/platform/lessonExtras';
import type { Booking, LessonBlock, LessonPlan } from '../src/lib/platform/types';

const bk: Booking = { id: 'b-123', teacherId: 't', studentId: 's', startsAt: '2026-12-16T17:00:00Z', durationMin: 60, tz: 'Europe/London', format: 'online', location: '', topic: '', prepNotes: '', status: 'scheduled', createdAt: '', updatedAt: '' };
const plan = (over: Partial<LessonPlan>): LessonPlan => ({ id: 'x', teacherId: 't', studentId: 's', title: 'L', blocks: [], live: { on: false, current: null }, createdAt: '', updatedAt: '2026-12-16T10:00:00Z', ...over });
const part: LessonBlock = { id: 'p1', type: 'text', title: 'Warm up', body: 'Hola' };
const board = (text: string) => withBoard([], { text, strokes: [], open: false }).blocks;

describe('every booked lesson has a lesson room', () => {
  it('is the lesson made for that booking', () => {
    expect(roomFor(bk, [plan({ id: roomIdFor('b-123') })])?.id).toBe('lesson-bk-b-123');
  });
  it('is the lesson planned for that student on that day, when there is one', () => {
    expect(roomFor(bk, [plan({ id: 'planned', date: '2026-12-16', blocks: [part] })])?.id).toBe('planned');
    expect(roomFor(bk, [plan({ id: 'other-day', date: '2026-12-15', blocks: [part] }), plan({ id: 'other-student', studentId: 'z', date: '2026-12-16', blocks: [part] })])).toBeNull();
  });
  it('is made blank, with only the notes and room for the whiteboard, when nothing is planned', async () => {
    const r = blankRoom(bk, 'Sam');
    expect(r).toMatchObject({ id: 'lesson-bk-b-123', studentId: 's', title: 'Lesson with Sam', date: '2026-12-16' });
    expect(partsOf(r.blocks)).toHaveLength(0);
    const saved: unknown[] = [];
    const backend = { lessons: async () => [] as LessonPlan[], saveLesson: async (i: never) => { saved.push(i); return plan({ id: (i as { id: string }).id }); } };
    expect(await openRoom(backend, bk, 'Sam')).toBe('lesson-bk-b-123');
    expect(saved).toHaveLength(1);
    // Opening it again finds the same room and makes nothing new.
    const again = { lessons: async () => [plan({ id: 'lesson-bk-b-123' })], saveLesson: async () => { throw new Error('should not save'); } };
    expect(await openRoom(again, bk, 'Sam')).toBe('lesson-bk-b-123');
  });
});

describe('words marked on the whiteboard', () => {
  it('marks and unmarks the chosen words', () => {
    const t = 'Hoy vamos a la playa';
    const m = toggleMark(t, 12, 20);
    expect(m).toBe('Hoy vamos a [[la playa]]');
    expect(toggleMark(m, 14, 22)).toBe(t); // selecting the words inside the marks
    expect(toggleMark(m, 12, 24)).toBe(t); // selecting the marks too
    expect(toggleMark('a  playa ', 2, 9)).toBe('a  [[playa]] '); // spaces stay outside
    expect(markedPieces('Hoy [[la playa]] y [[el sol = the sun]]')).toEqual([{ text: 'Hoy ', marked: false }, { text: 'la playa', marked: true }, { text: ' y ', marked: false }, { text: 'el sol = the sun', marked: true }]);
    expect(unmark('[[la playa]] = the beach')).toBe('la playa = the beach');
  });
  it('are offered when the lesson ends, with the "word = meaning" lines', () => {
    const c = bankCandidates(board('[[la playa]]\nel sol = the sun\n[[la arena = sand]]'));
    expect(c.words).toEqual(expect.arrayContaining([{ es: 'la playa', en: '' }, { es: 'el sol', en: 'the sun' }, { es: 'la arena', en: 'sand' }]));
  });
  it('are waiting for the bank until they are in it, verbs in the verb bank', () => {
    const blocks = board('[[la playa]]\n[[nadar]]\nel sol = the sun\nHoy hace calor');
    const w = wordsToBank(blocks, 'la toalla = the towel');
    expect(w.words.map((x) => x.es)).toEqual(['la playa', 'el sol', 'la toalla']);
    expect(w.verbs).toEqual([{ es: 'nadar', en: expect.any(String) }]);
    const banked = addToBank(blocks, { words: [{ es: 'la playa', en: 'the beach' }, { es: 'el sol', en: 'the sun' }], verbs: [] });
    expect(bankOf(banked).words.map((x) => x.es)).toEqual(['la playa', 'el sol']);
    expect(wordsToBank(banked, 'la toalla = the towel').words.map((x) => x.es)).toEqual(['la toalla']);
  });
  it('takes the meaning from a "word = meaning" line for a marked word', () => {
    expect(wordsToBank(board('[[la playa]]\nla playa = the beach'), '').words).toEqual([{ es: 'la playa', en: 'the beach' }]);
  });
});

describe('a word banked without its meaning', () => {
  it('is still waiting, and the morning check fills the meaning in', () => {
    const blocks = addToBank(board('[[la playa]]'), { words: [{ es: 'la playa', en: '' }], verbs: [] });
    expect(wordsToBank(blocks).words).toEqual([{ es: 'la playa', en: '' }]);
    const done = addToBank(blocks, { words: [{ es: 'la playa', en: 'the beach' }], verbs: [] });
    expect(bankOf(done).words).toEqual([{ es: 'la playa', en: 'the beach' }]);
    expect(wordsToBank(done).words).toEqual([]);
  });
});
