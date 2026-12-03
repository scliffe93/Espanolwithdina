import { beforeEach, describe, expect, it } from 'vitest';
import * as hashwasm from 'hash-wasm';
import { argon2Hasher, createHandler } from '../supabase/functions/_shared/account-core';
import { createPgliteDb } from '../server/pglite-db';

// A lesson booked under the wrong student can be moved to the right one, on real Postgres (PGlite).

const ORIGIN = 'https://scliffe93.github.io';
let handle: (r: Request) => Promise<Response>;
beforeEach(async () => {
  const made = await createPgliteDb();
  handle = createHandler(made.db, argon2Hasher(hashwasm), { allowedOrigins: [ORIGIN], now: () => Date.UTC(2026, 11, 7, 9), teacherUsernames: ['Dina'] });
});
async function call(path: string, opts: { method?: string; body?: unknown; token?: string } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json', origin: ORIGIN, 'x-forwarded-for': '203.0.113.9' };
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
const lesson = (studentId: string, extra: Record<string, unknown> = {}) => ({ studentId, startsAt: '2026-12-10T17:00:00.000Z', durationMin: 60, tz: 'Europe/Madrid', format: 'online', location: '', topic: 'El pasado', prepNotes: '', status: 'scheduled', ...extra });
const put = (token: string, id: string, studentId: string, data: Record<string, unknown>) => call('platform/records', { method: 'PUT', token, body: { kind: 'booking', id, studentId, data } });

describe('moving a lesson to another student', () => {
  it('the teacher changes whose lesson it is; it keeps its id and each student sees only their own', async () => {
    const dina = await register('dina', 'Dina'); const sam = await register('sam', 'Sam'); const ana = await register('anneka', 'Anneka');
    expect((await put(dina.token, 'bk-move-0001', sam.id, lesson(sam.id))).status).toBe(200);
    expect((await call('platform/records?kind=booking', { token: sam.token })).json.records.length).toBe(1);
    const moved = await put(dina.token, 'bk-move-0001', ana.id, lesson(ana.id));
    expect(moved.status).toBe(200);
    expect(moved.json.record).toMatchObject({ id: 'bk-move-0001', studentId: ana.id, topic: 'El pasado' });
    expect((await call('platform/records?kind=booking', { token: sam.token })).json.records).toEqual([]);
    expect((await call('platform/records?kind=booking', { token: ana.token })).json.records.map((b: { id: string }) => b.id)).toEqual(['bk-move-0001']);
    const all = (await call('platform/records?kind=booking', { token: dina.token })).json.records;
    expect(all.length).toBe(1); // moved, not copied
    expect((await call(`platform/records?kind=booking&studentId=${ana.id}`, { token: dina.token })).json.records.length).toBe(1);
  });
  it('a student cannot move a lesson, and a lesson cannot become a different kind of record', async () => {
    const dina = await register('dina', 'Dina'); const sam = await register('sam', 'Sam'); const ana = await register('anneka', 'Anneka');
    await put(dina.token, 'bk-move-0002', sam.id, lesson(sam.id));
    expect((await put(sam.token, 'bk-move-0002', ana.id, lesson(ana.id))).status).toBe(403);
    expect((await call('platform/records', { method: 'PUT', token: dina.token, body: { kind: 'homework', id: 'bk-move-0002', studentId: ana.id, data: { activity: { kind: 'verbs' } } } })).status).toBe(409);
    expect((await call('platform/records?kind=booking', { token: sam.token })).json.records.length).toBe(1);
  });
});
