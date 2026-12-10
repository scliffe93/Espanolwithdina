import { beforeEach, describe, expect, it } from 'vitest';
import * as hashwasm from 'hash-wasm';
import { argon2Hasher, createHandler, type AiClient, type FileStore } from '../supabase/functions/_shared/account-core';
import { cleanDraft, cleanItem, needsAnswer, parseDraft } from '../supabase/functions/_shared/worksheet';
import { createPgliteDb } from '../server/pglite-db';

// The AI reader on real Postgres (PGlite) with a stand-in for the model: who may use it, what it is sent,
// the switch, the monthly limit, and the tidy-up of what comes back.

const ORIGIN = 'https://scliffe93.github.io';
let handle: (r: Request) => Promise<Response>;
let sent: Record<string, unknown>[];
let reply: { content: { type: string; text?: string }[]; stop_reason?: string } | Error;
let clock: number;
const DRAFT = { title: 'Los pronombres', level: 'A1', summary: 'A table of subject pronouns and five gap sentences.', instructions: 'Read the table, then fill each gap.', notes: ['Question 2 could also be “usted”.'], items: [
  { kind: 'gap', prompt: '_____ soy de Londres.', options: [], answer: 'Yo' },
  { kind: 'choice', prompt: '¿___ eres de Madrid?', options: ['Tú', 'Él'], answer: 'tú' },
  { kind: 'question', prompt: 'Escribe dos frases con “nosotros”.', options: [], answer: '' },
] };

async function boot(opts: { ai?: boolean; limit?: number } = {}) {
  const made = await createPgliteDb();
  sent = [];
  reply = { content: [{ type: 'thinking' }, { type: 'text', text: JSON.stringify(DRAFT) }], stop_reason: 'end_turn' };
  clock = Date.UTC(2026, 11, 10, 10);
  const client: AiClient = { create: async (body) => { sent.push(body); if (reply instanceof Error) throw reply; return reply; } };
  const files: FileStore = { signUpload: async (k) => `https://store.test/up/${k}`, signDownload: async (k) => `https://store.test/read/${k}`, remove: async () => undefined };
  const fetchFile = (async () => new Response(new Uint8Array([37, 80, 68, 70]))) as unknown as typeof fetch;
  handle = createHandler(made.db, argon2Hasher(hashwasm), { allowedOrigins: [ORIGIN], now: () => clock, teacherUsernames: ['Dina'], files, ...(opts.ai === false ? {} : { ai: { client, monthlyLimit: opts.limit ?? 3, fetch: fetchFile } }) });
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
const pdf = { id: 'f-11111111-aaaa', name: 'Pronombres.pdf', mime: 'application/pdf', role: 'learning' };
const docx = { id: 'f-22222222-bbbb', name: 'Ejercicios.docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', role: 'questions', text: '1. ___ soy de Londres.' };

describe('the AI reader for the teacher’s own homework', () => {
  it('is the teacher’s only, and reads the files and the typed task into a draft', async () => {
    const dina = await register('dina');
    const sam = await register('sam');
    expect((await call('platform/ai', { token: sam.token })).status).toBe(403);
    expect((await call('platform/ai/worksheet', { token: sam.token, body: { task: 'x' } })).status).toBe(403);
    expect((await call('platform/ai', { token: dina.token })).json).toEqual({ available: true, on: true, used: 0, limit: 3, students: null });
    expect((await call('platform/ai/worksheet', { token: dina.token, body: {} })).status).toBe(400);
    const r = await call('platform/ai/worksheet', { token: dina.token, body: { files: [pdf, docx], task: 'Completa las frases.', level: 'A1' } });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ used: 1, limit: 3, on: true });
    // The draft is tidied: one blank style, and a choice answer matched to its option.
    expect(r.json.draft.items).toEqual([
      { kind: 'gap', prompt: '___ soy de Londres.', options: [], answer: 'Yo' },
      { kind: 'choice', prompt: '¿___ eres de Madrid?', options: ['Tú', 'Él'], answer: 'Tú' },
      { kind: 'question', prompt: 'Escribe dos frases con “nosotros”.', options: [], answer: '' },
    ]);
    expect(r.json.draft).toMatchObject({ title: 'Los pronombres', level: 'A1', notes: ['Question 2 could also be “usted”.'] });
    // What the model was sent: the PDF itself, the Word file's text, each with the teacher's label, then the task.
    const body = sent[0] as { model: string; system: string; messages: { content: Record<string, unknown>[] }[]; output_config: { format: { type: string } } };
    expect(body.model).toBe('claude-opus-5-5');
    expect(body.output_config.format.type).toBe('json_schema');
    const content = body.messages[0].content;
    // Files go by number: a file's name often carries the student's name and is never sent.
    expect(content[0]).toEqual({ type: 'text', text: 'File 1, marked LEARNING:' });
    expect(JSON.stringify(body)).not.toContain('Pronombres.pdf');
    expect(content[1]).toMatchObject({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: 'JVBERg==' } });
    expect(content[2]).toEqual({ type: 'text', text: 'File 2, marked QUESTIONS:' });
    expect(content[3]).toEqual({ type: 'text', text: '1. ___ soy de Londres.' });
    expect(content.some((c) => c.text === 'The task the teacher typed: Completa las frases.')).toBe(true);
  });

  it('can be switched off and on, and stops at the monthly limit', async () => {
    const dina = await register('dina');
    expect((await call('platform/ai/switch', { token: dina.token, body: { on: false } })).json).toMatchObject({ on: false });
    expect((await call('platform/ai/worksheet', { token: dina.token, body: { task: 'x' } })).status).toBe(403);
    expect(sent).toHaveLength(0);
    expect((await call('platform/ai/switch', { token: dina.token, body: { on: true } })).json).toMatchObject({ on: true, used: 0 });
    for (let i = 0; i < 3; i++) expect((await call('platform/ai/worksheet', { token: dina.token, body: { task: 'x' } })).status).toBe(200);
    const over = await call('platform/ai/worksheet', { token: dina.token, body: { task: 'x' } });
    expect(over.status).toBe(429);
    expect(sent).toHaveLength(3);
    // Switching it off and on again does not reset the count; a new month does.
    await call('platform/ai/switch', { token: dina.token, body: { on: true } });
    expect((await call('platform/ai', { token: dina.token })).json).toMatchObject({ used: 3 });
    clock = Date.UTC(2027, 0, 2, 10);
    expect((await call('platform/ai', { token: dina.token })).json).toMatchObject({ used: 0 });
    expect((await call('platform/ai/worksheet', { token: dina.token, body: { task: 'x' } })).status).toBe(200);
  });

  it('can be kept to chosen students, and the server refuses a read for anyone else', async () => {
    const dina = await register('dina');
    const sam = await register('sam');
    const lee = await register('lee');
    // Every student to begin with.
    expect((await call('platform/ai', { token: dina.token })).json.students).toBeNull();
    // Only the teacher sets who it is for, and only real students can be named.
    expect((await call('platform/ai/students', { token: sam.token, body: { students: [sam.id] } })).status).toBe(403);
    expect((await call('platform/ai/students', { token: dina.token, body: { students: ['not-an-id'] } })).status).toBe(400);
    expect((await call('platform/ai/students', { token: dina.token, body: { students: [dina.id] } })).status).toBe(400);
    expect((await call('platform/ai/students', { token: dina.token, body: { students: 'sam' } })).status).toBe(400);
    expect((await call('platform/ai', { token: dina.token })).json.students).toBeNull();
    const set = await call('platform/ai/students', { token: dina.token, body: { students: [sam.id, sam.id] } });
    expect(set.json).toMatchObject({ on: true, students: [sam.id] });
    // A read for Sam goes through; for Lee, for both, or for nobody named, it is refused before anything is spent.
    expect((await call('platform/ai/worksheet', { token: dina.token, body: { task: 'x', studentIds: [sam.id] } })).status).toBe(200);
    for (const studentIds of [[lee.id], [sam.id, lee.id], [], undefined, 'everyone']) {
      const r = await call('platform/ai/worksheet', { token: dina.token, body: { task: 'x', studentIds } });
      expect(r.status).toBe(403);
      expect(r.json.error).toBe('ai_student');
    }
    expect(sent).toHaveLength(1);
    expect((await call('platform/ai', { token: dina.token })).json).toMatchObject({ used: 1, students: [sam.id] });
    // The list survives the switch, a read and a new month.
    await call('platform/ai/switch', { token: dina.token, body: { on: false } });
    expect((await call('platform/ai/switch', { token: dina.token, body: { on: true } })).json.students).toEqual([sam.id]);
    clock = Date.UTC(2027, 0, 2, 10);
    expect((await call('platform/ai', { token: dina.token })).json).toMatchObject({ used: 0, students: [sam.id] });
    // Adding Lee, then back to every student.
    expect((await call('platform/ai/students', { token: dina.token, body: { students: [sam.id, lee.id] } })).json.students).toEqual([sam.id, lee.id]);
    expect((await call('platform/ai/worksheet', { token: dina.token, body: { task: 'x', studentIds: [sam.id, lee.id] } })).status).toBe(200);
    expect((await call('platform/ai/students', { token: dina.token, body: { students: null } })).json.students).toBeNull();
    expect((await call('platform/ai/worksheet', { token: dina.token, body: { task: 'x' } })).status).toBe(200);
  });

  it('a limit never widens by itself: when the one student named has left, it is on for nobody', async () => {
    const dina = await register('dina');
    const sam = await register('sam');
    const lee = await register('lee');
    await call('platform/ai/students', { token: dina.token, body: { students: [sam.id] } });
    expect((await call('delete-account', { token: sam.token, body: { password: 'mi casa es tu casa 2026' } })).status).toBe(204);
    expect((await call('platform/ai', { token: dina.token })).json.students).toEqual([sam.id]);
    expect((await call('platform/ai/worksheet', { token: dina.token, body: { task: 'x', studentIds: [lee.id] } })).status).toBe(403);
    // An empty list is nobody, not everybody.
    expect((await call('platform/ai/students', { token: dina.token, body: { students: [] } })).json.students).toEqual([]);
    expect((await call('platform/ai/worksheet', { token: dina.token, body: { task: 'x', studentIds: [lee.id] } })).status).toBe(403);
    expect(sent).toHaveLength(0);
  });

  it('fails plainly, and still counts the attempt', async () => {
    const dina = await register('dina');
    reply = Object.assign(new Error('nope'), { status: 401 });
    const bad = await call('platform/ai/worksheet', { token: dina.token, body: { task: 'x' } });
    expect(bad.status).toBe(502);
    expect(bad.json.message).toMatch(/key/);
    reply = { content: [{ type: 'text', text: 'I cannot.' }], stop_reason: 'refusal' };
    expect((await call('platform/ai/worksheet', { token: dina.token, body: { task: 'x' } })).status).toBe(422);
    reply = { content: [{ type: 'text', text: 'not json' }], stop_reason: 'end_turn' };
    expect((await call('platform/ai/worksheet', { token: dina.token, body: { task: 'x' } })).status).toBe(502);
    expect((await call('platform/ai', { token: dina.token })).json).toMatchObject({ used: 3 });
    // A file that cannot be read at all is refused before anything is spent.
    // A file with nothing to read is named back to the teacher, and the rest is still read.
    reply = { content: [{ type: 'text', text: JSON.stringify(DRAFT) }], stop_reason: 'end_turn' };
    await boot();
    const d2 = await register('dina');
    const part = await call('platform/ai/worksheet', { token: d2.token, body: { files: [{ ...docx, name: 'Viejo.doc', mime: 'application/msword', text: '' }, docx] } });
    expect(part.json.unread).toEqual(['Viejo.doc']);
    await boot();
    const d3 = await register('dina');
    expect((await call('platform/ai/worksheet', { token: d3.token, body: { files: [{ ...docx, text: '' }] } })).status).toBe(400);
    expect((await call('platform/ai', { token: d3.token })).json).toMatchObject({ used: 0 });
  });

  it('says it is not set up when there is no key', async () => {
    await boot({ ai: false });
    const dina = await register('dina');
    expect((await call('platform/ai', { token: dina.token })).json).toMatchObject({ available: false });
    expect((await call('platform/ai/worksheet', { token: dina.token, body: { task: 'x' } })).status).toBe(503);
  });
});

describe('tidying what the AI returns', () => {
  it('keeps only exercises the app can show', () => {
    expect(cleanItem({ kind: 'gap', prompt: 'Yo soy', answer: 'x' })).toEqual({ kind: 'question', prompt: 'Yo soy', options: [], answer: '' });
    expect(cleanItem({ kind: 'choice', prompt: '¿?', options: ['a'], answer: 'a' })?.kind).toBe('question');
    expect(cleanItem({ kind: 'choice', prompt: '¿?', options: ['a', 'b'], answer: 'c' })).toMatchObject({ kind: 'choice', answer: '' });
    expect(cleanItem({ kind: 'gap', prompt: '' })).toBeNull();
    expect(needsAnswer({ kind: 'choice', prompt: '¿?', options: ['a', 'b'], answer: '' })).toBe(true);
    expect(needsAnswer({ kind: 'question', prompt: '¿?', options: [], answer: '' })).toBe(false);
  });
  it('reads the JSON out of an answer and survives a bad one', () => {
    expect(parseDraft('Here you go:\n```json\n{"title":"T","level":"b1","items":[{"kind":"question","prompt":"¿Qué?"}]}\n```')).toMatchObject({ title: 'T', level: 'B1', notes: [], items: [{ kind: 'question' }] });
    expect(parseDraft('no')).toBeNull();
    expect(cleanDraft(null)).toEqual({ title: '', level: '', summary: '', instructions: '', notes: [], items: [] });
  });
});
