import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/ui';
import { usePlatform, usePlatformQuery } from '../../lib/platform/context';
import { useStore } from '../../lib/store';
import { CEFR_LEVELS, type AppState, type Cefr } from '../../types';
import { levelReadiness, shouldSuggest } from '../../lib/levelUp';
import { floorOf, levelIdx, levelRangeText, workingLevel } from '../../lib/platform/level';
import { levelRangeProblem } from '../../../supabase/functions/_shared/adapt';
import { ReleaseBlocks } from './ReleaseBlocks';
import { SENTENCE_SHARE, SENTENCE_STEPS, sentenceLevelFor } from '../../data/ladders';
import { ErrorText, useAction } from './shared';
import { TOPICS, matchTopics, ownTopics, topicsOf } from '../../data/topics';

/** The teacher's level range for one student: the level their own practice starts at ("from") and the highest they can open on their own ("up to"). */
export function LevelAccess({ studentId, name, state }: { studentId: string; name: string; state?: AppState | null }) {
  const { backend } = usePlatform();
  const { notify } = useStore();
  const { run, busy, error, setError } = useAction();
  const q = usePlatformQuery((b) => b.studentSettings(studentId), [studentId]);
  const [editing, setEditing] = useState(false);
  const [panel, setPanel] = useState<'topics' | 'sentence' | null>(null);
  const [level, setLevel] = useState<Cefr | ''>('');
  const [from, setFrom] = useState<Cefr | ''>('');
  const [note, setNote] = useState('');
  const current = q.data?.maxLevel ?? null;
  const floor = floorOf(q.data);
  useEffect(() => { setLevel(q.data?.maxLevel ?? ''); setFrom(floorOf(q.data) ?? ''); setNote(q.data?.note ?? ''); }, [q.data?.maxLevel, q.data?.minLevel, q.data?.note]);
  const rangeProblem = levelRangeProblem(from || null, level || null);

  const save = async () => {
    if (!backend || rangeProblem) return;
    const saved = await run(() => backend.saveStudentSettings({ sentence: q.data?.sentence, verbs: q.data?.verbs, studentId, maxLevel: level || null, minLevel: from || null, note, stepped: q.data?.stepped, unlocked: q.data?.unlocked, verified: q.data?.verified, notYet: q.data?.notYet }));
    if (saved) {
      q.reload();
      notify('Level access saved', saved.minLevel ? `${name} now works at ${levelRangeText(saved.minLevel, saved.maxLevel)}.` : saved.maxLevel ? `${name} can open work up to ${saved.maxLevel}.` : `${name} can open everything.`);
      setEditing(false);
    }
  };

  /** How long the student's practice sentences get. Undefined goes back to following their level. */
  /** What the student loves: their practice sentences and some new words then come from these topics. */
  const saveTopics = async (topics: string[]) => {
    if (!backend) return;
    const saved = await run(() => backend.saveStudentSettings({ studentId, maxLevel: current, note: q.data?.note, stepped: q.data?.stepped, unlocked: q.data?.unlocked, verified: q.data?.verified, notYet: q.data?.notYet, verbs: q.data?.verbs, sentence: q.data?.sentence, topics }));
    if (saved) { q.reload(); notify('Saved', topics.length ? `${name}'s practice is now about ${topicsOf(topics).map((t) => t.label.toLowerCase()).join(', ')}.` : `${name}'s practice uses the app's everyday sentences again.`); }
  };
  const saveSentence = async (step: number | undefined) => {
    if (!backend) return;
    const saved = await run(() => backend.saveStudentSettings({ studentId, maxLevel: current, note: q.data?.note, stepped: q.data?.stepped, unlocked: q.data?.unlocked, verified: q.data?.verified, notYet: q.data?.notYet, verbs: q.data?.verbs, sentence: step }));
    if (saved) { q.reload(); notify('Sentence length saved', step ? `${name} now builds sentences up to step ${step}: ${SENTENCE_STEPS[step - 1].label.toLowerCase()}.` : `${name}'s sentences follow their level again.`); }
  };

  /** Saves a change to the gradual-release blocks, keeping the ceiling and note as they are. */
  const saveRelease = async (patch: { stepped: boolean; unlocked: string[]; verbs?: string[] }, message: string) => {
    if (!backend) return;
    const saved = await run(() => backend.saveStudentSettings({ sentence: q.data?.sentence, verbs: q.data?.verbs, studentId, maxLevel: current, note: q.data?.note, verified: q.data?.verified, notYet: q.data?.notYet, ...patch }));
    if (saved) { notify('Saved', message); q.reload(); }
  };

  // The app's suggestion: it weighs the student's own practice and proposes; the teacher decides.
  const working: Cefr = workingLevel(q.data, state?.profile?.levels).level;
  const ready = state && q.data !== undefined ? levelReadiness(state, working) : null;
  const suggest = !!ready && shouldSuggest(ready, q.data?.notYet);
  const [showWhy, setShowWhy] = useState(false);
  const sentence = Math.max(1, Math.min(5, q.data?.sentence ?? sentenceLevelFor(working)));
  const inSentence = Math.round(12 * SENTENCE_SHARE[sentence - 1]);
  const moveUp = async () => {
    if (!backend || !ready?.next) return;
    const next = ready.next;
    const at = new Date().toISOString();
    // A student whose ceiling is reached has it raised; one without keeps everything open and just has the new level recorded.
    // Within a range (from B1 up to C1, say) the new level is recorded and the ceiling stays.
    const saved = await run(() => backend.saveStudentSettings({ sentence: q.data?.sentence, verbs: q.data?.verbs, studentId, maxLevel: current && levelIdx(next) > levelIdx(current) ? next : current, note: q.data?.note, stepped: q.data?.stepped, unlocked: q.data?.unlocked, verified: { level: next, at } }));
    if (saved) { q.reload(); notify(`${name} moved up to ${next}`, 'They will see it in their app, with the new games and tenses open.'); }
  };
  const notYet = async () => {
    if (!backend || !ready) return;
    const saved = await run(() => backend.saveStudentSettings({ sentence: q.data?.sentence, verbs: q.data?.verbs, studentId, maxLevel: current, note: q.data?.note, stepped: q.data?.stepped, unlocked: q.data?.unlocked, verified: q.data?.verified, notYet: { level: ready.level, at: new Date().toISOString() } }));
    if (saved) { q.reload(); notify('Not yet', `The app will not suggest it again for three weeks.`); }
  };

  return (
    <div className="mx-4 mb-4 rounded-2xl bg-cream-100 p-3 text-sm" data-testid="level-access">
      {ready?.next && (
        <div className={`mb-3 rounded-2xl p-3 ring-1 ${suggest ? 'bg-olive-50 ring-olive/40' : 'bg-white ring-ink/5'}`} data-testid="level-suggestion" data-ready={suggest}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-[14rem] flex-1">
              <span className="eyebrow mr-2 !text-[10px]">{suggest ? 'Suggested by the app' : `Working at ${working}`}</span>
              {suggest ? <><b>{name} looks ready to move up from {ready.level} to {ready.next}.</b> You decide.</> : <span className="text-ink-soft">{ready.summary}</span>}
            </p>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className="ctrl !py-1.5" onClick={() => setShowWhy(!showWhy)} aria-expanded={showWhy}>{showWhy ? 'Hide the evidence' : 'See the evidence'}</button>
              {suggest && <button type="button" className="btn-dark !py-1.5" disabled={busy} onClick={moveUp} data-testid="level-approve"><Icon name="check" size={14} /> Move up to {ready.next}</button>}
              {suggest && <button type="button" className="ctrl !py-1.5" disabled={busy} onClick={notYet} data-testid="level-not-yet">Not yet</button>}
            </div>
          </div>
          {showWhy && (
            <ul className="mt-3 grid gap-1.5 border-t border-ink/10 pt-3">
              {ready.checks.map((c) => (
                <li key={c.id} className="flex items-start gap-2.5">
                  <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${c.met ? 'bg-olive text-white' : 'bg-white text-ink-mute ring-1 ring-ink/15'}`}>{c.met && <Icon name="check" size={12} />}</span>
                  <span><b>{c.label}</b> <span className="text-ink-mute">· {c.detail}</span></span>
                </li>
              ))}
              {!suggest && ready.next && <li className="mt-1"><button type="button" className="ctrl !py-1.5" disabled={busy} onClick={moveUp}>Move up to {ready.next} anyway</button></li>}
            </ul>
          )}
        </div>
      )}
      <div className="mb-3 grid gap-2 sm:grid-cols-2">
        <div className="flex items-center gap-2 rounded-2xl bg-white p-3 ring-1 ring-ink/5" data-testid="topics-summary">
          <p className="min-w-0 flex-1"><span className="eyebrow mr-2 !text-[10px]">Loves</span><b>{topicsOf([...new Set([...(q.data?.topics ?? []), ...ownTopics(state?.profile), ...matchTopics(state?.profile?.likes).topics])]).map((t) => t.label).join(', ') || 'Nothing yet'}</b>{state?.profile?.likes && matchTopics(state.profile.likes).unmatched.length > 0 && <span className="ml-1 text-xs text-terracotta-dark">· needs writing: {matchTopics(state.profile.likes).unmatched.join(', ')}</span>}</p>
          <button type="button" className="ctrl !py-1.5" onClick={() => setPanel('topics')} data-testid="topics-open">Change</button>
        </div>
        <div className="flex items-center gap-2 rounded-2xl bg-white p-3 ring-1 ring-ink/5" data-testid="sentence-summary">
          <p className="min-w-0 flex-1"><span className="eyebrow mr-2 !text-[10px]">Sentences</span><b>{SENTENCE_STEPS[sentence - 1].label}</b> <span className="text-ink-mute">· step {sentence} of 5</span></p>
          <button type="button" className="ctrl !py-1.5" onClick={() => setPanel('sentence')} data-testid="sentence-open">Change</button>
        </div>
      </div>
      <Sheet open={panel === 'topics'} onClose={() => setPanel(null)} title={`What ${name} loves`}>
        <div className="text-sm" data-testid="student-topics">
        <p><span className="eyebrow mr-2 !text-[10px]">What {name} loves</span><b data-testid="topics-current">{topicsOf(q.data?.topics).length ? topicsOf(q.data?.topics).map((t) => t.label).join(', ') : 'Nothing chosen'}</b></p>
          {state?.profile?.likes ? (() => { const m = matchTopics(state.profile!.likes); return (
            <div className="mt-2 rounded-xl bg-cream-100 px-3 py-2 text-sm" data-testid="topics-own-words">
              <p><span className="text-ink-mute">In {name}’s own words:</span> “{state.profile!.likes}”</p>
              {m.topics.length > 0 && <p className="mt-1 text-xs text-ink-soft">Recognised and already in use: <b>{topicsOf(m.topics).map((t) => t.label).join(', ')}</b>.</p>}
              {m.unmatched.length > 0 && <p className="mt-1 text-xs text-terracotta-dark" data-testid="topics-missing">No sentences yet for: <b>{m.unmatched.join(', ')}</b>. These need writing.</p>}
            </div>
          ); })() : <p className="mt-2 text-xs text-ink-mute">{name} has not written what they are into yet. They can, at the top of their verb gym.</p>}
          {ownTopics(state?.profile).length > 0 && <p className="mt-2 text-xs text-ink-soft" data-testid="topics-picked">Picked by {name}: <b>{topicsOf(ownTopics(state?.profile)).map((t) => t.label).join(', ')}</b>. These are already in use.</p>}
          <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={`What ${name} loves`}>
            {TOPICS.map((t) => { const on = (q.data?.topics ?? []).includes(t.id); return (
              <button key={t.id} type="button" disabled={busy} aria-pressed={on} onClick={() => void saveTopics(on ? (q.data?.topics ?? []).filter((x) => x !== t.id) : [...(q.data?.topics ?? []), t.id])} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm ring-1 transition ${on ? 'bg-ink text-cream ring-ink' : 'bg-cream-100 text-ink ring-ink/10 hover:ring-ink/40'}`} data-testid={`topic-${t.id}`}>{on && <Icon name="check" size={13} />}{t.label}</button>
            ); })}
          </div>
          <p className="mt-2 text-xs text-ink-mute">Tick what {name} is into. Their verb practice then uses sentences about it, each session ends with a growing sentence about it, and its words join their memory cards a few at a time. For example: <span lang="es" className="text-ink-soft">{(topicsOf(q.data?.topics)[0] ?? TOPICS[0]).ladders[0].rungs[1].es.replace(/[\[\]]/g, '')}</span></p>
        </div>
      </Sheet>
      <Sheet open={panel === 'sentence'} onClose={() => setPanel(null)} title="From words to sentences">
        <div className="text-sm" data-testid="sentence-level">
        <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 flex-1"><span className="eyebrow mr-2 !text-[10px]">From words to sentences</span><b data-testid="sentence-current">{SENTENCE_STEPS[sentence - 1].label}</b> <span className="text-ink-mute">· step {sentence} of 5{q.data?.sentence ? ', set by you' : `, the usual for ${working}`}</span></p>
            {q.data?.sentence ? <button type="button" className="ctrl !py-1.5" disabled={busy} onClick={() => void saveSentence(undefined)}>Follow their level</button> : null}
          </div>
          <div className="mt-2 grid grid-cols-5 gap-1.5" role="group" aria-label="How long sentences get">
            {SENTENCE_STEPS.map((st) => (
              <button key={st.level} type="button" disabled={busy} aria-pressed={sentence === st.level} onClick={() => void saveSentence(st.level)} className={`rounded-xl px-2 py-2 text-left text-xs ring-1 transition ${sentence === st.level ? 'bg-ink text-cream ring-ink' : st.level < sentence ? 'bg-olive-50 ring-olive/30' : 'bg-white ring-ink/10 hover:ring-ink/40'}`} data-testid={`sentence-${st.level}`}>
                <b className="block text-sm">{st.level}</b><span className={sentence === st.level ? 'text-cream/80' : 'text-ink-soft'}>{st.label}</span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-ink-mute">At this step {name} adds: <span lang="es" className="text-ink-soft">{SENTENCE_STEPS[sentence - 1].adds}</span>. For example: <span lang="es" className="text-ink-soft">{SENTENCE_STEPS[sentence - 1].example}</span> </p>
          <ul className="mt-2 grid gap-1 text-xs text-ink-soft sm:grid-cols-3" data-testid="sentence-mix">
            <li className="rounded-lg bg-cream-100 px-2.5 py-1.5"><b className="text-ink">Verbs:</b> {inSentence === 0 ? 'every question is the word on its own' : `about ${inSentence} of 12 questions use the verb inside a sentence`}, on verbs {name} already gets right.</li>
            <li className="rounded-lg bg-cream-100 px-2.5 py-1.5"><b className="text-ink">Growing sentence:</b> each session ends with a sentence built up over {sentence} step{sentence === 1 ? '' : 's'}{sentence >= 4 ? ', two of them in the other tenses' : ''}.</li>
            <li className="rounded-lg bg-cream-100 px-2.5 py-1.5"><b className="text-ink">Grammar:</b> {sentence >= 5 ? 'sentences of any length' : `sentences of up to about ${[6, 8, 10, 13][sentence - 1]} words`}.</li>
          </ul>
          <p className="mt-2 text-xs text-ink-mute">Start low while the words are new, then slide it up.</p>
        </div>
      </Sheet>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p>
          <span className="eyebrow mr-2 !text-[10px]">Level access</span>
          {q.loading && !q.data ? 'Loading…' : floor ? (current === floor ? <>Works at <b data-testid="level-floor">{floor}</b>, and nothing above <b data-testid="level-ceiling">{current}</b> opens</> : <>Works from <b data-testid="level-floor">{floor}</b> {current ? <>up to <b data-testid="level-ceiling">{current}</b></> : <>with <b data-testid="level-ceiling">no ceiling</b></>}</>) : current ? <>Can open work up to <b data-testid="level-ceiling">{current}</b></> : <>No ceiling: <b data-testid="level-ceiling">everything</b> is open</>}
          {q.data?.note ? <span className="text-ink-mute"> · {q.data.note}</span> : null}
        </p>
        {!editing && <button type="button" className="ctrl !py-1.5" onClick={() => { setError(null); setEditing(true); }} data-testid="level-edit"><Icon name="edit" size={14} /> Change</button>}
      </div>
      {editing && (
        <div className="mt-3 grid gap-3 sm:grid-cols-[auto_auto_1fr_auto] sm:items-end">
          <label className="grid gap-1 text-sm font-medium">From
            <select className="input !w-36" value={from} onChange={(e) => setFrom(e.target.value as Cefr | '')} data-testid="level-min-select">
              <option value="">No lowest level</option>
              {CEFR_LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium">Up to
            <select className="input !w-36" value={level} onChange={(e) => setLevel(e.target.value as Cefr | '')} data-testid="level-select">
              <option value="">No ceiling</option>
              {CEFR_LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium">Note (optional)
            <input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} placeholder="e.g. GCSE in June: stay on A2 until then" />
          </label>
          <div className="flex gap-2">
            <button type="button" className="btn-dark !py-2" disabled={busy || !!rangeProblem} onClick={save} data-testid="level-save">{busy ? 'Saving…' : 'Save'}</button>
            <button type="button" className="ctrl" onClick={() => { setEditing(false); setLevel(current ?? ''); setFrom(floor ?? ''); setNote(q.data?.note ?? ''); }}>Cancel</button>
          </div>
          {rangeProblem && <p className="text-sm text-terracotta-dark sm:col-span-4" role="alert" data-testid="level-range-problem">{rangeProblem}</p>}
          <p className="text-xs text-ink-mute sm:col-span-4">With a lowest level, {name} works at their own level kept between “From” and “Up to”: a new student starts at “From”, and their practice, word packs and games start there. With no lowest level, they work at “Up to”. Nothing above “Up to” opens: tenses, verbs and levels above it are hidden. Homework you assign always opens.</p>
          <div className="sm:col-span-4"><ErrorText error={error} /></div>
        </div>
      )}
      {!(q.loading && !q.data) && <ReleaseBlocks name={name} settings={q.data ?? null} busy={busy} onSave={saveRelease} />}
      {!editing && <ErrorText error={error} />}
    </div>
  );
}
