import { beforeEach, describe, expect, it } from 'vitest';
import * as hashwasm from 'hash-wasm';
import { argon2Hasher, createHandler, type AiClient, type FileStore } from '../supabase/functions/_shared/account-core';
import { cleanDraft, cleanItem, cleanOptions, needsAnswer, parseDraft, roughPdfPages } from '../supabase/functions/_shared/worksheet';
import { gapVerdict } from '../src/lib/material';
import { toMaterialItems } from '../src/screens/teach/AiWorksheet';
import { createPgliteDb } from '../server/pglite-db';

// The AI reader on real Postgres (PGlite) with a stand-in for the model: who may use it, what it is sent,
// the switch, the monthly limit, and the tidy-up of what comes back.

const ORIGIN = 'https://scliffe93.github.io';
let handle: (r: Request) => Promise<Response>;
let sent: Record<string, unknown>[];
let reply: { content: { type: string; text?: string }[]; stop_reason?: string } | Error;
let clock: number;
let pg: Awaited<ReturnType<typeof createPgliteDb>>['pg'];
/** What the file store hands back for a file id (default: a tiny PDF), and something to run while a file is being fetched. */
let fileBytes: (url: string) => Uint8Array;
let duringFetch: () => Promise<void>;
const DRAFT = { title: 'Los pronombres', level: 'A1', summary: 'A table of subject pronouns and five gap sentences.', instructions: 'Read the table, then fill each gap.', notes: ['Question 2 could also be “usted”.'], items: [
  { kind: 'gap', prompt: '_____ soy de Londres.', options: [], answer: 'Yo' },
  { kind: 'choice', prompt: '¿___ eres de Madrid?', options: ['Tú', 'Él'], answer: 'tú' },
  { kind: 'question', prompt: 'Escribe dos frases con “nosotros”.', options: [], answer: '' },
] };

async function boot(opts: { ai?: boolean; limit?: number } = {}) {
  const made = await createPgliteDb();
  pg = made.pg;
  fileBytes = () => new Uint8Array([37, 80, 68, 70]);
  duringFetch = async () => undefined;
  sent = [];
  reply = { content: [{ type: 'thinking' }, { type: 'text', text: JSON.stringify(DRAFT) }], stop_reason: 'end_turn' };
  clock = Date.UTC(2026, 11, 10, 10);
  const client: AiClient = { create: async (body) => { sent.push(body); if (reply instanceof Error) throw reply; return reply; } };
  const files: FileStore = { signUpload: async (k) => `https://store.test/up/${k}`, signDownload: async (k) => `https://store.test/read/${k}`, remove: async () => undefined };
  const fetchFile = (async (url: string) => { await duringFetch(); return new Response(fileBytes(String(url))); }) as unknown as typeof fetch;
  handle = createHandler(made.db, argon2Hasher(hashwasm), { allowedOrigins: [ORIGIN], now: () => clock, teacherUsernames: ['Dina'], adminUsernames: ['admin'], files, ...(opts.ai === false ? {} : { ai: { client, monthlyLimit: opts.limit ?? 3, fetch: fetchFile } }) });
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
  it('is the teacher’s, for any student’s homework, and reads the files and the typed task into a draft', async () => {
    const dina = await register('dina');
    const sam = await register('sam');
    expect((await call('platform/ai', { token: sam.token })).status).toBe(403);
    expect((await call('platform/ai/worksheet', { token: sam.token, body: { task: 'x' } })).status).toBe(403);
    expect((await call('platform/ai', { token: dina.token })).json).toEqual({ available: true, on: true, used: 0, limit: 3 });
    expect((await call('platform/ai/worksheet', { token: dina.token, body: {} })).status).toBe(400);
    const r = await call('platform/ai/worksheet', { token: dina.token, body: { files: [pdf, docx], task: 'Completa las frases.' } });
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

  it('is switched off and on by the administrator only, and stops at the monthly limit', async () => {
    const dina = await register('dina');
    const admin = await register('admin');
    const sam = await register('sam');
    // The switch is not the teacher's, nor a student's.
    for (const who of [dina, sam]) {
      const r = await call('platform/ai/switch', { token: who.token, body: { on: false } });
      expect(r.status).toBe(403);
    }
    expect((await call('platform/ai', { token: dina.token })).json).toMatchObject({ on: true });
    expect((await call('platform/ai/switch', { token: admin.token, body: { on: false } })).json).toMatchObject({ on: false });
    // Off for the teacher, and for the administrator too.
    expect((await call('platform/ai', { token: dina.token })).json).toMatchObject({ on: false });
    expect((await call('platform/ai/worksheet', { token: dina.token, body: { task: 'x' } })).status).toBe(403);
    expect((await call('platform/ai/worksheet', { token: admin.token, body: { task: 'x' } })).status).toBe(403);
    expect(sent).toHaveLength(0);
    expect((await call('platform/ai/switch', { token: admin.token, body: { on: true } })).json).toMatchObject({ on: true, used: 0 });
    for (let i = 0; i < 3; i++) expect((await call('platform/ai/worksheet', { token: dina.token, body: { task: 'x' } })).status).toBe(200);
    const over = await call('platform/ai/worksheet', { token: dina.token, body: { task: 'x' } });
    expect(over.status).toBe(429);
    expect(sent).toHaveLength(3);
    // Switching it off and on again does not reset the count; a new month does.
    await call('platform/ai/switch', { token: admin.token, body: { on: false } });
    await call('platform/ai/switch', { token: admin.token, body: { on: true } });
    expect((await call('platform/ai', { token: dina.token })).json).toMatchObject({ used: 3 });
    clock = Date.UTC(2027, 0, 2, 10);
    expect((await call('platform/ai', { token: dina.token })).json).toMatchObject({ used: 0 });
    expect((await call('platform/ai/worksheet', { token: dina.token, body: { task: 'x' } })).status).toBe(200);
  });

  it('fails plainly: a read the provider turned away is not counted, one that ran is', async () => {
    const dina = await register('dina');
    // Turned away before any work (a bad key, no credit, a rejected file): nothing was charged, so nothing is counted.
    for (const [status, words, said] of [[401, /key/, 'nope'], [400, /credit/, 'Your credit balance is too low'], [402, /credit/, 'x'], [400, /could not take/, 'image too large'], [404, /model/, 'x'], [413, /too big/, 'x'], [429, /busy/, 'x']] as const) {
      reply = Object.assign(new Error(said), { status });
      const bad = await call('platform/ai/worksheet', { token: dina.token, body: { task: 'x' } });
      expect(bad.status).toBe(502);
      expect(bad.json.message).toMatch(words);
    }
    expect((await call('platform/ai', { token: dina.token })).json).toMatchObject({ used: 0 });
    // It ran, or may have (a refusal, an answer that cannot be used, a timeout, a server fault): counted.
    reply = { content: [{ type: 'text', text: 'I cannot.' }], stop_reason: 'refusal' };
    expect((await call('platform/ai/worksheet', { token: dina.token, body: { task: 'x' } })).status).toBe(422);
    reply = { content: [{ type: 'text', text: 'not json' }], stop_reason: 'end_turn' };
    expect((await call('platform/ai/worksheet', { token: dina.token, body: { task: 'x' } })).status).toBe(502);
    reply = Object.assign(new Error('Request timed out.'), { name: 'APIConnectionTimeoutError' });
    const slow = await call('platform/ai/worksheet', { token: dina.token, body: { task: 'x' } });
    expect(slow.json.message).toMatch(/took too long/);
    expect((await call('platform/ai', { token: dina.token })).json).toMatchObject({ used: 3 });
    // A file that cannot be read at all is refused before anything is spent, with the reason.
    await boot();
    const d3 = await register('dina');
    const none = await call('platform/ai/worksheet', { token: d3.token, body: { files: [{ ...docx, text: '' }] } });
    expect(none.status).toBe(400);
    expect(none.json.message).toMatch(/Ejercicios\.docx \(no text could be read from it\)/);
    expect((await call('platform/ai', { token: d3.token })).json).toMatchObject({ used: 0 });
    expect(sent).toHaveLength(0);
  });

  it('leaves out what is too long or too big, says why, and reads the rest', async () => {
    await boot({ limit: 10 });
    const dina = await register('dina');
    const big = (n: number) => new Uint8Array(n).fill(65);
    fileBytes = (url) => (url.includes('f-bigphoto') ? big(4 * 1024 * 1024) : url.includes('f-bigpdf') ? big(9 * 1024 * 1024) : url.includes('f-sevenmb') ? big(7 * 1024 * 1024) : new Uint8Array([37, 80, 68, 70]));
    const files = [
      { id: 'f-longunit-0001', name: 'Unidad 3.pdf', mime: 'application/pdf', role: 'learning', pages: 120 },
      { id: 'f-bigphoto-0001', name: 'Foto.jpg', mime: 'image/jpeg', role: 'questions' },
      { id: 'f-bigpdf-00001', name: 'Escaneo.pdf', mime: 'application/pdf', role: 'questions' },
      { id: 'f-oldword-0001', name: 'Viejo.doc', mime: 'application/msword', role: 'questions' },
      { ...pdf, pages: 2 },
      docx,
    ];
    const r = await call('platform/ai/worksheet', { token: dina.token, body: { files } });
    expect(r.status).toBe(200);
    expect(r.json.unread).toEqual([
      'Unidad 3.pdf (it has 120 pages and the AI reads PDFs of up to 15: upload just the pages you need)',
      'Foto.jpg (it is 4.0 MB and the AI reads photos of up to 3.5 MB)',
      'Escaneo.pdf (it is 9.0 MB and the AI reads PDFs of up to 8.0 MB)',
      'Viejo.doc (the AI reads PDFs, photos (JPG, PNG), Word (.docx) and text files)',
    ]);
    // Only the two readable files went to the model, numbered by their place in the list.
    const content = (sent[0] as { messages: { content: { type: string; text?: string }[] }[] }).messages[0].content;
    expect(content.filter((c) => c.type === 'document' || c.type === 'image')).toHaveLength(1);
    expect(content.map((c) => c.text).filter((t) => /^File \d/.test(t ?? ''))).toEqual(['File 5, marked LEARNING:', 'File 6, marked QUESTIONS:']);
    // Together over the total: the third 7 MB file is left out.
    const three = [1, 2, 3].map((n) => ({ id: `f-sevenmb-000${n}`, name: `Parte ${n}.pdf`, mime: 'application/pdf', role: 'questions' }));
    const t = await call('platform/ai/worksheet', { token: dina.token, body: { files: three } });
    expect(t.json.unread).toEqual(['Parte 3.pdf (together the files are over 16.0 MB: read fewer at once)']);
    // More files than one read takes: the rest are named, not silently dropped.
    const many = Array.from({ length: 8 }, (_, i) => ({ id: `f-manyfiles-00${i}`, name: `Hoja ${i + 1}.pdf`, mime: 'application/pdf', role: 'questions' }));
    const m = await call('platform/ai/worksheet', { token: dina.token, body: { files: many } });
    expect(m.json.unread).toEqual(['Hoja 7.pdf (one read takes up to 6 files)', 'Hoja 8.pdf (one read takes up to 6 files)']);
    // A long PDF is caught from its own bytes too, when the app did not count its pages.
    fileBytes = () => new TextEncoder().encode('%PDF-1.4 ' + '<< /Type /Page >> '.repeat(40));
    const long = await call('platform/ai/worksheet', { token: dina.token, body: { files: [{ ...pdf, name: 'Libro.pdf' }], task: 'x' } });
    expect(long.json.unread).toEqual(['Libro.pdf (it has 40 pages and the AI reads PDFs of up to 15: upload just the pages you need)']);
    // The level of the student is not passed on, whatever the app sends.
    await call('platform/ai/worksheet', { token: dina.token, body: { task: 'x', level: 'B1' } });
    expect(JSON.stringify(sent[sent.length - 1])).not.toMatch(/level B1|working at level/);
  });

  it('keeps the switch and the count where no other route can reach them', async () => {
    const dina = await register('dina');
    const admin = await register('admin');
    const sam = await register('sam');
    // Taking the old row id, or writing a settings row by hand, changes nothing.
    await call('platform/records', { token: sam.token, body: { kind: 'activity', id: 'ai-state', studentId: sam.id, data: { type: 'login', label: 'x', at: new Date(clock).toISOString() } } });
    for (let i = 0; i < 3; i++) expect((await call('platform/ai/worksheet', { token: dina.token, body: { task: 'x' } })).status).toBe(200);
    await call('platform/ai/switch', { token: admin.token, body: { on: false } });
    const put = await handle(new Request('https://example.supabase.co/functions/v1/account/platform/records', { method: 'PUT', headers: { 'content-type': 'application/json', origin: ORIGIN, authorization: `Bearer ${dina.token}` }, body: JSON.stringify({ kind: 'config', id: 'ai-state', studentId: dina.id, data: { on: true, used: 0, month: '2026-12' } }) }));
    expect(put.status).toBe(200);
    expect((await call('platform/ai', { token: dina.token })).json).toMatchObject({ on: false, used: 3 });
    expect((await call('platform/ai/worksheet', { token: dina.token, body: { task: 'x' } })).status).toBe(403);
    // Removing the account that flipped the switch, or that made the reads, changes nothing either.
    const second = await register('zoe');
    await pg.query("update public.lwd_users set role = 'admin' where id = $1", [second.id]);
    expect((await call('delete-account', { token: admin.token, body: { password: 'mi casa es tu casa 2026' } })).status).toBe(204);
    const still = (await pg.query<{ is_on: boolean; n: number }>('select (select is_on from public.lwd_ai_state where id = 1) as is_on, (select count(*)::int from public.lwd_ai_reads) as n')).rows[0];
    expect(still).toEqual({ is_on: false, n: 3 });
    // Both tables are closed to everything but the function.
    const rls = (await pg.query<{ relname: string; relrowsecurity: boolean }>("select relname, relrowsecurity from pg_class where relname in ('lwd_ai_state', 'lwd_ai_reads') order by 1")).rows;
    expect(rls).toEqual([{ relname: 'lwd_ai_reads', relrowsecurity: true }, { relname: 'lwd_ai_state', relrowsecurity: true }]);
  });

  it('holds the limit when reads arrive together, and honours a switch-off made while files are being fetched', async () => {
    const dina = await register('dina');
    const admin = await register('admin');
    // Ten at once against a limit of three: three run, seven are refused, and the count is exact.
    const all = await Promise.all(Array.from({ length: 10 }, () => call('platform/ai/worksheet', { token: dina.token, body: { files: [pdf] } })));
    expect(all.filter((r) => r.status === 200)).toHaveLength(3);
    expect(all.filter((r) => r.status === 429)).toHaveLength(7);
    expect(sent).toHaveLength(3);
    expect((await call('platform/ai', { token: dina.token })).json).toMatchObject({ used: 3 });
    // A new month; the administrator switches it off while the teacher's file is on its way.
    clock = Date.UTC(2027, 0, 5, 10);
    duringFetch = async () => { await call('platform/ai/switch', { token: admin.token, body: { on: false } }); };
    const late = await call('platform/ai/worksheet', { token: dina.token, body: { files: [pdf] } });
    expect(late.status).toBe(403);
    expect(sent).toHaveLength(3);
    expect((await call('platform/ai', { token: dina.token })).json).toMatchObject({ on: false, used: 0 });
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
  it('a choice is only ready when its answer is one of its real options', () => {
    expect(cleanOptions(['Tú ', '', 'Él', 'Tú', '  '])).toEqual(['Tú', 'Él']);
    // She corrected an option and the old answer no longer matches: not ready.
    expect(needsAnswer({ kind: 'choice', prompt: '¿?', options: ['Tú', 'Él', ''], answer: 'Tu' })).toBe(true);
    expect(needsAnswer({ kind: 'choice', prompt: '¿?', options: ['Tú', 'Él', ''], answer: 'Tú' })).toBe(false);
    // What is stored for the student has no blank or repeated option, and the answer is among them.
    expect(toMaterialItems([{ kind: 'choice', prompt: ' ¿___ eres? ', options: ['Tú ', '', 'Él', 'Tú'], answer: ' Tú' }, { kind: 'gap', prompt: '___ soy.', options: [], answer: ' Yo ' }, { kind: 'question', prompt: 'Escribe.', options: [], answer: 'x' }])).toEqual([
      { kind: 'choice', prompt: '¿___ eres?', options: ['Tú', 'Él'], answer: 'Tú' },
      { kind: 'gap', sentence: '___ soy.', answer: 'Yo' },
      { kind: 'question', prompt: 'Escribe.' },
    ]);
  });
  it('marks a typed gap: right, right with an accent slip, or wrong', () => {
    expect(gapVerdict('compró', 'Compró.')).toEqual({ ok: true, accents: false, expected: 'compró' });
    expect(gapVerdict('compró', 'compro')).toEqual({ ok: true, accents: true, expected: 'compró' });
    expect(gapVerdict('Tú|Usted', 'usted')).toEqual({ ok: true, accents: false, expected: 'Usted' });
    expect(gapVerdict('Tú|Usted', 'tu')).toEqual({ ok: true, accents: true, expected: 'Tú' });
    expect(gapVerdict('año', 'ano')).toEqual({ ok: false, accents: false, expected: 'año' });
    expect(gapVerdict('soy', 'estoy')).toEqual({ ok: false, accents: false, expected: 'soy' });
  });
  it('counts a PDF’s pages roughly from its own bytes', () => {
    const pdf = new TextEncoder().encode('%PDF-1.4\n1 0 obj << /Type /Pages /Count 3 >>\n2 0 obj << /Type /Page >>\n3 0 obj <</Type/Page/Parent 1 0 R>>\n4 0 obj << /Type /Page\n>>');
    expect(roughPdfPages(pdf)).toBe(3);
    expect(roughPdfPages(new Uint8Array([1, 2, 3]))).toBe(0);
  });
  it('reads the JSON out of an answer and survives a bad one', () => {
    expect(parseDraft('Here you go:\n```json\n{"title":"T","level":"b1","items":[{"kind":"question","prompt":"¿Qué?"}]}\n```')).toMatchObject({ title: 'T', level: 'B1', notes: [], items: [{ kind: 'question' }] });
    expect(parseDraft('no')).toBeNull();
    expect(cleanDraft(null)).toEqual({ title: '', level: '', summary: '', instructions: '', notes: [], items: [] });
  });
});
