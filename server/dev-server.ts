// Local development server for the account API (same code as the Supabase Edge Function).
// Usage: npx tsx server/dev-server.ts [port] [dataDir]
import { createServer } from 'node:http';
import * as hashwasm from 'hash-wasm';
import { argon2Hasher, createHandler, type AiClient, type FileStore } from '../supabase/functions/_shared/account-core.ts';
import { createPgliteDb } from './pglite-db.ts';

const port = Number(process.argv[2] ?? 8787);
const dataDir = process.argv[3] ?? '.data/pglite';
const { db } = await createPgliteDb(dataDir === 'memory' ? undefined : dataDir);
// Stand-ins for local work, so uploads and the AI reader can be tried without Supabase Storage or an AI key:
// files are kept in memory behind /dev-files/<key>, and with LWD_FAKE_AI=1 the "model" is a few lines of code that
// turn each line it is sent into an exercise. Neither is used in production.
const stored = new Map<string, { bytes: Uint8Array; type: string }>();
const files: FileStore = { signUpload: async (k) => `http://localhost:${port}/dev-files/${k}`, signDownload: async (k) => `http://localhost:${port}/dev-files/${k}`, remove: async (keys) => { for (const k of keys) stored.delete(k); } };
const fakeAi: AiClient = {
  create: async (body) => {
    // The helper on a student's pages: a labelled stand-in answer in the shape each kind of help expects.
    const system = String(body.system ?? '');
    const said = ((body.messages as { content: { text?: string }[] }[])[0]?.content ?? []).map((c) => c.text ?? '').join('\n');
    if (/practice exercises/.test(system)) return { content: [{ type: 'text', text: JSON.stringify({ items: [{ kind: 'gap', prompt: 'Ayer yo ___ (ir) al mercado.', options: [], answer: 'fui' }, { kind: 'choice', prompt: 'Ella ___ profesora.', options: ['es', 'está'], answer: 'es' }] }) }], stop_reason: 'end_turn' };
    if (/first comments/.test(system)) return { content: [{ type: 'text', text: JSON.stringify({ praise: 'Stand-in praise. No AI was called.', summary: 'Stand-in summary: watch the verb endings.', corrections: [{ original: 'yo es', better: 'yo soy', why: 'Stand-in: ser with yo is soy.' }] }) }], stop_reason: 'end_turn' };
    if (/got an exercise wrong/.test(system)) return { content: [{ type: 'text', text: `Stand-in explanation. No AI was called. ${said.split('\n').slice(1, 3).join(' ')}` }], stop_reason: 'end_turn' };
    if (/Answer the learner's question/.test(system)) return { content: [{ type: 'text', text: `Stand-in answer. No AI was called. ${said.split('\n').pop()}` }], stop_reason: 'end_turn' };
    const blocks = ((body.messages as { content: { type: string; text?: string }[] }[])[0]?.content ?? []);
    const lines = blocks.filter((c) => c.type === 'text' && !/^File \d+, marked|^Return the draft|^The student is working/.test(c.text ?? '')).flatMap((c) => (c.text ?? '').replace(/^The task the teacher typed: /, '').split('\n')).map((l) => l.replace(/^\s*\d{1,2}[.)]\s*/, '').trim()).filter(Boolean);
    const items = lines.map((l) => (/_{2,}/.test(l) ? { kind: 'gap', prompt: l, options: [], answer: 'respuesta' } : { kind: 'question', prompt: l, options: [], answer: '' }));
    return { content: [{ type: 'text', text: JSON.stringify({ title: 'Borrador de prueba', level: 'A1', summary: `A stand-in draft made from ${lines.length} line(s). No AI was called.`, instructions: 'Answer each question.', notes: ['Stand-in draft: check every answer.'], items }) }], stop_reason: 'end_turn' };
  },
};
const handle = createHandler(db, argon2Hasher(hashwasm), { allowedOrigins: (process.env.ALLOWED_ORIGINS ?? 'http://localhost:4173,http://localhost:5173').split(','), teacherUsernames: (process.env.TEACHER_USERNAMES ?? 'dina').split(','), adminUsernames: (process.env.ADMIN_USERNAMES ?? 'admin').split(','), cronSecret: process.env.CRON_SECRET || undefined, push: process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY ? { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY, subject: 'https://localhost/', fetch: (async () => new Response(null, { status: 201 })) as typeof fetch } : undefined, files, ai: process.env.LWD_FAKE_AI ? { client: fakeAi, monthlyLimit: Number(process.env.AI_MONTHLY_LIMIT) || undefined } : undefined });

createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const file = (req.url ?? '').match(/^\/dev-files\/([A-Za-z0-9-]+)$/);
  if (file) {
    // The local file store: the browser sends and reads the file itself, as it does with the real one.
    const cors = { 'access-control-allow-origin': String(req.headers.origin ?? '*'), 'access-control-allow-methods': 'GET, PUT, OPTIONS', 'access-control-allow-headers': 'content-type, cache-control, x-upsert' };
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    if (req.method === 'PUT' && body) {
      const sent = await new Request('http://localhost/', { method: 'POST', headers: { 'content-type': String(req.headers['content-type'] ?? '') }, body }).formData().catch(() => null);
      const part = sent ? [...sent.values()].find((v): v is File => typeof v !== 'string') : null;
      stored.set(file[1], part ? { bytes: new Uint8Array(await part.arrayBuffer()), type: part.type } : { bytes: new Uint8Array(body), type: String(req.headers['content-type'] ?? 'application/octet-stream') });
      res.writeHead(200, { ...cors, 'content-type': 'application/json' }); return res.end('{}');
    }
    const got = stored.get(file[1]);
    if (!got) { res.writeHead(404, cors); return res.end(); }
    res.writeHead(200, { ...cors, 'content-type': got.type }); return res.end(Buffer.from(got.bytes));
  }
  const r = await handle(new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers: req.headers as Record<string, string>, body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body }));
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(port, () => console.log(`Learning with Dina account API on http://localhost:${port}/account`));
