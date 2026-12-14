import { describe, expect, it } from 'vitest';
import { requestWrite, type ContentRequest } from '../supabase/functions/_shared/contentRequests';
import { colourOf, coloursUsed, insertAt, markedSlips, segmentsWithCorrections } from '../src/lib/platform/marking';
import type { Homework } from '../src/lib/platform/types';

// The teacher's word requests, highlights and emojis in marking.

const NOW = '2026-12-14T10:00:00.000Z';
describe('word requests', () => {
  const dina = { userId: 'dina', isAdmin: false }, owner = { userId: 'sam', isAdmin: true };
  it('needs words or a note, and keeps only tidy fields', () => {
    expect(requestWrite(null, { what: 'add-words' }, dina, 'r1', NOW)).toEqual({ error: 'Write the words you would like, or a note.' });
    expect(requestWrite(null, { what: 'remove-words', topicId: 'kitchen' }, dina, 'r1', NOW)).toEqual({ error: 'Choose the words to take out.' });
    const r = requestWrite(null, { what: 'add-words', topicId: 'kitchen', words: '  el cuchillo – the knife \n\n\n\nla cuchara ', forStudentIds: ['s1', 's1', 'bad id!'], status: 'done', teacherId: 'someone' }, dina, 'r1', NOW);
    expect(r).toMatchObject({ event: 'new', request: { id: 'r1', teacherId: 'dina', status: 'open', words: 'el cuchillo – the knife\n\nla cuchara', forStudentIds: ['s1'] } });
  });
  it('only the owner closes a request; the teacher can withdraw her own', () => {
    const open = (requestWrite(null, { what: 'other', note: 'More food words' }, dina, 'r1', NOW) as { request: ContentRequest }).request;
    expect(requestWrite(open, { status: 'done' }, dina, 'r1', NOW)).toEqual({ error: 'Only the administrator can mark a request done.' });
    expect(requestWrite(open, { status: 'done', reply: 'Added 12 words.' }, owner, 'r1', NOW)).toMatchObject({ event: 'answered', request: { status: 'done', reply: 'Added 12 words.' } });
    expect(requestWrite(open, { status: 'withdrawn' }, { userId: 'other', isAdmin: false }, 'r1', NOW)).toEqual({ error: 'This request belongs to someone else.' });
    const gone = (requestWrite(open, { status: 'withdrawn' }, dina, 'r1', NOW) as { request: ContentRequest }).request;
    expect(gone.status).toBe('withdrawn');
    expect('error' in requestWrite(gone, { what: 'other', note: 'again' }, dina, 'r1', NOW)).toBe(true);
  });
});

describe('highlights and emojis', () => {
  it('colours: the teacher’s choice, else red for a correction and yellow for a note', () => {
    expect(colourOf({ quote: 'a', correction: 'b' })).toBe('red');
    expect(colourOf({ quote: 'a', correction: '' })).toBe('yellow');
    expect(colourOf({ quote: 'a', correction: '', colour: 'green' })).toBe('green');
    expect(coloursUsed([{ quote: 'a', correction: '', colour: 'green' }, { quote: 'b', correction: 'c' }])).toEqual(['red', 'green']);
  });
  it('a green "well done" is laid over the text but never counted as a slip', () => {
    const text = 'Me llamo Sam y estoy de Londres.';
    const cs = [{ quote: 'Me llamo Sam', correction: '', colour: 'green' as const, emoji: '👍' }, { quote: 'estoy de', correction: 'soy de', category: 'ser-estar' as const }];
    expect(segmentsWithCorrections(text, cs).filter((s) => s.correction).map((s) => s.text)).toEqual(['Me llamo Sam', 'estoy de']);
    const h = { result: { completedAt: NOW, text }, marking: { at: NOW, corrections: cs } } as unknown as Homework;
    expect(markedSlips([h], '2026-01-01')).toEqual([{ tag: 'ser-estar', count: 1, examples: ['estoy de → soy de'] }]);
  });
  it('an emoji goes in where the caret is', () => {
    expect(insertAt('Muy bien', ' 🎉', 3, 3)).toEqual({ value: 'Muy 🎉 bien', caret: 6 });
    expect(insertAt('Muy bien', '🎉')).toEqual({ value: 'Muy bien🎉', caret: 10 });
  });
});
