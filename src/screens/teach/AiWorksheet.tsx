import { useEffect, useRef, useState } from 'react';
import { FileCard } from '../../components/Files';
import { Icon } from '../../components/Icon';
import { usePlatform, usePlatformQuery } from '../../lib/platform/context';
import { aiAllowedFor, type AiInput, type AiStatus } from '../../lib/platform/backend';
import type { HomeworkFile, Person } from '../../lib/platform/types';
import type { MaterialItem } from '../../lib/material';
import { needsAnswer, type DraftItem, type DraftKind, type WorksheetDraft } from '../../../supabase/functions/_shared/worksheet';

// ───────────────────────────────────────────────────────────────
// The AI reader on the teacher's own homework. When she uploads her
// files it reads them and comes back with a draft: what it took the
// material to be, things to check, and the questions as exercises the
// app can show and mark. She corrects the draft here; nothing reaches a
// student until she assigns. It can be switched off on this screen, kept
// to chosen students, and the server stops it at a monthly limit.
// ───────────────────────────────────────────────────────────────

const KIND_LABEL: Record<DraftKind, string> = { gap: 'Fill the gap', choice: 'Choose the answer', question: 'Open question (you mark it)' };

/** The draft's exercises as the homework stores them. */
export function toMaterialItems(items: DraftItem[]): MaterialItem[] {
  return items.map((it) => (it.kind === 'gap' ? { kind: 'gap', sentence: it.prompt, answer: it.answer.trim() } : it.kind === 'choice' ? { kind: 'choice', prompt: it.prompt, options: it.options, answer: it.answer } : { kind: 'question', prompt: it.prompt }));
}
/** The first exercise that cannot be marked yet (1-based), or 0. */
export const firstUnanswered = (items: DraftItem[]) => items.findIndex(needsAnswer) + 1;

export function AiWorksheet({ files, texts, task, level, studentIds, people, uploading, draft, onDraft, use, onUse }: {
  files: HomeworkFile[];
  /** Who the homework is for, and the teacher's students (to name who the AI reader is kept to). */
  studentIds: string[];
  people: Person[];
  /** Text read on this device from files the AI cannot open itself (Word, plain text), by file id. */
  texts: Record<string, string>;
  task: string;
  level?: string;
  uploading: boolean;
  draft: WorksheetDraft | null;
  onDraft: (d: WorksheetDraft | null) => void;
  use: boolean;
  onUse: (b: boolean) => void;
}) {
  const { backend } = usePlatform();
  const status = usePlatformQuery((b) => b.aiStatus());
  const [live, setLive] = useState<Pick<AiStatus, 'on' | 'used' | 'limit' | 'students'> | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [readFor, setReadFor] = useState<string | null>(null);
  const [unread, setUnread] = useState<string[]>([]);
  const st = live ?? status.data ?? null;
  const signature = `${files.map((f) => `${f.id}:${f.role}`).join(',')}|${task.trim()}`;
  const latest = useRef({ files, texts, task, level, signature, studentIds });
  latest.current = { files, texts, task, level, signature, studentIds };
  const keep = (r: AiStatus) => setLive({ on: r.on, used: r.used, limit: r.limit, students: r.students ?? null });
  // Kept to chosen students: it reads only when everyone this homework is for is on the list.
  const only = st?.students ?? null;
  const allowed = aiAllowedFor(only, studentIds);

  const read = async () => {
    if (!backend || busy) return;
    const now = latest.current;
    setBusy(true);
    setError(null);
    try {
      const input: AiInput = { studentIds: now.studentIds, files: now.files.map((f) => ({ id: f.id, name: f.name, mime: f.mime, role: f.role, ...(now.texts[f.id] ? { text: now.texts[f.id] } : {}) })), task: now.task.trim(), ...(now.level ? { level: now.level } : {}) };
      const r = await backend.aiWorksheet(input);
      keep(r);
      onDraft(r.draft);
      setUnread(r.unread ?? []);
      onUse(r.draft.items.length > 0);
    } catch (e) {
      setError((e as Error).message || 'The AI reader could not finish. Try again.');
    } finally {
      setReadFor(now.signature);
      setBusy(false);
    }
  };

  // The first read starts by itself once the uploads have finished; after that she decides when to read again.
  // Only once there is work to read (a file of questions): an explanation alone is read when she asks.
  const ready = !!st?.on && allowed && files.some((f) => f.role === 'questions') && !uploading;
  const waitingForText = files.some((f) => /wordprocessingml|text\/plain/.test(f.mime) && texts[f.id] === undefined);
  useEffect(() => {
    if (ready && !waitingForText && readFor === null && !busy) void read();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, waitingForText, readFor]);

  // A draft read for one student is not carried over as exercises to a student the AI reader is not on for.
  useEffect(() => {
    if (!allowed && use) onUse(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed, use]);

  if (!status.data?.available || !st) return null;
  const nameOf = (id: string) => people.find((p) => p.id === id)?.firstName ?? 'a student who has left';
  const names = (ids: string[]) => ids.map(nameOf).join(', ').replace(/, ([^,]*)$/, ' and $1');
  const setOnly = async (next: string[] | null) => {
    if (!backend) return;
    setError(null);
    try { keep(await backend.aiStudents(next)); } catch (e) { setError((e as Error).message); }
  };
  const blocked = only ? studentIds.filter((id) => !only.includes(id)) : [];
  const chooser = choosing && (
    <div className="grid gap-2 rounded-xl bg-cream-50 p-2.5 ring-1 ring-ink/5" data-testid="ai-students">
      <p className="text-xs text-ink-soft">Use the AI reader for:</p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Students the AI reader is used for">
        <button type="button" className="chip !py-1" aria-pressed={!only} onClick={() => setOnly(null)} data-testid="ai-students-all">Every student</button>
        {people.map((p) => {
          const picked = !!only?.includes(p.id);
          // The last name cannot be unticked: taking it away would leave it on for nobody, so she chooses "Every student" or turns it off.
          return <button key={p.id} type="button" className="chip !py-1" aria-pressed={picked} disabled={picked && only!.filter((id) => people.some((x) => x.id === id)).length === 1} onClick={() => setOnly(picked ? only!.filter((id) => id !== p.id) : [...(only ?? []).filter((id) => people.some((x) => x.id === id)), p.id])} data-testid={`ai-student-${p.username.toLowerCase()}`}>{p.firstName}</button>;
        })}
      </div>
      <div><button type="button" className="ctrl !py-1" onClick={() => setChoosing(false)} data-testid="ai-students-done">Done</button></div>
    </div>
  );
  const flip = async (on: boolean) => {
    if (!backend) return;
    try { const r = await backend.aiSwitch(on); keep(r); if (!on) { onDraft(null); onUse(false); } } catch (e) { setError((e as Error).message); }
  };
  const setItem = (i: number, patch: Partial<DraftItem>) => draft && onDraft({ ...draft, items: draft.items.map((it, k) => (k === i ? { ...it, ...patch } : it)) });
  const stale = readFor !== null && readFor !== signature && !busy;

  if (!st.on) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-cream-100 px-3 py-2 text-sm" data-testid="ai-off">
        <Icon name="sparkle" size={15} className="text-ink-mute" /> <span className="text-ink-soft">The AI reader is off.</span>
        <button type="button" className="ctrl !py-1" onClick={() => flip(true)} data-testid="ai-turn-on">Turn it on</button>
      </div>
    );
  }
  if (!allowed) {
    // On, but not for the student this homework is for: nothing is read and nothing is spent.
    return (
      <div className="grid gap-2 rounded-2xl bg-cream-100 px-3 py-2 text-sm" data-testid="ai-not-for">
        <p className="flex flex-wrap items-center gap-2">
          <Icon name="sparkle" size={15} className="text-ink-mute" />
          <span className="min-w-0 flex-1 text-ink-soft">{!studentIds.length ? 'Choose a student above to use the AI reader.' : only!.length ? <>The AI reader is only on for <b className="text-ink">{names(only!)}</b>{blocked.length ? <>, not for {names(blocked)}</> : null}.</> : 'The AI reader is not on for any student.'}</span>
          {blocked.length > 0 && <button type="button" className="ctrl !py-1" onClick={() => setOnly([...only!, ...blocked])} data-testid="ai-add-student">Also use it for {names(blocked)}</button>}
          <button type="button" className="ctrl !py-1" onClick={() => setChoosing(!choosing)} aria-expanded={choosing} data-testid="ai-students-change">Change</button>
        </p>
        {error && <p role="alert" className="rounded-xl bg-terracotta-50 px-3 py-2 text-sm text-terracotta-dark">{error}</p>}
        {chooser}
      </div>
    );
  }
  return (
    <section className="grid gap-3 rounded-2xl bg-white p-3 ring-1 ring-azul/25" aria-label="AI reader" data-testid="ai-reader">
      <div className="flex flex-wrap items-center gap-2">
        <span className="grid h-8 w-8 place-items-center rounded-xl bg-azul text-white" aria-hidden><Icon name="sparkle" size={16} /></span>
        <p className="min-w-0 flex-1 text-sm font-semibold">AI reader <span className="font-normal text-ink-mute">· {status.data.sample ? 'demo sample, no AI is called' : `${st.used} of ${st.limit} reads used this month`}</span></p>
        <button type="button" className="text-xs font-semibold text-ink-mute underline-offset-2 hover:underline" onClick={() => flip(false)} data-testid="ai-turn-off">Turn off</button>
      </div>
      <p className="flex flex-wrap items-center gap-2 text-xs text-ink-soft" data-testid="ai-for">Used for: <b className="text-ink">{only ? `${names(only)} only` : 'every student'}</b> <button type="button" className="font-semibold text-azul underline-offset-2 hover:underline" onClick={() => setChoosing(!choosing)} aria-expanded={choosing} data-testid="ai-students-change">Change</button></p>
      {chooser}
      {!status.data.sample && <p className="text-xs text-ink-mute">The files you upload here and the task you type are sent to Anthropic’s Claude to be read. Nothing your students write is sent, and file names are left out.</p>}
      {busy && <p className="text-sm text-ink-soft" role="status" data-testid="ai-busy">Reading your material… this can take up to a minute.</p>}
      {error && <p role="alert" className="rounded-xl bg-terracotta-50 px-3 py-2 text-sm text-terracotta-dark" data-testid="ai-error">{error}</p>}
      {unread.length > 0 && !busy && <p className="rounded-xl bg-cream-100 px-3 py-2 text-sm text-ink-soft" data-testid="ai-unread">Not read: {unread.join(', ')}. The AI can read PDFs, photos, Word (.docx) and text files, up to 8 MB.</p>}
      {!busy && !draft && !files.length && <p className="text-sm text-ink-soft">Upload your files and the AI reads them for you: it sorts out the questions, suggests the answers and shows what the student will see. You check it before it is assigned.</p>}
      {!busy && (stale || (!draft && (files.length > 0 || task.trim()))) && (
        <div className="flex flex-wrap items-center gap-2">
          {stale && draft && <span className="text-xs text-ink-mute">You changed the files or the task since this was read.</span>}
          <button type="button" className="btn-soft !py-2" onClick={read} disabled={uploading} data-testid="ai-read"><Icon name="sparkle" size={15} /> {draft || error ? 'Read again' : files.length ? 'Read my files' : 'Read the task'}</button>
        </div>
      )}
      {draft && !busy && (
        <>
          {draft.summary && <p className="text-sm" data-testid="ai-summary"><b>What it found:</b> {draft.summary}{draft.level ? ` Level: about ${draft.level}.` : ''}</p>}
          {draft.notes.length > 0 && (
            <div className="rounded-xl bg-saffron-50 px-3 py-2 text-sm ring-1 ring-saffron/40" data-testid="ai-notes">
              <p className="font-semibold">Check before you assign</p>
              <ul className="mt-1 grid list-disc gap-0.5 pl-5 text-ink-soft">{draft.notes.map((n) => <li key={n}>{n}</li>)}</ul>
            </div>
          )}
          {draft.items.length > 0 ? (
            <>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-0.5 h-4 w-4 accent-terracotta" checked={use} onChange={(e) => onUse(e.target.checked)} data-testid="ai-use" />
                <span><b>Set these as exercises in the app.</b> <span className="text-ink-soft">The student answers one at a time and gaps and choices are marked for you. Untick to set your files as they are, with one box for the answers.</span></span>
              </label>
              {use && (
                <ol className="grid gap-2" data-testid="ai-items">
                  {draft.items.map((it, i) => (
                    <li key={i} className={`grid gap-2 rounded-xl bg-cream-50 p-2.5 ring-1 ${needsAnswer(it) ? 'ring-saffron' : 'ring-ink/5'}`} data-testid="ai-item">
                      <div className="flex items-center gap-2">
                        <span className="w-5 shrink-0 text-xs font-semibold text-ink-mute">{i + 1}.</span>
                        <select className="input !w-auto !py-1.5 !text-sm" value={it.kind} aria-label={`Type of question ${i + 1}`} onChange={(e) => setItem(i, { kind: e.target.value as DraftKind })}>{(Object.keys(KIND_LABEL) as DraftKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select>
                        <button type="button" className="ctrl ml-auto !px-2 !py-1" aria-label={`Remove question ${i + 1}`} onClick={() => onDraft({ ...draft, items: draft.items.filter((_, k) => k !== i) })}><Icon name="trash" size={14} /></button>
                      </div>
                      <textarea className="input min-h-[44px] !text-sm" lang="es" spellCheck={false} value={it.prompt} aria-label={`Question ${i + 1}`} onChange={(e) => setItem(i, { prompt: e.target.value })} data-testid="ai-item-prompt" />
                      {it.kind === 'gap' && !/_{2,}/.test(it.prompt) && <p className="text-xs font-semibold text-terracotta-dark">Put ___ where the answer goes.</p>}
                      {it.kind === 'choice' && <textarea className="input min-h-[60px] !text-sm" lang="es" spellCheck={false} aria-label={`Options for question ${i + 1}, one per line`} placeholder="Options, one per line" value={it.options.join('\n')} onChange={(e) => setItem(i, { options: e.target.value.split('\n') })} />}
                      {it.kind === 'gap' && <label className="grid gap-1 text-xs font-medium">Right answer <span className="font-normal text-ink-mute">(more than one? separate with |)</span><input className="input !py-1.5 !text-sm" lang="es" spellCheck={false} value={it.answer} onChange={(e) => setItem(i, { answer: e.target.value })} data-testid="ai-item-answer" /></label>}
                      {it.kind === 'choice' && <label className="grid gap-1 text-xs font-medium">Right answer<select className="input !py-1.5 !text-sm" value={it.answer} onChange={(e) => setItem(i, { answer: e.target.value })} data-testid="ai-item-answer"><option value="">Choose…</option>{it.options.filter((o) => o.trim()).map((o) => <option key={o} value={o}>{o}</option>)}</select></label>}
                      {needsAnswer(it) && <p className="text-xs font-semibold text-ink">No answer yet. Add it, or change this to an open question.</p>}
                    </li>
                  ))}
                </ol>
              )}
              {use && <div><button type="button" className="ctrl" onClick={() => onDraft({ ...draft, items: [...draft.items, { kind: 'question', prompt: '', options: [], answer: '' }] })}><Icon name="plus" size={14} /> Add a question</button></div>}
            </>
          ) : <p className="text-sm text-ink-soft">It found no questions to turn into exercises. {files.some((f) => f.role === 'learning') ? 'The learning goes to the learning bank as it is.' : ''}</p>}
        </>
      )}
    </section>
  );
}

/** The homework as the student meets it, at the width of a phone or an iPad. */
export function StudentPreview({ title, instructions, task, files, items }: { title: string; instructions: string; task: string; files: HomeworkFile[]; items: DraftItem[] | null }) {
  const [width, setWidth] = useState<'phone' | 'ipad'>('phone');
  const learning = files.filter((f) => f.role === 'learning'), questions = files.filter((f) => f.role === 'questions');
  return (
    <section className="rounded-3xl bg-cream-100 p-3 sm:p-4" aria-label="As the student sees it" data-testid="student-preview">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <p className="eyebrow flex-1">As the student sees it</p>
        {(['phone', 'ipad'] as const).map((w) => <button key={w} type="button" className="chip !py-1" aria-pressed={width === w} onClick={() => setWidth(w)}>{w === 'phone' ? 'Phone' : 'iPad'}</button>)}
      </div>
      <div className="overflow-x-auto">
        <div className="mx-auto grid gap-3 rounded-[28px] bg-cream p-4 shadow-soft ring-4 ring-ink/80" style={{ width: width === 'phone' ? 375 : 720, maxWidth: width === 'phone' ? 375 : undefined }} data-testid="student-preview-frame">
          <div>
            <p className="eyebrow">Homework from Dina</p>
            <p className="mt-1 text-2xl font-semibold leading-tight">{title || 'Homework'}</p>
            {(instructions.trim() || task.trim()) && <p className="mt-2 text-sm text-ink-soft"><b className="text-ink">Dina says:</b> {instructions.trim() || task.trim()}</p>}
          </div>
          {learning.length > 0 && <div className="card grid gap-2 p-3"><p className="eyebrow">1 · Read this first</p>{learning.map((f) => <FileCard key={f.id} file={f} />)}</div>}
          {questions.length > 0 && !items && <div className="card grid gap-2 p-3"><p className="eyebrow">{learning.length ? '2 · ' : ''}Then answer</p>{questions.map((f) => <FileCard key={f.id} file={f} />)}</div>}
          {items ? (
            <>
              <p className="text-xs text-ink-mute">The student gets these one at a time, with a Check button after each.</p>
              {items.map((it, i) => (
                <div key={i} className="card p-3" data-testid="preview-item">
                  <p className="eyebrow">{i + 1} of {items.length} · {KIND_LABEL[it.kind].replace(' (you mark it)', '')}</p>
                  <p lang="es" className="mt-1 font-display text-lg leading-snug">{it.prompt || '…'}</p>
                  {it.kind === 'gap' && <input className="input mt-2" disabled placeholder="Type the missing word" />}
                  {it.kind === 'choice' && <div className="mt-2 grid gap-1.5">{it.options.filter((o) => o.trim()).map((o) => <span key={o} lang="es" className="rounded-xl bg-white px-3 py-2 text-sm ring-1 ring-ink/10">{o}</span>)}</div>}
                  {it.kind === 'question' && <textarea className="input mt-2 min-h-[70px]" disabled placeholder="Escribe aquí…" />}
                </div>
              ))}
            </>
          ) : (
            <div className="card p-3"><p className="font-semibold">Your answer, in Spanish</p><textarea className="input mt-2 min-h-[110px]" disabled placeholder="Escribe aquí…" /><span className="btn-primary mt-3 inline-flex opacity-60"><Icon name="send" size={16} /> Submit to Dina</span></div>
          )}
        </div>
      </div>
    </section>
  );
}
