// Lists the teacher's requests for words and pictures (Picture words → "Ask to add words"), newest first, so they
// can be made in src/data/wordBank.ts. Read-only. Mark each one done in the app (signed in as the administrator).
// Usage: SUPABASE_ACCESS_TOKEN=sbp_... node scripts/content-requests.mjs [--all]
// The project is read from VITE_LWD_API_URL in .env.production (https://<ref>.supabase.co/functions/v1/account).
import { readFileSync } from 'node:fs';

const all = process.argv.includes('--all');
const env = (() => { try { return readFileSync('.env.production', 'utf8'); } catch { return ''; } })();
const ref = process.env.SUPABASE_PROJECT_REF ?? /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(env)?.[1];
if (!ref) { console.error('Set SUPABASE_PROJECT_REF, or run from the repository root.'); process.exit(1); }
const token = process.env.SUPABASE_ACCESS_TOKEN ?? 'proxy-injected';
const query = `select r.data, u.first_name from public.lwd_platform r left join public.lwd_users u on u.id = r.student_id where r.kind = 'contentreq' ${all ? '' : "and r.data->>'status' = 'open'"} order by r.updated_at desc limit 200`;
const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query?read_only=true`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ query, read_only: true }) });
if (!res.ok) { console.error(`The database said ${res.status}: ${(await res.text()).slice(0, 300)}`); process.exit(1); }
const rows = await res.json();
const names = new Map((await (await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query?read_only=true`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ query: "select id, first_name from public.lwd_users where role = 'student'", read_only: true }) })).json()).map((u) => [u.id, u.first_name]));
if (!rows.length) { console.log(all ? 'No requests yet.' : 'No open requests.'); process.exit(0); }
console.log(`# ${rows.length} ${all ? '' : 'open '}request${rows.length === 1 ? '' : 's'} for words and pictures\n`);
for (const { data, first_name } of rows) {
  const d = typeof data === 'string' ? JSON.parse(data) : data;
  console.log(`## ${d.id} · ${d.what}${d.topicId ? ` · topic ${d.topicId}` : ''} · from ${first_name ?? '?'} · ${d.createdAt.slice(0, 10)} · ${d.status}`);
  if (d.wordIds?.length) console.log(`Take out: ${d.wordIds.join(', ')}`);
  if (d.words) console.log(d.words);
  if (d.note) console.log(`Note: ${d.note}`);
  if (d.forStudentIds?.length) console.log(`For: ${d.forStudentIds.map((id) => names.get(id) ?? id).join(', ')}`);
  if (d.reply) console.log(`Reply: ${d.reply}`);
  console.log('');
}
