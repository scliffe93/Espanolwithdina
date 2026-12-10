import { beforeEach, describe, expect, it } from 'vitest';
import * as hashwasm from 'hash-wasm';
import { argon2Hasher, createHandler, type AiClient } from '../supabase/functions/_shared/account-core';
import { tutorRequest, tutorResult } from '../supabase/functions/_shared/tutor';
import { createPgliteDb } from '../server/pglite-db';

// The AI helper on a student's own pages, on real Postgres (PGlite) with a stand-in for the model: it is off until
// the administrator turns it on for a student, each student has a monthly limit of their own, and the teacher's
// reads of her homework are counted apart.

const ORIGIN = 'https://scliffe93.github.io';
let handle: (r: Request) => Promise<Response>;
let sent: Record<string, unknown>[];
let reply: { content: { type: string; text?: string }[]; stop_reason?: string } | Error;
let clock: number;

async function boot(opts: { ai?: boolean; studentModel?: string } = {}) {
  const made = await createPgliteDb();
  sent = [];
  reply = { content: [{ type: 'thinking' }, { type: 'text', text: 'Porque “ser” con “yo” es “soy”.' }], stop_reason: 'end_turn' };
  clock = Date.UTC(2026, 11, 10, 10);
  const client: AiClient = { create: async (body) => { sent.push(body); if (reply instanceof Error) throw reply; return reply; } };
  handle = createHandler(made.db, argon2Hasher(hashwasm), { allowedOrigins: [ORIGIN], now: () => clock, teacherUsernames: ['Dina'], adminUsernames: ['admin'], ...(opts.ai === false ? {} : { ai: { client, monthlyLimit: 5, ...(opts.studentModel ? { studentModel: opts.studentModel } : {}) } }) });
}
beforeEach(() => boot());

async function call(path: string, opts: { body?: unknown; token?: string } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json', origin: ORIGIN, 'x-forwarded-for': '203.0.113.7' };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  const res = await handle(new Request(`https://example.supabase.co/functions/v1/account/${path}`, { method: opts.body ? 'POST' : 'GET', headers, body: opts.body ? JSON.stringify(opts.body) : undefined }));
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}
async function register(username: string) {
  const r = await call('register', { body: { username, password: 'mi casa es tu casa 2026', firstName: username, remember: true } });
  return { token: r.json.token as string, id: r.json.user.id as string };
}
const explain = { kind: 'explain', prompt: 'yo + ser (present)', expected: 'soy', given: 'es', category: 'person-agreement' };

describe('the AI helper on a student’s own pages', () => {
  it('is off for everyone until the administrator turns it on for a student', async () => {
    const dina = await register('dina');
    const admin = await register('admin');
    const sam = await register('sam');
    const lee = await register('lee');
    expect((await call('platform/ai/me', { token: sam.token })).json).toEqual({ available: false, used: 0, limit: 0 });
    expect((await call('platform/ai/tutor', { token: sam.token, body: explain })).status).toBe(403);
    expect(sent).toHaveLength(0);
    // Who has it is the administrator's choice: not the student's, and not the teacher's.
    expect((await call('platform/ai/students', { token: sam.token, body: { studentId: sam.id, on: true } })).status).toBe(403);
    expect((await call('platform/ai/students', { token: dina.token, body: { studentId: sam.id, on: true } })).status).toBe(403);
    expect((await call('platform/ai/students', { token: dina.token })).status).toBe(403);
    expect((await call('platform/ai/students', { token: admin.token, body: { studentId: dina.id, on: true } })).status).toBe(404);
    expect((await call('platform/ai/students', { token: admin.token, body: { studentId: 'nope', on: true } })).status).toBe(400);
    const on = await call('platform/ai/students', { token: admin.token, body: { studentId: sam.id, on: true } });
    expect(on.json.students).toEqual([{ studentId: sam.id, monthlyLimit: 300, used: 0 }]);
    // On for Sam only.
    expect((await call('platform/ai/me', { token: sam.token })).json).toEqual({ available: true, used: 0, limit: 300 });
    expect((await call('platform/ai/me', { token: lee.token })).json).toMatchObject({ available: false });
    const r = await call('platform/ai/tutor', { token: sam.token, body: explain });
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ kind: 'explain', answer: 'Porque “ser” con “yo” es “soy”.', used: 1, limit: 300 });
    expect((await call('platform/ai/tutor', { token: lee.token, body: explain })).status).toBe(403);
    // The teacher has no helper of her own, and cannot use a student's.
    expect((await call('platform/ai/me', { token: dina.token })).json).toMatchObject({ available: false });
    expect((await call('platform/ai/tutor', { token: dina.token, body: explain })).status).toBe(403);
    expect(sent).toHaveLength(1);
    // Off again.
    expect((await call('platform/ai/students', { token: admin.token, body: { studentId: sam.id, on: false } })).json.students).toEqual([]);
    expect((await call('platform/ai/tutor', { token: sam.token, body: explain })).status).toBe(403);
  });

  it('holds each student to their own monthly limit, apart from the teacher’s reads', async () => {
    const dina = await register('dina');
    const admin = await register('admin');
    const sam = await register('sam');
    const lee = await register('lee');
    await call('platform/ai/students', { token: admin.token, body: { studentId: sam.id, on: true, monthlyLimit: 2 } });
    await call('platform/ai/students', { token: admin.token, body: { studentId: lee.id, on: true } });
    // Changing the limit keeps the student on; leaving it out keeps the limit.
    expect((await call('platform/ai/students', { token: admin.token, body: { studentId: lee.id, on: true, monthlyLimit: 9 } })).json.students.find((s: { studentId: string }) => s.studentId === lee.id)).toMatchObject({ monthlyLimit: 9 });
    expect((await call('platform/ai/students', { token: admin.token, body: { studentId: lee.id, on: true } })).json.students.find((s: { studentId: string }) => s.studentId === lee.id)).toMatchObject({ monthlyLimit: 9 });
    // Three at once against Sam's limit of two: two run, one is refused, the count is exact.
    const all = await Promise.all([1, 2, 3].map(() => call('platform/ai/tutor', { token: sam.token, body: explain })));
    expect(all.filter((r) => r.status === 200)).toHaveLength(2);
    expect(all.filter((r) => r.status === 429)).toHaveLength(1);
    expect((await call('platform/ai/me', { token: sam.token })).json).toEqual({ available: true, used: 2, limit: 2 });
    // Lee's count is his own, and the teacher's reads of her homework are not touched by either.
    expect((await call('platform/ai/tutor', { token: lee.token, body: explain })).json).toMatchObject({ used: 1, limit: 9 });
    expect((await call('platform/ai', { token: dina.token })).json).toMatchObject({ used: 0, limit: 5 });
    reply = { content: [{ type: 'text', text: JSON.stringify({ title: 'T', level: '', summary: '', instructions: '', notes: [], items: [] }) }], stop_reason: 'end_turn' };
    expect((await call('platform/ai/worksheet', { token: dina.token, body: { task: 'x' } })).status).toBe(200);
    expect((await call('platform/ai', { token: dina.token })).json).toMatchObject({ used: 1 });
    expect((await call('platform/ai/me', { token: sam.token })).json).toMatchObject({ used: 2 });
    expect((await call('platform/ai/students', { token: admin.token })).json.students).toEqual(expect.arrayContaining([{ studentId: sam.id, monthlyLimit: 2, used: 2 }, { studentId: lee.id, monthlyLimit: 9, used: 1 }]));
    // A new month starts each count again; the administrator's main switch stops the helper too.
    clock = Date.UTC(2027, 0, 3, 10);
    reply = { content: [{ type: 'text', text: 'Otra vez.' }], stop_reason: 'end_turn' };
    expect((await call('platform/ai/tutor', { token: sam.token, body: explain })).json).toMatchObject({ used: 1 });
    await call('platform/ai/switch', { token: admin.token, body: { on: false } });
    expect((await call('platform/ai/me', { token: sam.token })).json).toMatchObject({ available: false });
    expect((await call('platform/ai/tutor', { token: sam.token, body: explain })).status).toBe(403);
  });

  it('sends each kind of help in its own shape, clipped, and tidies what comes back', async () => {
    const admin = await register('admin');
    const sam = await register('sam');
    await call('platform/ai/students', { token: admin.token, body: { studentId: sam.id, on: true } });
    // A question about the page.
    reply = { content: [{ type: 'text', text: 'Se usa “por” para la causa.\n\nPor ejemplo: Gracias por venir.' }], stop_reason: 'end_turn' };
    const ask = await call('platform/ai/tutor', { token: sam.token, body: { kind: 'ask', question: '¿por o para?', page: 'verbs', context: 'x'.repeat(5000), history: [{ q: 'hola', a: 'hola' }] } });
    expect(ask.json).toMatchObject({ kind: 'ask', answer: 'Se usa “por” para la causa.\n\nPor ejemplo: Gracias por venir.' });
    const body = sent[0] as { model: string; max_tokens: number; system: string; messages: { content: { text: string }[] }[]; output_config: { effort: string; format?: unknown } };
    expect(body.model).toBe('claude-opus-5-5');
    expect(body.output_config).toEqual({ effort: 'low' });
    expect(body.messages[0].content[0].text.length).toBeLessThan(1700);
    expect(body.messages[0].content.map((c) => c.text).join('\n')).toContain('Their question: ¿por o para?');
    // Practice comes back as exercises the app can run: anything without an answer is dropped.
    reply = { content: [{ type: 'text', text: JSON.stringify({ items: [{ kind: 'gap', prompt: 'Yo ___ (ser) de Leeds.', options: [], answer: 'soy' }, { kind: 'choice', prompt: 'Ella ___ aquí.', options: ['es', 'está'], answer: 'está' }, { kind: 'gap', prompt: 'Sin hueco', options: [], answer: 'x' }, { kind: 'choice', prompt: 'Mal ___', options: ['a', 'b'], answer: 'c' }] }) }], stop_reason: 'end_turn' };
    const practice = await call('platform/ai/tutor', { token: sam.token, body: { kind: 'practice', mistakes: [{ expected: 'soy', given: 'es', category: 'person-agreement' }], interests: 'golf', level: 'A2' } });
    expect(practice.json.items).toEqual([{ kind: 'gap', prompt: 'Yo ___ (ser) de Leeds.', options: [], answer: 'soy' }, { kind: 'choice', prompt: 'Ella ___ aquí.', options: ['es', 'está'], answer: 'está' }]);
    expect((sent[1] as typeof body).output_config.format).toMatchObject({ type: 'json_schema' });
    // Comments on writing.
    reply = { content: [{ type: 'text', text: JSON.stringify({ praise: 'Buen comienzo.', summary: 'Mira los verbos.', corrections: [{ original: 'yo es', better: 'yo soy', why: 'ser with yo' }, { original: '', better: 'x', why: 'y' }] }) }], stop_reason: 'end_turn' };
    const writing = await call('platform/ai/tutor', { token: sam.token, body: { kind: 'writing', text: 'Yo es de Leeds y vivo aquí.', prompt: 'Preséntate.' } });
    expect(writing.json).toMatchObject({ kind: 'writing', praise: 'Buen comienzo.', corrections: [{ original: 'yo es', better: 'yo soy', why: 'ser with yo' }] });
    // Nothing to work on: refused before anything is counted.
    for (const bad of [{ kind: 'ask', question: '  ' }, { kind: 'explain', prompt: 'x', expected: '', given: 'y' }, { kind: 'practice', mistakes: [] }, { kind: 'writing', text: 'Hola' }, { kind: 'other' }, {}]) expect((await call('platform/ai/tutor', { token: sam.token, body: bad })).status).toBe(400);
    expect((await call('platform/ai/me', { token: sam.token })).json).toMatchObject({ used: 3 });
    expect(sent).toHaveLength(3);
  });

  it('does not count a call the provider turned away, uses the student model when one is set, and is off with no key', async () => {
    await boot({ studentModel: 'claude-haiku-5-5' });
    const admin = await register('admin');
    const sam = await register('sam');
    await call('platform/ai/students', { token: admin.token, body: { studentId: sam.id, on: true } });
    reply = Object.assign(new Error('Your credit balance is too low'), { status: 400 });
    const broke = await call('platform/ai/tutor', { token: sam.token, body: explain });
    expect(broke.status).toBe(502);
    expect(broke.json.message).toMatch(/credit/);
    expect((await call('platform/ai/me', { token: sam.token })).json).toMatchObject({ used: 0 });
    reply = { content: [{ type: 'text', text: 'x' }], stop_reason: 'refusal' };
    expect((await call('platform/ai/tutor', { token: sam.token, body: explain })).status).toBe(422);
    expect((await call('platform/ai/me', { token: sam.token })).json).toMatchObject({ used: 1 });
    expect((sent[0] as { model: string }).model).toBe('claude-haiku-5-5');
    await boot({ ai: false });
    const a2 = await register('admin');
    const s2 = await register('sam');
    await call('platform/ai/students', { token: a2.token, body: { studentId: s2.id, on: true } });
    expect((await call('platform/ai/me', { token: s2.token })).json).toMatchObject({ available: false });
    expect((await call('platform/ai/tutor', { token: s2.token, body: explain })).status).toBe(503);
  });
});

describe('the helper’s requests and answers', () => {
  it('builds nothing from nothing, and clips what it is given', () => {
    expect(tutorRequest(null)).toBeNull();
    expect(tutorRequest({ kind: 'writing', text: 'dos palabras' })).toBeNull();
    const ask = tutorRequest({ kind: 'ask', question: 'q'.repeat(2000), history: Array.from({ length: 9 }, (_, i) => ({ q: `q${i}`, a: `a${i}` })) })!;
    expect(ask.request.content[ask.request.content.length - 1].text.length).toBeLessThan(640);
    expect(ask.request.content.filter((c) => c.text.startsWith('Earlier they asked'))).toHaveLength(4);
    const practice = tutorRequest({ kind: 'practice', mistakes: Array.from({ length: 30 }, (_, i) => ({ expected: `forma${i}`, given: 'x' })), level: 'zz' })!;
    expect(practice.request.content[0].text.split('\n').filter((l) => l.startsWith('- '))).toHaveLength(12);
    expect(practice.request.content.some((c) => c.text.startsWith('Their level'))).toBe(false);
  });
  it('returns nothing usable as null', () => {
    expect(tutorResult('ask', '   ')).toBeNull();
    expect(tutorResult('practice', 'no json')).toBeNull();
    expect(tutorResult('practice', '{"items":[{"kind":"question","prompt":"¿Qué?"}]}')).toBeNull();
    expect(tutorResult('writing', '{"praise":"","summary":"","corrections":[]}')).toBeNull();
    expect(tutorResult('writing', 'Here: {"praise":"Bien","summary":"","corrections":[]}')).toEqual({ kind: 'writing', praise: 'Bien', summary: '', corrections: [] });
  });
});
