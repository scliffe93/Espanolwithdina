import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as hashwasm from 'hash-wasm';
import { argon2Hasher, createHandler } from '../supabase/functions/_shared/account-core';
import { createPgliteDb } from '../server/pglite-db';
import type { PlatformBackend } from '../src/lib/platform/backend';
import type { LessonBlock } from '../supabase/functions/_shared/lesson';

// The lesson room's library, named groups and lesson groups are kept in each teacher account's own settings rows
// (kind `config`). The server lets an account write only its own rows, and refuses to reuse an id that another
// account's row already has ("That record id is already used for something else."). So the lesson room must only
// offer an account its own rows: here the real cloud backend runs against the real server code, with two
// accounts that can both teach (Dina, the teacher, and the administrator).

const ORIGIN = 'https://scliffe93.github.io';
const API = 'https://example.supabase.co/functions/v1/account';
let handle: (r: Request) => Promise<Response>;
let createCloudBackend: (session: { token: string; user: { id: string; username: string; firstName: string; role?: 'teacher' | 'admin' }; remember: boolean; expiresAt: string }, me: { id: string; username: string; firstName: string; role: 'teacher' | 'admin' }) => PlatformBackend;

beforeAll(async () => {
  vi.stubEnv('VITE_LWD_API_URL', API);
  // The app's own client, pointed at the server code in this process.
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => handle(new Request(url, { method: init.method, headers: { ...(init.headers as Record<string, string>), origin: ORIGIN, 'x-forwarded-for': '203.0.113.9' }, body: init.body })));
  ({ createCloudBackend } = await import('../src/lib/platform/cloudBackend'));
});
afterAll(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
beforeEach(async () => {
  const made = await createPgliteDb();
  handle = createHandler(made.db, argon2Hasher(hashwasm), { allowedOrigins: [ORIGIN], teacherUsernames: ['dina'], adminUsernames: ['admin'] });
});

async function call(path: string, opts: { method?: string; body?: unknown; token?: string } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json', origin: ORIGIN, 'x-forwarded-for': '203.0.113.7' };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  const res = await handle(new Request(`${API}/${path}`, { method: opts.method ?? (opts.body ? 'POST' : 'GET'), headers, body: opts.body ? JSON.stringify(opts.body) : undefined }));
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}
async function account(username: string, firstName: string) {
  const r = await call('register', { body: { username, password: 'mi casa es tu casa 2026', firstName, remember: true } });
  expect(r.status).toBe(201);
  const user = r.json.user as { id: string; username: string; firstName: string; role: 'teacher' | 'admin' };
  return { token: r.json.token as string, user, backend: createCloudBackend({ token: r.json.token, user, remember: true, expiresAt: r.json.expiresAt }, user) };
}
const blocks: LessonBlock[] = [{ id: 'warm', type: 'question', title: 'Warm-up', body: '¿Qué hiciste ayer?' }];
const draft = (title: string) => ({ title, topic: '', level: 'A2' as const, status: 'review' as const, blocks, notes: '', wording: 'both' as const });

describe('lesson room rows kept by another teaching account', () => {
  it('cannot be written by this account: the server refuses the id', async () => {
    const admin = await account('admin', 'Admin'); const dina = await account('dina', 'Dina');
    expect(admin.user.role).toBe('admin'); expect(dina.user.role).toBe('teacher');
    const plan = await admin.backend.saveLibraryPlan(draft('Admin’s plan'));
    const put = await call('platform/records', { method: 'PUT', token: dina.token, body: { kind: 'config', id: plan.id, studentId: dina.user.id, data: { ...plan, title: 'Changed' } } });
    expect(put.status).toBe(409);
    expect(put.json.message).toBe('That record id is already used for something else.');
  });

  it('are not offered in the lesson room, so saving and deleting there never hits that refusal', async () => {
    const admin = await account('admin', 'Admin'); const dina = await account('dina', 'Dina');
    const sam = (await call('platform/students', { token: dina.token, body: { username: 'sam', firstName: 'Sam' } })).json.user as { id: string };
    const leo = (await call('platform/students', { token: dina.token, body: { username: 'leo', firstName: 'Leo' } })).json.user as { id: string };
    // The administrator tries the lesson room: a plan, a named group and a group lesson of her own.
    const theirs = await admin.backend.saveLibraryPlan(draft('Admin’s plan'));
    const theirClass = await admin.backend.saveStudentGroup({ name: 'Admin’s group', studentIds: [sam.id, leo.id] });
    const l1 = await admin.backend.saveLesson({ studentId: sam.id, title: 'Group', date: '', notes: '', blocks, live: { on: false, current: null } });
    const l2 = await admin.backend.saveLesson({ studentId: leo.id, title: 'Group', date: '', notes: '', blocks, live: { on: false, current: null } });
    const theirGroup = await admin.backend.saveLessonGroup([{ lessonId: l1.id, studentId: sam.id }, { lessonId: l2.id, studentId: leo.id }]);

    // Dina's lesson room shows only her own plans and groups.
    const mine = await dina.backend.saveLibraryPlan(draft('Dina’s plan'));
    const myClass = await dina.backend.saveStudentGroup({ name: 'Tuesday', studentIds: [sam.id, leo.id] });
    expect((await dina.backend.libraryPlans()).map((p) => p.id)).toEqual([mine.id]);
    expect((await dina.backend.studentGroups()).map((g) => g.id)).toEqual([myClass.id]);
    expect((await dina.backend.lessonGroups()).map((g) => g.id)).toEqual([]);
    // Everything she can see, she can change and delete.
    await expect(dina.backend.saveLibraryPlan({ ...mine, title: 'Dina’s plan, edited' })).resolves.toMatchObject({ id: mine.id, title: 'Dina’s plan, edited' });
    for (const p of await dina.backend.libraryPlans()) await expect(dina.backend.deleteLibraryPlan(p.id)).resolves.toBeUndefined();
    for (const g of await dina.backend.studentGroups()) await expect(dina.backend.deleteStudentGroup(g.id)).resolves.toBeUndefined();
    for (const g of await dina.backend.lessonGroups()) await expect(dina.backend.deleteLessonGroup(g.id)).resolves.toBeUndefined();
    expect(await dina.backend.libraryPlans()).toEqual([]);
    expect(await dina.backend.studentGroups()).toEqual([]);
    // A lesson is the student's row, not the account's: Dina can still open and save the administrator's lessons.
    await expect(dina.backend.saveLesson({ id: l1.id, studentId: sam.id, title: 'Group, edited', date: '', notes: '', blocks, live: { on: true, current: 'warm' } })).resolves.toMatchObject({ id: l1.id });

    // The administrator's own rows are untouched and still hers to change.
    expect((await admin.backend.libraryPlans()).map((p) => p.id)).toEqual([theirs.id]);
    expect((await admin.backend.studentGroups()).map((g) => g.id)).toEqual([theirClass.id]);
    expect((await admin.backend.lessonGroups()).map((g) => g.id)).toEqual([theirGroup.id]);
    await expect(admin.backend.deleteLibraryPlan(theirs.id)).resolves.toBeUndefined();
    expect(await admin.backend.libraryPlans()).toEqual([]);
  });
});
