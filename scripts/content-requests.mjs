// Lists the teacher's requests for words and pictures (Picture words → "Ask to add words"), newest first, so they
// can be made in src/data/wordBank.ts. Listing is read-only.
// Usage: SUPABASE_ACCESS_TOKEN=sbp_... node scripts/content-requests.mjs [--all]
// Closing one, once the change is live:  node scripts/content-requests.mjs --done <request id> "What was added"
//                                   or:  node scripts/content-requests.mjs --declined <request id> "Why not"
// That marks it done (or not done) with the reply, and adds an update to the teacher's bell ("Your words request is
// done"), as the app does when the administrator marks it there. No phone notification is sent this way.
// The project is read from VITE_LWD_API_URL in .env.production (https://<ref>.supabase.co/functions/v1/account).
import { readFileSync } from 'node:fs';

const all = process.argv.includes('--all');
const env = (() => { try { return readFileSync('.env.production', 'utf8'); } catch { return ''; } })();
const ref = process.env.SUPABASE_PROJECT_REF ?? /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(env)?.[1];
if (!ref) { console.error('Set SUPABASE_PROJECT_REF, or run from the repository root.'); process.exit(1); }
const token = process.env.SUPABASE_ACCESS_TOKEN ?? 'proxy-injected';
// The live database keeps each record's data as a JSON string: read it as an object either way.
const DATA = "(case when jsonb_typeof(data) = 'string' then (data #>> '{}')::jsonb else data end)";
const api = async (query, readOnly) => {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query${readOnly ? '?read_only=true' : ''}`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ query, ...(readOnly ? { read_only: true } : {}) }) });
  if (!res.ok) { console.error(`The database said ${res.status}: ${(await res.text()).slice(0, 300)}`); process.exit(1); }
  return res.json();
};
const closeAs = process.argv.includes('--done') ? 'done' : process.argv.includes('--declined') ? 'declined' : null;
if (closeAs) {
  const at = process.argv.indexOf(`--${closeAs}`), id = process.argv[at + 1] ?? '', reply = (process.argv[at + 2] ?? '').trim().slice(0, 500);
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) { console.error('Give the request id, e.g. --done creq-1234abcd "Added: el cuchillo, la cuchara"'); process.exit(1); }
  const q = (v) => `'${String(v).replace(/'/g, "''")}'`; // values are quoted for SQL; the id is checked above
  const now = new Date().toISOString();
  const rows = await api(`update public.lwd_platform set data = ${DATA} || jsonb_build_object('status', ${q(closeAs)}, 'updatedAt', ${q(now)}${reply ? `, 'reply', ${q(reply)}` : ''}), updated_at = ${q(now)} where kind = 'contentreq' and id = ${q(id)} and ${DATA}->>'status' = 'open' returning student_id, data`, false);
  if (!rows.length) { console.error(`No open request with id ${id}.`); process.exit(1); }
  const teacher = rows[0].student_id, tag = `creq-${id}`, nid = `ntc-${crypto.randomUUID()}`;
  const notice = { id: nid, userId: teacher, title: closeAs === 'done' ? 'Your words request is done' : 'Your words request was not done', body: reply || 'Open Picture words to see it.', url: '#/words', tag, createdAt: now };
  await api(`delete from public.lwd_platform where kind = 'notice' and student_id = ${q(teacher)} and ${DATA}->>'tag' = ${q(tag)} and ${DATA}->>'readAt' is null; insert into public.lwd_platform (id, kind, teacher_id, student_id, data, updated_at) values (${q(nid)}, 'notice', null, ${q(teacher)}, ${q(JSON.stringify(notice))}::jsonb, ${q(now)})`, false);
  console.log(`Marked ${id} ${closeAs}, and the teacher has an update in her bell.`);
  process.exit(0);
}
const query = `select r.data, u.first_name from public.lwd_platform r left join public.lwd_users u on u.id = r.student_id where r.kind = 'contentreq' ${all ? '' : `and ${DATA.replace(/data/g, 'r.data')}->>'status' = 'open'`} order by r.updated_at desc limit 200`;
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
