import { beforeEach, describe, expect, it } from 'vitest';
import * as hashwasm from 'hash-wasm';
import { argon2Hasher, createHandler } from '../supabase/functions/_shared/account-core';
import { createPgliteDb } from '../server/pglite-db';
import { changeNotice, messageNotice, messageWrite, type Message } from '../supabase/functions/_shared/messages';

// Messages between Dina and a student, the "Updates" list behind the red dot, and accepting or declining a change.

const ORIGIN = 'https://scliffe93.github.io';
let handle: (r: Request) => Promise<Response>;
let clock = 0;
beforeEach(async () => {
  const made = await createPgliteDb();
  clock = Date.UTC(2026, 11, 7, 9, 0);
  handle = createHandler(made.db, argon2Hasher(hashwasm), { allowedOrigins: [ORIGIN], now: () => clock, teacherUsernames: ['Dina'], adminUsernames: ['owner'] });
});
async function call(path: string, opts: { method?: string; body?: unknown; token?: string } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json', origin: ORIGIN, 'x-forwarded-for': '203.0.113.7' };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  const res = await handle(new Request(`https://example.supabase.co/functions/v1/account/${path}`, { method: opts.method ?? (opts.body ? 'POST' : 'GET'), headers, body: opts.body ? JSON.stringify(opts.body) : undefined }));
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}
async function register(username: string, firstName = username) {
  const r = await call('register', { body: { username, password: 'mi casa es tu casa 2026', firstName, remember: true } });
  expect(r.status).toBe(201);
  return { token: r.json.token as string, id: r.json.user.id as string };
}
const put = (token: string, kind: string, id: string, studentId: string, data: Record<string, unknown>) => call('platform/records', { method: 'PUT', token, body: { kind, id, studentId, data } });
const list = (token: string, kind: string, studentId?: string) => call(`platform/records?kind=${kind}${studentId ? `&studentId=${studentId}` : ''}`, { token });
const counts = (token: string) => call('platform/updates', { token });
const booking = (studentId: string, startsAt: string) => ({ studentId, startsAt, durationMin: 60, format: 'online', topic: 'El pasado', tz: 'Europe/London', status: 'scheduled' });

describe('messages and updates', () => {
  it('Dina and a student write to each other; each sees a red dot until the conversation is opened', async () => {
    const dina = await register('dina', 'Dina'); const sam = await register('sam', 'Sam'); const ana = await register('anneka', 'Anneka');
    expect((await put(dina.token, 'message', 'msg-000000001', sam.id, { body: '  Hola Sam, see you on Wednesday.  ' })).json.record).toMatchObject({ from: 'teacher', teacherId: dina.id, studentId: sam.id, body: 'Hola Sam, see you on Wednesday.' });
    expect((await counts(sam.token)).json).toMatchObject({ messages: 1, notices: 0 });
    expect((await counts(ana.token)).json).toMatchObject({ messages: 0 });
    expect((await list(ana.token, 'message')).json.records).toEqual([]); // never someone else's conversation
    // Sam answers: it goes to Dina, whoever Sam says it is from.
    const r = await put(sam.token, 'message', 'msg-000000002', sam.id, { body: 'Thanks!', from: 'teacher', about: { bookingId: 'bk-12345678', change: 'moved', startsAt: '2026-12-09T17:00:00Z' }, ask: true });
    expect(r.json.record).toMatchObject({ from: 'student', teacherId: dina.id });
    expect(r.json.record.about).toBeUndefined();
    expect(r.json.record.ask).toBeUndefined();
    expect((await counts(dina.token)).json).toMatchObject({ messages: 1, byStudent: { [sam.id]: 1 } });
    // Opening the conversation clears the dot for that person only.
    expect((await call('platform/updates/read', { token: sam.token, body: { messages: true } })).status).toBe(204);
    expect((await counts(sam.token)).json.messages).toBe(0);
    expect((await counts(dina.token)).json.messages).toBe(1);
    await call('platform/updates/read', { token: dina.token, body: { messages: true, studentId: sam.id } });
    expect((await counts(dina.token)).json.messages).toBe(0);
    // A sent message can't be rewritten, and a student can't write into someone else's conversation.
    expect((await put(dina.token, 'message', 'msg-000000001', sam.id, { body: 'Changed' })).status).toBe(400);
    expect((await put(ana.token, 'message', 'msg-000000003', sam.id, { body: 'Hi' })).status).toBe(403);
    expect((await put(ana.token, 'message', 'msg-000000001', ana.id, { readAt: 'x' })).status).toBe(404);
    expect((await put(sam.token, 'message', 'msg-000000004', sam.id, { body: '   ' })).status).toBe(400);
  });

  it('changes the teacher makes appear in the student’s Updates, and opening them clears the dot', async () => {
    const dina = await register('dina', 'Dina'); const sam = await register('sam', 'Sam');
    await put(dina.token, 'booking', 'bk-000000001', sam.id, booking(sam.id, '2026-12-09T17:00:00.000Z'));
    await put(dina.token, 'booking', 'bk-000000001', sam.id, booking(sam.id, '2026-12-10T17:00:00.000Z'));
    const ns = (await list(sam.token, 'notice')).json.records as { title: string; readAt?: string }[];
    // One update per lesson while unread: the newest says what happened last.
    expect(ns.map((n) => n.title)).toEqual(['Lesson moved']);
    await put(dina.token, 'feedback', 'fb-000000001', sam.id, { kind: 'general', body: 'Muy bien hoy.', createdAt: '2026-12-07T09:00:00Z' });
    expect((await counts(sam.token)).json.notices).toBe(2);
    expect((await list(dina.token, 'notice')).json.records).toEqual([]); // the teacher reads only her own updates
    expect((await put(dina.token, 'notice', 'ntc-000000001', sam.id, { title: 'x' })).status).toBe(403);
    await call('platform/updates/read', { token: sam.token, body: { notices: true } });
    expect((await counts(sam.token)).json.notices).toBe(0);
    expect(((await list(sam.token, 'notice')).json.records as { readAt?: string }[]).every((n) => n.readAt)).toBe(true);
    // Moving it again while the last one is unread replaces it rather than piling up.
    await put(dina.token, 'booking', 'bk-000000001', sam.id, booking(sam.id, '2026-12-11T17:00:00.000Z'));
    await put(dina.token, 'booking', 'bk-000000001', sam.id, booking(sam.id, '2026-12-11T18:00:00.000Z'));
    expect((await counts(sam.token)).json.notices).toBe(1);
    // Old updates are cleared out.
    clock += 100 * 24 * 3600_000;
    const again = (await call('login', { body: { username: 'sam', password: 'mi casa es tu casa 2026' } })).json.token as string;
    await call('platform/updates/read', { token: again, body: { notices: true } });
    expect((await list(again, 'notice')).json.records).toEqual([]);
  });

  it('a student accepts or declines a change once, and Dina is told', async () => {
    const dina = await register('dina', 'Dina'); const sam = await register('sam', 'Sam');
    const about = { bookingId: 'bk-000000001', change: 'moved', startsAt: '2026-12-10T17:00:00.000Z', fromStartsAt: '2026-12-09T17:00:00.000Z', topic: 'El pasado' };
    expect((await put(dina.token, 'message', 'msg-000000010', sam.id, { body: 'Can we move to Thursday?', about, ask: true })).json.record).toMatchObject({ ask: true, about: { change: 'moved' } });
    expect((await counts(sam.token)).json).toMatchObject({ messages: 0, asks: 1 }); // waiting for an answer, counted once
    // Dina can't answer for Sam; Sam answers once.
    expect((await put(dina.token, 'message', 'msg-000000010', sam.id, { answer: { status: 'accepted' } })).status).toBe(400);
    const a = await put(sam.token, 'message', 'msg-000000010', sam.id, { answer: { status: 'declined', note: 'I work on Thursdays.' } });
    expect(a.json.record.answer).toMatchObject({ status: 'declined', note: 'I work on Thursdays.' });
    expect(a.json.record.body).toBe('Can we move to Thursday?');
    expect((await put(sam.token, 'message', 'msg-000000010', sam.id, { answer: { status: 'accepted' } })).status).toBe(400);
    expect((await counts(sam.token)).json.asks).toBe(0);
    const ns = (await list(dina.token, 'notice')).json.records as { title: string; body: string; url: string }[];
    expect(ns[0]).toMatchObject({ title: 'Sam can’t make the new time', body: 'I work on Thursdays.' });
    expect(ns[0].url).toContain(sam.id);
    // A cancellation can't ask for an answer.
    const c = await put(dina.token, 'message', 'msg-000000011', sam.id, { body: 'Sorry, I have to cancel.', about: { ...about, change: 'cancelled' }, ask: true });
    expect(c.json.record.ask).toBeUndefined();
  });

  it('what a student does reaches Dina’s Updates', async () => {
    const dina = await register('dina', 'Dina'); const sam = await register('sam', 'Sam');
    await put(dina.token, 'homework', 'hw-000000001', sam.id, { activity: { kind: 'written', title: 'Mi fin de semana' }, instructions: '', dueAt: '2026-12-10T00:00:00Z', assignedAt: '2026-12-07T00:00:00Z', status: 'assigned' });
    await call('platform/homework/submit', { token: sam.token, body: { id: 'hw-000000001', result: { completedAt: '2026-12-07T10:00:00Z', text: 'El sábado fui al cine con mi hermana.' } } });
    const ns = (await list(dina.token, 'notice')).json.records as { title: string }[];
    expect(ns.map((n) => n.title)).toContain('Sam handed in homework');
    expect((await counts(dina.token)).json.notices).toBeGreaterThan(0);
  });
});

describe('word requests', () => {
  it('Dina asks for words, the owner marks it done, and each is told', async () => {
    const dina = await register('dina', 'Dina'); const sam = await register('sam', 'Sam');
    const r = await put(dina.token, 'contentreq', 'creq-00000001', dina.id, { what: 'add-words', topicId: 'kitchen', words: 'el cuchillo – the knife', forStudentIds: [sam.id] });
    expect(r.json.record).toMatchObject({ status: 'open', teacherId: dina.id, forStudentIds: [sam.id] });
    expect((await put(sam.token, 'contentreq', 'creq-00000002', sam.id, { what: 'other', note: 'x' })).status).toBe(403); // students can't
    expect((await list(sam.token, 'contentreq')).json.records).toEqual([]);
    expect((await put(dina.token, 'contentreq', 'creq-00000001', dina.id, { status: 'done' })).status).toBe(403); // only the owner closes it
    const owner = await register('owner', 'Owner');
    expect((await list(owner.token, 'contentreq')).json.records).toHaveLength(1); // the owner sees everyone's
    expect((await list(owner.token, 'notice')).json.records).toEqual([]); // asked before the owner had an account
    const done = await put(owner.token, 'contentreq', 'creq-00000001', dina.id, { status: 'done', reply: 'Added the knife.' });
    expect(done.json.record).toMatchObject({ status: 'done', reply: 'Added the knife.', teacherId: dina.id, words: 'el cuchillo – the knife' });
    expect(((await list(dina.token, 'notice')).json.records as { title: string }[]).map((n) => n.title)).toContain('Your words request is done');
    await put(dina.token, 'contentreq', 'creq-00000003', dina.id, { what: 'new-topic', words: 'At the doctor’s' });
    expect(((await list(owner.token, 'notice')).json.records as { title: string }[])[0].title).toBe('Dina asks for a change to the words');
  });
});

describe('message rules', () => {
  const ids = { id: 'm1', studentId: 's1', teacherId: 't1' };
  it('keeps text tidy and short', () => {
    const r = messageWrite(null, { body: 'a\n\n\n\n b' + 'x'.repeat(3000) }, { isTeacher: true }, ids, '2026-01-01T00:00:00.000Z');
    expect('message' in r && r.message.body.startsWith('a\n\n b')).toBe(true);
    expect('message' in r && r.message.body.length).toBe(2000);
  });
  it('only the person a message was sent to marks it read', () => {
    const m = { ...ids, from: 'teacher', body: 'Hi', createdAt: 'x' } as Message;
    expect('error' in messageWrite(m, { readAt: true }, { isTeacher: true }, ids, 'now')).toBe(true);
    expect(messageWrite(m, { readAt: true }, { isTeacher: false }, ids, 'now')).toMatchObject({ event: 'read', message: { readAt: 'now' } });
  });
  it('says who changed what', () => {
    expect(changeNotice('booking', { status: 'scheduled', startsAt: 'a' }, { id: 'b', status: 'cancelled', startsAt: 'a' }, 'Dina')?.title).toBe('Lesson cancelled');
    const m = { ...ids, from: 'teacher', body: 'New time', createdAt: 'x', about: { bookingId: 'bk1', change: 'moved', startsAt: 'y' }, ask: true } as Message;
    expect(messageNotice(m, 'sent', 'Dina')).toMatchObject({ title: 'Dina has moved a lesson', tag: 'bk-bk1' });
    expect(messageNotice({ ...m, answer: { status: 'accepted', at: 'z' } }, 'answered', 'Sam')?.title).toBe('Sam accepted the new time');
  });
});

// The live database keeps each record's data as a JSON string, not an object (the local one keeps objects). Every
// query that looks inside a record must work both ways: here every record is turned into a string as soon as it is
// written, as on the live site.
describe('when records are kept as text, as in the live database', () => {
  beforeEach(async () => {
    const made = await createPgliteDb();
    const db = { ...made.db, query: async (sql: string, params?: unknown[]) => {
      const out = await made.db.query(sql as never, params as never);
      if (/^\s*(insert into|update) public\.lwd_platform/i.test(sql)) await made.db.query("update public.lwd_platform set data = to_jsonb(data::text) where jsonb_typeof(data) = 'object'" as never, [] as never);
      return out;
    } } as typeof made.db;
    clock = Date.UTC(2026, 11, 7, 9, 0);
    handle = createHandler(db, argon2Hasher(hashwasm), { allowedOrigins: [ORIGIN], now: () => clock, teacherUsernames: ['Dina'], adminUsernames: ['owner'] });
  });
  it('counts, reads and clears messages, changes and updates', async () => {
    const dina = await register('dina', 'Dina'); const sam = await register('sam', 'Sam');
    await put(dina.token, 'message', 'msg-000000001', sam.id, { body: 'Hola Sam' });
    expect((await counts(sam.token)).json).toMatchObject({ messages: 1 });
    await put(sam.token, 'message', 'msg-000000002', sam.id, { body: 'Hola Dina' });
    expect((await counts(dina.token)).json).toMatchObject({ messages: 1, byStudent: { [sam.id]: 1 } });
    expect((await call('platform/updates/read', { token: sam.token, body: { messages: true } })).status).toBe(204);
    expect((await counts(sam.token)).json.messages).toBe(0);
    // A change Dina asks about counts as an ask until Sam answers it.
    await put(dina.token, 'message', 'msg-000000003', sam.id, { body: 'Moved', about: { bookingId: 'bk-12345678', change: 'moved', startsAt: '2026-12-09T17:00:00Z', fromStartsAt: '2026-12-08T17:00:00Z' }, ask: true });
    expect((await counts(sam.token)).json).toMatchObject({ messages: 0, asks: 1 });
    await put(sam.token, 'message', 'msg-000000003', sam.id, { answer: { status: 'accepted' } });
    expect((await counts(sam.token)).json.asks).toBe(0);
    // Sam's answer is an update for Dina; reading it clears it.
    expect((await counts(dina.token)).json.notices).toBe(1);
    expect((await call('platform/updates/read', { token: dina.token, body: { notices: true } })).status).toBe(204);
    expect((await counts(dina.token)).json.notices).toBe(0);
    expect((await list(dina.token, 'notice')).json.records[0].readAt).toBeTruthy();
  });
});

describe('formatted messages', () => {
  it('phone notifications show the words without the formatting marks', () => {
    const m = { id: 'm1', teacherId: 't', studentId: 's', from: 'teacher', body: 'Hola, mañana {{red|{{b|no}}}} hay clase. Repasa [[la playa]].', createdAt: '2026-12-22T10:00:00Z' } as Message;
    expect(messageNotice(m, 'sent', 'Dina')?.body).toBe('Hola, mañana no hay clase. Repasa la playa.');
  });
});
