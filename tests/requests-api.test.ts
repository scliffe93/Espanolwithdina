import { beforeEach, describe, expect, it } from 'vitest';
import * as hashwasm from 'hash-wasm';
import { argon2Hasher, createHandler } from '../supabase/functions/_shared/account-core';
import { createPgliteDb } from '../server/pglite-db';

// Lesson requests on real Postgres (PGlite): the teacher sets her hours, a student sees only free slots, asks for one,
// and the server refuses anything that is not free; the teacher accepts or declines.

const ORIGIN = 'https://scliffe93.github.io';
let handle: (r: Request) => Promise<Response>;
let clock = 0;
beforeEach(async () => {
  const made = await createPgliteDb();
  clock = Date.UTC(2026, 11, 7, 7, 0); // Monday 7 December, 08:00 in Madrid
  handle = createHandler(made.db, argon2Hasher(hashwasm), { allowedOrigins: [ORIGIN], now: () => clock, teacherUsernames: ['Dina'] });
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
// Fixed hour-long lessons on the hour; the flexible tests at the end let students choose.
const hours = { open: true, weekly: [{ day: 3, start: '17:00', end: '20:00' }], blocked: [], slotMin: 60, lengths: [60], stepMin: 60, tz: 'Europe/Madrid', noticeHours: 24, weeksAhead: 2 };

describe('lesson requests', () => {
  it('a student sees free slots only once the teacher opens her hours', async () => {
    const dina = await register('dina', 'Dina'); const sam = await register('sam', 'Sam');
    expect((await call('platform/slots', { token: sam.token })).json).toMatchObject({ open: false, slots: [] });
    expect((await put(dina.token, 'config', `config-${dina.id}`, dina.id, { availability: hours })).status).toBe(200);
    const s = await call('platform/slots', { token: sam.token });
    expect(s.json.open).toBe(true);
    expect(s.json.slots.length).toBe(6); // Wednesdays 9 and 16 Dec, 17:00, 18:00, 19:00
    expect(s.json.slots[0]).toEqual({ startsAt: '2026-12-09T16:00:00.000Z', durationMin: 60 });
    expect(JSON.stringify(s.json)).not.toContain('studentId'); // never who has the other times
  });

  it('accepts a request for a free slot only, takes it off the list, and limits how many wait', async () => {
    const dina = await register('dina', 'Dina'); const sam = await register('sam', 'Sam'); const ana = await register('anneka', 'Anneka');
    await put(dina.token, 'config', `config-${dina.id}`, dina.id, { availability: hours });
    const slots = (await call('platform/slots', { token: sam.token })).json.slots as { startsAt: string; durationMin: number }[];
    const ask = (who: { token: string; id: string }, id: string, startsAt: string, extra: Record<string, unknown> = {}) => put(who.token, 'request', id, who.id, { startsAt, durationMin: 60, status: 'pending', note: 'Quiero practicar el pasado', ...extra });
    const r = await ask(sam, 'req-sam-0001', slots[0].startsAt);
    expect(r.status).toBe(200);
    expect(r.json.record).toMatchObject({ status: 'pending', teacherId: dina.id, studentId: sam.id, note: 'Quiero practicar el pasado' });
    // The slot is gone for everyone, and nobody else can ask for it.
    expect((await call('platform/slots', { token: ana.token })).json.slots.map((x: { startsAt: string }) => x.startsAt)).not.toContain(slots[0].startsAt);
    expect((await ask(ana, 'req-ana-00001', slots[0].startsAt)).status).toBe(409);
    // Not one of her times, the wrong length, or a status other than waiting.
    expect((await ask(ana, 'req-ana-00002', '2026-12-09T16:30:00.000Z')).status).toBe(409);
    expect((await ask(ana, 'req-ana-00003', slots[1].startsAt, { durationMin: 90 })).status).toBe(409);
    expect((await ask(ana, 'req-ana-00004', slots[1].startsAt, { status: 'accepted' })).status).toBe(400);
    // At most three waiting.
    expect((await ask(sam, 'req-sam-0002', slots[1].startsAt)).status).toBe(200);
    expect((await ask(sam, 'req-sam-0003', slots[2].startsAt)).status).toBe(200);
    expect((await ask(sam, 'req-sam-0004', slots[3].startsAt)).status).toBe(429);
    // A student cannot touch someone else's request, and sees only their own.
    expect((await put(ana.token, 'request', 'req-sam-0001', sam.id, { status: 'cancelled' })).status).toBe(403);
    expect((await call('platform/records?kind=request', { token: ana.token })).json.records).toEqual([]);
    // Cancelling frees the slot again.
    expect((await put(sam.token, 'request', 'req-sam-0003', sam.id, { status: 'cancelled' })).json.record.status).toBe('cancelled');
    expect((await call('platform/slots', { token: ana.token })).json.slots.map((x: { startsAt: string }) => x.startsAt)).toContain(slots[2].startsAt);
    expect((await put(sam.token, 'request', 'req-sam-0003', sam.id, { status: 'pending' })).status).toBe(400); // no reopening
  });

  it('the teacher accepts or declines; a booking takes the slot', async () => {
    const dina = await register('dina', 'Dina'); const sam = await register('sam', 'Sam');
    await put(dina.token, 'config', `config-${dina.id}`, dina.id, { availability: hours });
    const slots = (await call('platform/slots', { token: sam.token })).json.slots as { startsAt: string }[];
    await put(sam.token, 'request', 'req-sam-0001', sam.id, { startsAt: slots[0].startsAt, durationMin: 60, status: 'pending' });
    await put(sam.token, 'request', 'req-sam-0002', sam.id, { startsAt: slots[1].startsAt, durationMin: 60, status: 'pending' });
    const all = await call('platform/records?kind=request', { token: dina.token });
    expect(all.json.records.length).toBe(2);
    // Decline one with a note; it cannot be changed to anything else by the student afterwards.
    const d = await put(dina.token, 'request', 'req-sam-0002', sam.id, { status: 'declined', reply: 'Ese día no puedo, ¿el jueves?' });
    expect(d.json.record).toMatchObject({ status: 'declined', reply: 'Ese día no puedo, ¿el jueves?', startsAt: slots[1].startsAt });
    expect((await put(sam.token, 'request', 'req-sam-0002', sam.id, { status: 'cancelled' })).status).toBe(400);
    // Accept the other: she books the lesson, then marks the request accepted.
    const b = await put(dina.token, 'booking', 'bk-sam-000001', sam.id, { startsAt: slots[0].startsAt, durationMin: 60, tz: 'Europe/Madrid', format: 'online', location: '', topic: 'Lesson', prepNotes: '', status: 'scheduled' });
    expect(b.status).toBe(200);
    const a = await put(dina.token, 'request', 'req-sam-0001', sam.id, { status: 'accepted', bookingId: 'bk-sam-000001' });
    expect(a.json.record).toMatchObject({ status: 'accepted', bookingId: 'bk-sam-000001' });
    const left = (await call('platform/slots', { token: sam.token })).json.slots.map((x: { startsAt: string }) => x.startsAt);
    expect(left).not.toContain(slots[0].startsAt); // booked
    expect(left).toContain(slots[1].startsAt); // declined, so free again
    expect((await put(dina.token, 'request', 'req-sam-0001', sam.id, { status: 'pending' })).status).toBe(400);
  });
});

describe('what a student asks for', () => {
  it('online or face to face as the teacher offers, where to meet, and what to work on reach her', async () => {
    const dina = await register('dina', 'Dina'); const sam = await register('sam', 'Sam');
    await put(dina.token, 'config', `config-${dina.id}`, dina.id, { availability: { ...hours, formats: ['online', 'in-person'], inPersonNote: 'Leeds city centre' } });
    const info = (await call('platform/slots', { token: sam.token })).json;
    expect(info).toMatchObject({ formats: ['online', 'in-person'], inPersonNote: 'Leeds city centre' });
    const at = info.slots[0].startsAt;
    const ask = (id: string, startsAt: string, data: Record<string, unknown>) => put(sam.token, 'request', id, sam.id, { startsAt, durationMin: 60, status: 'pending', ...data });
    expect((await ask('req-f2f-0001', at, { format: 'in-person', location: '' })).status).toBe(400);
    const r = await ask('req-f2f-0002', at, { format: 'in-person', location: 'Café Nero, Briggate', topic: 'Speaking for my trip', note: 'Vale' });
    expect(r.status).toBe(200);
    expect(r.json.record).toMatchObject({ format: 'in-person', location: 'Café Nero, Briggate', topic: 'Speaking for my trip', note: 'Vale' });
    const seen = (await call('platform/records?kind=request', { token: dina.token })).json.records[0];
    expect(seen).toMatchObject({ format: 'in-person', location: 'Café Nero, Briggate', topic: 'Speaking for my trip' });
    // When she only offers online, a face-to-face request is refused.
    await put(dina.token, 'config', `config-${dina.id}`, dina.id, { availability: { ...hours, formats: ['online'] } });
    expect((await ask('req-f2f-0003', info.slots[1].startsAt, { format: 'in-person', location: 'Leeds' })).status).toBe(400);
    expect((await ask('req-f2f-0004', info.slots[1].startsAt, { format: 'online', topic: 'El pasado' })).json.record).toMatchObject({ format: 'online', topic: 'El pasado' });
  });
});

describe('asking to move a lesson', () => {
  const lesson = (startsAt: string, extra: Record<string, unknown> = {}) => ({ startsAt, durationMin: 60, tz: 'Europe/Madrid', format: 'in-person', location: 'Café Nero', topic: 'El pasado', prepNotes: '', status: 'scheduled', ...extra });
  it('a student sees where their lesson could go, asks for one of those times, and the teacher moves it', async () => {
    const dina = await register('dina', 'Dina'); const sam = await register('sam', 'Sam'); const ana = await register('anneka', 'Anneka');
    await put(dina.token, 'config', `config-${dina.id}`, dina.id, { availability: hours });
    // Sam's lesson sits in Dina's hours: Wednesday 9 Dec at 18:00 Madrid.
    expect((await put(dina.token, 'booking', 'bk-sam-000001', sam.id, lesson('2026-12-09T17:00:00.000Z'))).status).toBe(200);
    const normal = (await call('platform/slots', { token: sam.token })).json;
    expect(normal.moves).toBe(true);
    expect(normal.slots.map((x: { startsAt: string }) => x.startsAt)).not.toContain('2026-12-09T17:00:00.000Z');
    // For moving it, its own time is not in the way: 19:00 that day is free, and so is the hour before.
    const m = await call('platform/slots?move=bk-sam-000001', { token: sam.token });
    expect(m.json.moving).toEqual({ id: 'bk-sam-000001', startsAt: '2026-12-09T17:00:00.000Z', durationMin: 60 });
    expect(m.json.slots.map((x: { startsAt: string }) => x.startsAt)).toEqual(expect.arrayContaining(['2026-12-09T16:00:00.000Z', '2026-12-09T18:00:00.000Z', '2026-12-16T16:00:00.000Z']));
    // Nobody else can look at moving it, or ask to.
    expect((await call('platform/slots?move=bk-sam-000001', { token: ana.token })).status).toBe(404);
    const ask = (who: { token: string; id: string }, id: string, startsAt: string, extra: Record<string, unknown> = {}) => put(who.token, 'request', id, who.id, { moveOf: 'bk-sam-000001', startsAt, durationMin: 60, status: 'pending', ...extra });
    expect((await ask(ana, 'req-ana-00001', '2026-12-16T16:00:00.000Z')).status).toBe(404);
    // Not a free time, or a time that is not one of her steps.
    expect((await ask(sam, 'req-sam-0009', '2026-12-10T16:00:00.000Z')).status).toBe(409);
    expect((await ask(sam, 'req-sam-0008', '2026-12-16T16:30:00.000Z')).status).toBe(409);
    // A free time: the server records the old time, and keeps the lesson's length, type, place and topic (whatever the app sent).
    const r = await ask(sam, 'req-sam-0001', '2026-12-16T16:00:00.000Z', { durationMin: 30, format: 'online', location: 'elsewhere', topic: 'other', note: 'Tengo que trabajar el miércoles' });
    expect(r.status).toBe(200);
    expect(r.json.record).toMatchObject({ moveOf: 'bk-sam-000001', fromStartsAt: '2026-12-09T17:00:00.000Z', startsAt: '2026-12-16T16:00:00.000Z', durationMin: 60, format: 'in-person', location: 'Café Nero', topic: 'El pasado', note: 'Tengo que trabajar el miércoles', status: 'pending' });
    // That new time is now taken for everyone else; and the same lesson cannot be asked about twice.
    expect((await call('platform/slots', { token: ana.token })).json.slots.map((x: { startsAt: string }) => x.startsAt)).not.toContain('2026-12-16T16:00:00.000Z');
    expect((await ask(sam, 'req-sam-0002', '2026-12-16T17:00:00.000Z')).status).toBe(409);
    // Accepting is refused until the lesson itself is at the time asked (so an old app cannot book a second lesson).
    expect((await put(dina.token, 'request', 'req-sam-0001', sam.id, { status: 'accepted', bookingId: 'bk-sam-000001' })).status).toBe(409);
    await put(dina.token, 'booking', 'bk-sam-000009', sam.id, lesson('2026-12-16T16:00:00.000Z', { topic: 'Second lesson' }));
    expect((await put(dina.token, 'request', 'req-sam-0001', sam.id, { status: 'accepted', bookingId: 'bk-sam-000009' })).status).toBe(409);
    await put(dina.token, 'booking', 'bk-sam-000009', sam.id, lesson('2026-12-16T16:00:00.000Z', { status: 'cancelled' }));
    // Dina moves the lesson to the time asked and marks the request accepted.
    expect((await put(dina.token, 'booking', 'bk-sam-000001', sam.id, lesson('2026-12-16T16:00:00.000Z'))).status).toBe(200);
    const a = await put(dina.token, 'request', 'req-sam-0001', sam.id, { status: 'accepted', bookingId: 'bk-sam-000001' });
    expect(a.json.record).toMatchObject({ status: 'accepted', moveOf: 'bk-sam-000001' });
    const left = (await call('platform/slots', { token: ana.token })).json.slots.map((x: { startsAt: string }) => x.startsAt);
    expect(left).toContain('2026-12-09T17:00:00.000Z'); // the old time is free again
    expect(left).not.toContain('2026-12-16T16:00:00.000Z');
  });

  it('only lessons still ahead and still booked can be moved; declining leaves the lesson where it was', async () => {
    const dina = await register('dina', 'Dina'); const sam = await register('sam', 'Sam');
    await put(dina.token, 'config', `config-${dina.id}`, dina.id, { availability: hours });
    await put(dina.token, 'booking', 'bk-sam-000001', sam.id, lesson('2026-12-09T17:00:00.000Z'));
    await put(dina.token, 'booking', 'bk-sam-000002', sam.id, lesson('2026-12-07T06:00:00.000Z'));
    await put(dina.token, 'booking', 'bk-sam-000003', sam.id, lesson('2026-12-10T17:00:00.000Z', { status: 'cancelled' }));
    expect((await call('platform/slots?move=bk-sam-000002', { token: sam.token })).status).toBe(400); // already started
    expect((await call('platform/slots?move=bk-sam-000003', { token: sam.token })).status).toBe(400); // cancelled
    expect((await put(sam.token, 'request', 'req-sam-0001', sam.id, { moveOf: 'bk-sam-000003', startsAt: '2026-12-16T16:00:00.000Z', durationMin: 60, status: 'pending' })).status).toBe(400);
    // Students still cannot change a lesson themselves.
    expect((await put(sam.token, 'booking', 'bk-sam-000001', sam.id, lesson('2026-12-16T16:00:00.000Z'))).status).toBe(403);
    const r = await put(sam.token, 'request', 'req-sam-0002', sam.id, { moveOf: 'bk-sam-000001', startsAt: '2026-12-16T16:00:00.000Z', durationMin: 60, status: 'pending' });
    expect(r.status).toBe(200);
    const d = await put(dina.token, 'request', 'req-sam-0002', sam.id, { status: 'declined', reply: 'Ese día no puedo' });
    expect(d.json.record).toMatchObject({ status: 'declined', reply: 'Ese día no puedo', moveOf: 'bk-sam-000001' });
    const bookings = (await call('platform/records?kind=booking', { token: sam.token })).json.records as { id: string; startsAt: string }[];
    expect(bookings.find((b) => b.id === 'bk-sam-000001')?.startsAt).toBe('2026-12-09T17:00:00.000Z');
    // Once answered, they can ask again.
    expect((await put(sam.token, 'request', 'req-sam-0003', sam.id, { moveOf: 'bk-sam-000001', startsAt: '2026-12-16T17:00:00.000Z', durationMin: 60, status: 'pending' })).status).toBe(200);
  });
});

describe('choosing the time and length', () => {
  it('students see her free time, and may ask for any length she offers on her half hours', async () => {
    const dina = await register('dina', 'Dina'); const sam = await register('sam', 'Sam'); const ana = await register('anneka', 'Anneka');
    await put(dina.token, 'config', `config-${dina.id}`, dina.id, { availability: { ...hours, lengths: [30, 45, 60, 90], stepMin: 30 } });
    const s = (await call('platform/slots', { token: sam.token })).json;
    expect(s).toMatchObject({ stepMin: 30, lengths: [30, 45, 60, 90] });
    expect(s.free).toEqual([{ startsAt: '2026-12-09T16:00:00.000Z', endsAt: '2026-12-09T19:00:00.000Z' }, { startsAt: '2026-12-16T16:00:00.000Z', endsAt: '2026-12-16T19:00:00.000Z' }]);
    const ask = (who: { token: string; id: string }, id: string, startsAt: string, durationMin: number) => put(who.token, 'request', id, who.id, { startsAt, durationMin, status: 'pending' });
    // Half an hour at 17:30 Madrid.
    const r = await ask(sam, 'req-sam-0001', '2026-12-09T16:30:00.000Z', 30);
    expect(r.status).toBe(200);
    expect(r.json.record).toMatchObject({ startsAt: '2026-12-09T16:30:00.000Z', durationMin: 30 });
    // Her free time now has a gap 17:30–18:00, and nobody can ask for anything overlapping it.
    expect((await call('platform/slots', { token: ana.token })).json.free.slice(0, 2)).toEqual([{ startsAt: '2026-12-09T16:00:00.000Z', endsAt: '2026-12-09T16:30:00.000Z' }, { startsAt: '2026-12-09T17:00:00.000Z', endsAt: '2026-12-09T19:00:00.000Z' }]);
    expect((await ask(ana, 'req-ana-0001', '2026-12-09T16:00:00.000Z', 45)).status).toBe(409);
    expect((await ask(ana, 'req-ana-0002', '2026-12-09T16:00:00.000Z', 30)).status).toBe(200);
    // 90 minutes from 18:00 fits; not on her half hours, a length she does not offer, or past her hours does not.
    expect((await ask(ana, 'req-ana-0003', '2026-12-09T17:00:00.000Z', 90)).status).toBe(200);
    expect((await ask(sam, 'req-sam-0002', '2026-12-16T16:15:00.000Z', 30)).status).toBe(409);
    expect((await ask(sam, 'req-sam-0003', '2026-12-16T16:00:00.000Z', 120)).status).toBe(409);
    expect((await ask(sam, 'req-sam-0004', '2026-12-16T18:30:00.000Z', 60)).status).toBe(409);
  });
});
