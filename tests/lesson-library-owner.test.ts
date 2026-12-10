import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as hashwasm from 'hash-wasm';
import { argon2Hasher, createHandler } from '../supabase/functions/_shared/account-core';
import { createPgliteDb } from '../server/pglite-db';
import type { PlatformBackend } from '../src/lib/platform/backend';
import type { LessonBlock } from '../supabase/functions/_shared/lesson';

// The lesson room's library, named groups and lesson groups are kept in the settings rows (kind `config`) of the
// account that saved them. The server lists every teaching account's rows but lets an account write only its own,
// and refuses to reuse an id another account's row already has ("That record id is already used for something
// else."). Here the app's real cloud backend runs against the real server code with two accounts that can both
// teach (Dina, the teacher, and the administrator): everything stays listed for both, another account's rows are
// read-only, saving one makes an own copy, and a group lesson stays one lesson whoever opens it.

const ORIGIN = 'https://scliffe93.github.io';
const API = 'https://example.supabase.co/functions/v1/account';
let handle: (r: Request) => Promise<Response>;
let createCloudBackend: (session: { token: string; user: { id: string; username: string; firstName: string; role?: 'teacher' | 'admin' }; remember: boolean; expiresAt: string }, me: { id: string; username: string; firstName: string; role: 'teacher' | 'admin' }) => PlatformBackend;
/** Every write the app's client sends: the record id, and the token it was sent with. */
let writes: { id: string; token: string }[] = [];

beforeAll(async () => {
  vi.stubEnv('VITE_LWD_API_URL', API);
  // The app's own client, pointed at the server code in this process.
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const headers = init.headers as Record<string, string>;
    if (init.method === 'PUT' || String(url).endsWith('/platform/records/delete')) writes.push({ id: JSON.parse(String(init.body)).id, token: headers.authorization?.slice(7) ?? '' });
    return handle(new Request(url, { method: init.method, headers: { ...headers, origin: ORIGIN, 'x-forwarded-for': '203.0.113.9' }, body: init.body }));
  });
  ({ createCloudBackend } = await import('../src/lib/platform/cloudBackend'));
});
afterAll(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
beforeEach(async () => {
  writes = [];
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
async function setUp() {
  const admin = await account('admin', 'Admin'); const dina = await account('dina', 'Dina');
  expect(admin.user.role).toBe('admin'); expect(dina.user.role).toBe('teacher');
  const sam = (await call('platform/students', { token: dina.token, body: { username: 'sam', firstName: 'Sam' } })).json.user as { id: string };
  const leo = (await call('platform/students', { token: dina.token, body: { username: 'leo', firstName: 'Leo' } })).json.user as { id: string };
  return { admin, dina, sam, leo };
}

describe('lesson room rows kept by another teaching account', () => {
  it('cannot be written by this account: the server refuses the id', async () => {
    const { admin, dina } = await setUp();
    const plan = await admin.backend.saveLibraryPlan(draft('Admin’s plan'));
    const put = await call('platform/records', { method: 'PUT', token: dina.token, body: { kind: 'config', id: plan.id, studentId: dina.user.id, data: { ...plan, title: 'Changed' } } });
    expect(put.status).toBe(409);
    expect(put.json.message).toBe('That record id is already used for something else.');
  });

  it('are listed for both accounts, with nothing hidden', async () => {
    const { admin, dina, sam, leo } = await setUp();
    const theirs = await admin.backend.saveLibraryPlan(draft('Admin’s plan'));
    const theirClass = await admin.backend.saveStudentGroup({ name: 'Admin’s group', studentIds: [sam.id, leo.id] });
    const mine = await dina.backend.saveLibraryPlan(draft('Dina’s plan'));
    const myClass = await dina.backend.saveStudentGroup({ name: 'Tuesday', studentIds: [sam.id, leo.id] });
    for (const who of [dina, admin]) {
      expect((await who.backend.libraryPlans()).map((p) => p.id).sort()).toEqual([theirs.id, mine.id].sort());
      expect((await who.backend.studentGroups()).map((g) => g.id).sort()).toEqual([theirClass.id, myClass.id].sort());
    }
    // Each row says which account saved it, so the lesson room can tell what is read-only.
    expect((await dina.backend.libraryPlans()).find((p) => p.id === theirs.id)?.teacherId).toBe(admin.user.id);
    expect((await dina.backend.libraryPlans()).find((p) => p.id === mine.id)?.teacherId).toBe(dina.user.id);
  });

  it('are never deleted from another account: no delete is sent', async () => {
    const { admin, dina, sam, leo } = await setUp();
    const theirs = await admin.backend.saveLibraryPlan(draft('Admin’s plan'));
    const theirClass = await admin.backend.saveStudentGroup({ name: 'Admin’s group', studentIds: [sam.id, leo.id] });
    writes = [];
    await expect(dina.backend.deleteLibraryPlan(theirs.id)).rejects.toThrow('This plan was saved on another account, so it can only be deleted there.');
    await expect(dina.backend.deleteStudentGroup(theirClass.id)).rejects.toThrow('This group was saved on another account, so it can only be deleted there.');
    expect(writes).toEqual([]);
    expect((await admin.backend.libraryPlans()).map((p) => p.id)).toEqual([theirs.id]);
    expect((await admin.backend.studentGroups()).map((g) => g.id)).toEqual([theirClass.id]);
    // Her own rows she deletes as before; so does the administrator.
    const mine = await dina.backend.saveLibraryPlan(draft('Dina’s plan'));
    await expect(dina.backend.deleteLibraryPlan(mine.id)).resolves.toBeUndefined();
    await expect(admin.backend.deleteLibraryPlan(theirs.id)).resolves.toBeUndefined();
    expect(await dina.backend.libraryPlans()).toEqual([]);
  });

  it('are saved as an own copy under a new id, and the original stays as it is', async () => {
    const { admin, dina, sam, leo } = await setUp();
    const theirs = await admin.backend.saveLibraryPlan(draft('Admin’s plan'));
    const other = await admin.backend.saveLibraryPlan(draft('Another admin plan'));
    const copy = await dina.backend.saveLibraryPlan({ ...theirs, title: 'Admin’s plan, as Dina teaches it', status: 'ready' });
    expect(copy.id).not.toBe(theirs.id);
    expect(copy.id).toMatch(/^lib-/);
    expect(copy).toMatchObject({ teacherId: dina.user.id, copyOf: theirs.id, title: 'Admin’s plan, as Dina teaches it', status: 'ready' });
    // Saving the copy again updates it in place.
    expect((await dina.backend.saveLibraryPlan({ ...copy, notes: 'More' })).id).toBe(copy.id);
    // Saving the original's id again (a retry after a failed start, a review still open on it, another tab) updates
    // that same copy: no second copy is made.
    const again = await dina.backend.saveLibraryPlan({ ...theirs, title: 'Admin’s plan, second try' });
    expect(again.id).toBe(copy.id);
    expect(again).toMatchObject({ copyOf: theirs.id, title: 'Admin’s plan, second try', createdAt: copy.createdAt });
    // Dina sees her copy in place of the original, and still everything else; the administrator still has hers.
    expect((await dina.backend.libraryPlans()).map((p) => p.id).sort()).toEqual([copy.id, other.id].sort());
    const original = (await admin.backend.libraryPlans()).find((p) => p.id === theirs.id);
    expect(original).toMatchObject({ title: 'Admin’s plan', status: 'review', teacherId: admin.user.id });
    // Deleting her copy brings the original back into her list.
    await dina.backend.deleteLibraryPlan(copy.id);
    expect((await dina.backend.libraryPlans()).map((p) => p.id).sort()).toEqual([theirs.id, other.id].sort());
    // Once her copy is deleted, saving the original makes a fresh copy.
    const fresh = await dina.backend.saveLibraryPlan(theirs);
    expect(fresh.id).not.toBe(copy.id);
    expect(fresh).toMatchObject({ copyOf: theirs.id });
    await dina.backend.deleteLibraryPlan(fresh.id);
    // A named group works the same way.
    const theirClass = await admin.backend.saveStudentGroup({ name: 'Admin’s group', studentIds: [sam.id, leo.id] });
    const myCopy = await dina.backend.saveStudentGroup({ id: theirClass.id, name: 'Admin’s group, renamed', studentIds: [sam.id] });
    expect(myCopy.id).not.toBe(theirClass.id);
    expect(myCopy).toMatchObject({ teacherId: dina.user.id, copyOf: theirClass.id, name: 'Admin’s group, renamed' });
    expect((await dina.backend.studentGroups()).map((g) => g.id)).toEqual([myCopy.id]);
    expect((await admin.backend.studentGroups()).find((g) => g.id === theirClass.id)).toMatchObject({ name: 'Admin’s group', studentIds: [sam.id, leo.id] });
  });

  it('keep a group lesson linked as one lesson, whoever opens it', async () => {
    const { admin, dina, sam, leo } = await setUp();
    const l1 = await admin.backend.saveLesson({ studentId: sam.id, title: 'Group', date: '', notes: '', blocks, live: { on: false, current: null } });
    const l2 = await admin.backend.saveLesson({ studentId: leo.id, title: 'Group', date: '', notes: '', blocks, live: { on: false, current: null } });
    const group = await admin.backend.saveLessonGroup([{ lessonId: l1.id, studentId: sam.id }, { lessonId: l2.id, studentId: leo.id }]);
    // Dina's lesson room finds the group from either copy, and her saves reach both copies (they are the students' rows).
    const found = (await dina.backend.lessonGroups()).find((g) => g.members.some((m) => m.lessonId === l1.id));
    expect(found?.id).toBe(group.id);
    expect(found?.members).toEqual([{ lessonId: l1.id, studentId: sam.id }, { lessonId: l2.id, studentId: leo.id }]);
    for (const m of found!.members) await expect(dina.backend.saveLesson({ id: m.lessonId, studentId: m.studentId, title: 'Group, live', date: '', notes: '', blocks, live: { on: true, current: 'warm' } })).resolves.toMatchObject({ id: m.lessonId });
    expect((await dina.backend.syncLesson(l2.id)).plan.live.on).toBe(true);
    // Deleting the lesson from Dina's account deletes the copies but never sends a delete for the administrator's record.
    writes = [];
    await dina.backend.deleteLesson(l1.id); await dina.backend.deleteLesson(l2.id);
    await expect(dina.backend.deleteLessonGroup(group.id)).resolves.toBeUndefined();
    expect(writes.map((w) => w.id)).toEqual([l1.id, l2.id]);
    expect((await admin.backend.lessonGroups()).map((g) => g.id)).toEqual([group.id]);
    // The administrator can still remove her own record.
    await admin.backend.deleteLessonGroup(group.id);
    expect(await admin.backend.lessonGroups()).toEqual([]);
  });
});
