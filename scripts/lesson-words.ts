// The words written down in recent lessons that are not in the student's word bank yet: the words marked on the
// whiteboard (Word bank button, or [[ ]]) and the "word = meaning" lines on the whiteboard and in the teacher's notes.
// The morning check lists them, writes an English meaning for any that have none, and adds them.
// Listing is read-only:      npx tsx scripts/lesson-words.ts [--days 3]
// Adding to one lesson:      npx tsx scripts/lesson-words.ts --add <lesson id> '{"words":[{"es":"la playa","en":"the beach"}],"verbs":[]}'
// Only words the lesson itself offers are added (anything else in the list is ignored), and only to a lesson that is
// not running. Needs the Supabase token (the proxy adds it; or SUPABASE_ACCESS_TOKEN=sbp_...).
import { readFileSync } from 'node:fs';
import { addToBank, wordsToBank, type BankItem } from '../src/lib/platform/lessonExtras';
import type { LessonPlan } from '../src/lib/platform/types';

const env = (() => { try { return readFileSync('.env.production', 'utf8'); } catch { return ''; } })();
const ref = process.env.SUPABASE_PROJECT_REF ?? /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(env)?.[1];
if (!ref) { console.error('Set SUPABASE_PROJECT_REF, or run from the repository root.'); process.exit(1); }
const token = process.env.SUPABASE_ACCESS_TOKEN ?? 'proxy-injected';
const DATA = "(case when jsonb_typeof(data) = 'string' then (data #>> '{}')::jsonb else data end)";
const q = (v: string) => `'${v.replace(/'/g, "''")}'`;
async function api<T>(query: string, readOnly: boolean): Promise<T[]> {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query${readOnly ? '?read_only=true' : ''}`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ query, ...(readOnly ? { read_only: true } : {}) }) });
  if (!res.ok) { console.error(`The database said ${res.status}: ${(await res.text()).slice(0, 300)}`); process.exit(1); }
  return res.json() as Promise<T[]>;
}
const bare = (s: string) => s.toLowerCase().replace(/^(el|la|los|las|un|una)\s+/, '').replace(/[¿?¡!.,;:…]/g, '').trim();
const arg = (name: string) => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : undefined; };

const addId = arg('--add');
if (addId !== undefined) {
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(addId)) { console.error('Give the lesson id, e.g. --add lesson-bk-1234 \'{"words":[...],"verbs":[...]}\''); process.exit(1); }
  let given: { words?: BankItem[]; verbs?: BankItem[] };
  try { given = JSON.parse(process.argv[process.argv.indexOf('--add') + 2] ?? ''); } catch { console.error('The words must be JSON: {"words":[{"es":"…","en":"…"}],"verbs":[…]}'); process.exit(1); }
  const rows = await api<{ d: LessonPlan }>(`select ${DATA} as d from public.lwd_platform where kind = 'lesson' and id = ${q(addId)}`, true);
  const plan = rows[0]?.d; if (!plan) { console.error(`No lesson with id ${addId}.`); process.exit(1); }
  if (plan.live?.on) { console.error('That lesson is running now: try again later.'); process.exit(1); }
  const offer = wordsToBank(plan.blocks, plan.notes ?? '');
  // Keep only what the lesson offers; take the meaning given when the lesson had none.
  const pick = (offered: BankItem[], list: BankItem[] = []) => offered.map((o) => { const g = list.find((x) => bare(String(x?.es ?? '')) === bare(o.es)); return g ? { es: o.es, en: o.en || String(g.en ?? '').trim().slice(0, 120) } : null; }).filter((x): x is BankItem => !!x);
  const add = { words: pick(offer.words, given.words), verbs: pick(offer.verbs, given.verbs) };
  if (!add.words.length && !add.verbs.length) { console.log('Nothing to add: none of those words are waiting in this lesson.'); process.exit(0); }
  const now = new Date().toISOString();
  const next = { ...plan, blocks: addToBank(plan.blocks, add), updatedAt: now };
  const json = JSON.stringify(next);
  // Kept the way the row was stored (the live database keeps most records as a JSON string).
  await api(`update public.lwd_platform set data = case when jsonb_typeof(data) = 'string' then to_jsonb(${q(json)}::text) else ${q(json)}::jsonb end, updated_at = ${q(now)} where kind = 'lesson' and id = ${q(addId)}`, false);
  console.log(`Added to the bank of "${plan.title}": ${[...add.words, ...add.verbs].map((x) => `${x.es} – ${x.en || '(no meaning)'}`).join('; ')}`);
  process.exit(0);
}

const days = Math.max(1, Math.min(30, Number(arg('--days') ?? 3) || 3));
const rows = await api<{ id: string; d: LessonPlan; first_name: string | null }>(`select r.id, ${DATA.replace(/data/g, 'r.data')} as d, u.first_name from public.lwd_platform r left join public.lwd_users u on u.id = r.student_id where r.kind = 'lesson' and r.updated_at > now() - interval '${days} days' order by r.updated_at desc limit 300`, true);
let n = 0;
for (const r of rows) {
  if (r.d.live?.on) continue;
  const w = wordsToBank(r.d.blocks ?? [], r.d.notes ?? '');
  if (!w.words.length && !w.verbs.length) continue;
  n++;
  console.log(`\n${r.id} · ${r.first_name ?? 'student'} · ${r.d.date || r.d.updatedAt?.slice(0, 10)} · ${r.d.title}`);
  const asked = (x: BankItem) => (w.check.some((c) => c.es === x.es) ? '   (Dina asked for this spelling to be checked)' : '');
  for (const x of w.words) console.log(`  word: ${x.es} – ${x.en || '(meaning needed)'}${asked(x)}`);
  for (const x of w.verbs) console.log(`  verb: ${x.es} – ${x.en}${asked(x)}`);
}
console.log(n ? `\n${n} lesson${n === 1 ? '' : 's'} with words waiting.` : `No words waiting from lessons in the last ${days} day${days === 1 ? '' : 's'}.`);
