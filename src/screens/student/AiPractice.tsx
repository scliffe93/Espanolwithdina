import { motion } from 'motion/react';
import { Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Icon } from '../../components/Icon';
import { Bar, Empty, PageHeader } from '../../components/ui';
import { INTERESTS } from '../../data/profileOptions';
import { haptic, sfx } from '../../lib/fx';
import { MATERIAL_KIND_LABEL, gapVerdict } from '../../lib/material';
import { usePlatform } from '../../lib/platform/context';
import { overallLevel } from '../../lib/platform/level';
import { navigate } from '../../lib/router';
import type { SpeechPart } from '../../lib/speech';
import { useStore } from '../../lib/store';
import { AiNote, useStudentAi } from '../../lib/studentAi';
import { ReadAloud } from '../../lib/support';
import { CEFR_LEVELS, type AppState, type LearnerProfile } from '../../types';
import type { TutorInput } from '../../../supabase/functions/_shared/tutor';
import { cleanOptions, type DraftItem } from '../../../supabase/functions/_shared/worksheet';
import { DemoChip, Loading, StudentNav } from './shared';

// ───────────────────────────────────────────────────────────────
// AI practice (route 'student/practice'): a short set of exercises the
// AI helper writes from the student's own recent mistakes. Every set
// is paid for, so one is made only when the student presses the button
// for it, one at a time, and never again by itself. The set is just for
// the student: nothing is handed in and nothing is recorded. The page
// is listed only for a student the helper is on for.
// ───────────────────────────────────────────────────────────────

export type PracticeInput = Extract<TutorInput, { kind: 'practice' }>;
/** How many mistakes one set is built from (the server takes no more). */
export const MAX_MISTAKES = 12;

const tidy = (t: unknown, max: number) => (typeof t === 'string' ? t : '').replace(/\s+/g, ' ').trim().slice(0, max);
const fold = (t: string) => t.toLowerCase();

/** What the learner is into, as one short line: the interests they ticked, then what they said in their own words. */
function interestsLine(p: LearnerProfile): string {
  const words = [...(p.interests ?? []).map((i) => INTERESTS.find((o) => o.value === i)?.label ?? String(i).replace(/-/g, ' ')), ...(p.likes ?? '').split(/[\n,;]+/)];
  const seen = new Set<string>();
  const line: string[] = [];
  for (const w of words.map((x) => tidy(x, 80))) {
    if (!w || seen.has(fold(w))) continue;
    seen.add(fold(w));
    line.push(w);
  }
  return line.join(', ').slice(0, 300);
}

/**
 * What is sent to the helper for one set, or null when there is nothing to build from. The mistakes are the most
 * recent ones, newest first, each slip once (the same right answer with the same wrong one), twelve at most. What the
 * learner is into and their level go with them when the profile holds them.
 */
export function practiceInput(state: Pick<AppState, 'days' | 'profile'>): PracticeInput | null {
  // Within a day the later mistake is further down the list, so the list is turned round before it is put in order.
  const newest = Object.values(state.days ?? {}).flatMap((d) => d.mistakes ?? []).reverse().sort((a, b) => (b.at || 0) - (a.at || 0));
  const seen = new Set<string>();
  const mistakes: PracticeInput['mistakes'] = [];
  for (const m of newest) {
    const expected = tidy(m.expected, 120), given = tidy(m.given, 120);
    const slip = `${fold(expected)}\n${fold(given)}`;
    if (!expected || seen.has(slip)) continue;
    seen.add(slip);
    // "other" is the app saying it has no guess at the kind of slip, so it is not passed on as one.
    mistakes.push({ expected, given, ...(m.category && m.category !== 'other' ? { category: m.category } : {}) });
    if (mistakes.length >= MAX_MISTAKES) break;
  }
  if (!mistakes.length) return null;
  const p = state.profile;
  const interests = p ? interestsLine(p) : '';
  const level = p && Object.values(p.levels ?? {}).some((l) => CEFR_LEVELS.includes(l)) ? overallLevel(p.levels) : '';
  return { kind: 'practice', mistakes, ...(interests ? { interests } : {}), ...(level ? { level } : {}) };
}

/** An exercise this page can show and judge. */
export type PracticeItem = { kind: 'gap'; prompt: string; answer: string } | { kind: 'choice'; prompt: string; options: string[]; answer: string };

/** The exercises that can be judged here: a gap with its blank and an answer, a choice whose answer is one of its two or more options. The rest are left out. */
export function playable(items: DraftItem[]): PracticeItem[] {
  const out: PracticeItem[] = [];
  for (const it of Array.isArray(items) ? items : []) {
    const prompt = tidy(it?.prompt, 600), answer = tidy(it?.answer, 200);
    if (!prompt || !answer) continue;
    if (it.kind === 'gap') {
      if (/_{2,}/.test(prompt) && answer.split('|').some((a) => a.trim())) out.push({ kind: 'gap', prompt, answer });
    } else if (it.kind === 'choice') {
      const options = cleanOptions(Array.isArray(it.options) ? it.options : []);
      if (options.length >= 2 && options.includes(answer)) out.push({ kind: 'choice', prompt, options, answer });
    }
  }
  return out;
}

/** How one answer went. `accents` is a right word with an accent missing or misplaced; `expected` is the spelling to show. */
export interface Verdict { ok: boolean; accents: boolean; expected: string; given: string }

/** One answer against its exercise. A typed gap is judged as the homework is; a choice is right when it is the answer. */
export function judge(item: PracticeItem, given: string): Verdict {
  if (item.kind === 'gap') return { ...gapVerdict(item.answer, given), given: given.trim() };
  return { ok: given === item.answer, accents: false, expected: item.answer, given };
}

// ── The set being made or worked on ─────────────────────────────
// Kept here and not in the page, because every set is paid for: the page comes and goes as the student moves about
// the app, and leaving it while a set is being made must neither lose the set nor let a second one be asked for.
// It lasts while the app is open and is never saved anywhere.

interface Round {
  /** Whose it is: a set made for one student is never shown to another on the same device. */
  who: string;
  busy: boolean;
  error: string | null;
  /** Which set this is, so a new one starts the page afresh. */
  made: number;
  items: PracticeItem[];
  /** The exercise on the screen. */
  at: number;
  /** One verdict for each exercise answered so far. */
  marks: Verdict[];
  finished: boolean;
}
const IDLE: Round = { who: '', busy: false, error: null, made: 0, items: [], at: 0, marks: [], finished: false };
let round = IDLE;
let sets = 0;
const watching = new Set<() => void>();
const setRound = (next: Round) => { round = next; watching.forEach((w) => w()); };
const watch = (w: () => void) => { watching.add(w); return () => { watching.delete(w); }; };
const current = () => round;
/** Changes the round, if it is still this student's. */
const change = (who: string, next: (r: Round) => Round) => { if (round.who === who) setRound(next(round)); };

export function AiPracticePage() {
  const ai = useStudentAi();
  const { me } = usePlatform();
  const { days, profile } = useStore().state;
  const who = me?.id ?? '';
  const all = useSyncExternalStore(watch, current, current);
  const mine = all.who === who ? all : IDLE;
  const input = useMemo(() => practiceInput({ days, profile }), [days, profile]);
  // Whether the helper is on for this student is asked once when the app opens, and the answer can land a moment
  // after this page does. So "not switched on" is only said after a short wait, not flashed at a student who has it.
  const [waited, setWaited] = useState(false);
  useEffect(() => { const t = window.setTimeout(() => setWaited(true), 1500); return () => window.clearTimeout(t); }, []);

  // The one paid call. It runs from a press on a button and from nowhere else.
  const make = async () => {
    // Read from the round itself, not from this render: a second tap can land before the button is drawn as busy.
    if ((round.busy && round.who === who) || !input || !ai.available) return;
    setRound({ ...(round.who === who ? round : IDLE), who, busy: true, error: null });
    try {
      const r = await ai.ask<'practice'>(input);
      const items = playable(r.items);
      change(who, (now) => (items.length ? { ...now, busy: false, made: ++sets, items, at: 0, marks: [], finished: false } : { ...now, busy: false, error: 'The AI helper did not send any exercises this time. Please try again.' }));
    } catch (e) {
      // No second try by itself: the message is shown and the button comes back.
      change(who, (now) => ({ ...now, busy: false, error: (e as Error).message || 'The AI helper could not make your practice. Please try again.' }));
    }
  };

  const head = (
    <>
      <PageHeader eyebrow="Extra practice" title="AI practice" subtitle="Extra practice made by AI from the mistakes you made recently in the app." right={<DemoChip />} />
      <StudentNav page="practice" />
    </>
  );

  // A set already asked for stays on the screen, even if making it was the last use of the month.
  const hasSet = mine.items.length > 0;
  if (!ai.available && !mine.busy && !hasSet) {
    const spent = ai.limit > 0 && ai.used >= ai.limit;
    return (
      <div>
        {head}
        {!waited ? <Loading what="AI practice" /> : (
          <div data-testid="ai-practice-off">
            <Empty
              icon="sparkle"
              title={spent ? 'No AI help left this month' : 'AI practice is not switched on for you'}
              body={spent ? 'You have used all of this month’s AI help. It starts again next month. Everything else in the app works as usual.' : 'This page is extra practice made by AI, and it is not switched on for your account. Everything else in the app works as usual.'}
              action={<button type="button" className="btn-ghost" onClick={() => navigate('student')}><Icon name="arrowLeft" size={16} /> Back to overview</button>}
            />
          </div>
        )}
      </div>
    );
  }

  const count = input?.mistakes.length ?? 0;
  const uses = !ai.sample && ai.limit > 0 ? ` ${ai.used} of ${ai.limit} used this month.` : '';
  return (
    <div data-testid="ai-practice-page">
      {head}
      {!hasSet && (
        <section className="card p-5" aria-labelledby="ai-practice-about">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-azul text-white" aria-hidden><Icon name="sparkle" size={18} /></span>
            <div className="min-w-0 flex-1">
              <h2 id="ai-practice-about" className="text-lg font-semibold">Practice made from your own mistakes</h2>
              <p className="mt-1 text-ink-soft">The AI writes a short set of new exercises on the things you got wrong recently in the app. It is just for you: it is not homework, and your answers here are not sent to Dina.</p>
              {!ai.sample && <p className="mt-1 text-xs text-ink-mute">To make a set, your recent wrong answers, your level and what you are into are sent to Anthropic’s Claude. Your name is not.</p>}
              <AiNote sample={ai.sample} className="mt-2" />
            </div>
          </div>
          {!input && (
            <div id="ai-practice-why" className="mt-4 rounded-2xl bg-cream-100 p-4" data-testid="ai-practice-empty">
              <p className="font-semibold">Nothing to build from yet</p>
              <p className="mt-1 text-sm text-ink-soft">This practice is made from the answers you get wrong in the app, and none are recorded yet. Do a session in the verb gym, then come back.</p>
              <button type="button" className="btn-soft mt-3 !py-2.5" onClick={() => navigate('verbs')} data-testid="ai-practice-gym">Go to the verb gym <Icon name="arrowRight" size={16} /></button>
            </div>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
            <button type="button" className="btn-primary" onClick={make} disabled={mine.busy || !input} aria-describedby={input ? undefined : 'ai-practice-why'} data-testid="ai-practice-make"><Icon name="sparkle" size={18} /> {mine.busy ? 'Making your practice…' : 'Make my practice'}</button>
            {input && <p className="min-w-0 flex-1 basis-48 text-xs text-ink-mute">Made from your {count === 1 ? 'most recent mistake' : `${count} most recent mistakes`}. Each set is one use of the AI helper.{uses}</p>}
          </div>
        </section>
      )}
      {hasSet && (
        <PracticeRun
          key={`${who}:${mine.made}`}
          round={mine}
          sample={ai.sample}
          onAnswer={(v) => change(who, (now) => (now.marks[now.at] ? now : { ...now, marks: [...now.marks.slice(0, now.at), v] }))}
          onNext={() => change(who, (now) => (!now.marks[now.at] ? now : now.at + 1 < now.items.length ? { ...now, at: now.at + 1 } : { ...now, finished: true }))}
          onRedo={() => change(who, (now) => ({ ...now, at: 0, marks: [], finished: false }))}
          another={ai.available || mine.busy ? (
            // A new set is a new paid call, so it only ever comes from a press on this button.
            <button type="button" className="btn-primary" onClick={make} disabled={mine.busy || !input} data-testid="ai-practice-again"><Icon name="sparkle" size={18} /> {mine.busy ? 'Making your practice…' : 'Make another set'}</button>
          ) : null}
          note={ai.available || mine.busy ? `A new set is one more use of the AI helper.${uses}` : ai.limit > 0 && ai.used >= ai.limit ? 'You have used all of this month’s AI help, so a new set has to wait until next month.' : ''}
        />
      )}
      {/* Always here, so a screen reader is already listening when the making starts. */}
      <p role="status" className={mine.busy ? 'mt-3 text-sm text-ink-soft' : ''} data-testid="ai-practice-busy">{mine.busy ? 'Making your practice. This can take up to a minute.' : ''}</p>
      {mine.error && !mine.busy && <p role="alert" className="mt-3 rounded-2xl bg-terracotta-50 px-4 py-3 text-sm text-terracotta-dark" data-testid="ai-practice-error">{mine.error}</p>}
    </div>
  );
}

/** The sentence with its blank drawn as a line; once answered, the right words stand in it. */
function Sentence({ text, fill }: { text: string; fill?: string }) {
  const parts = text.split(/_{2,}/);
  return (
    <p lang="es" className="font-display text-2xl font-semibold leading-snug">
      {parts.map((part, k) => (
        <Fragment key={k}>
          {k > 0 && <span className="mx-1 inline-block min-w-[5ch] border-b-2 border-dashed border-ink/40 px-1 text-center text-terracotta">{fill ?? <><span className="sr-only" lang="en">blank</span>{' '}</>}</span>}
          {part}
        </Fragment>
      ))}
    </p>
  );
}

/** What "Read aloud" says for one exercise: the instruction in English, the Spanish in the Spanish voice. */
function practiceParts(item: PracticeItem): SpeechPart[] {
  const en = (text: string): SpeechPart => ({ text, lang: 'en' });
  const es = (text: string): SpeechPart => ({ text, lang: 'es' });
  const sentence = es(item.prompt.replace(/_{2,}/g, ' … '));
  return item.kind === 'gap' ? [en('Fill the gap.'), sentence] : [sentence, en('The choices are:'), es(item.options.join(', '))];
}

/** One set, an exercise at a time, then the result. Where the student has got to is kept by the page's round. */
function PracticeRun({ round: r, sample, onAnswer, onNext, onRedo, another, note }: {
  round: Round;
  sample: boolean;
  onAnswer: (v: Verdict) => void;
  onNext: () => void;
  onRedo: () => void;
  /** The button that asks for a new set, when one can be asked for. */
  another: ReactNode;
  /** The line under the buttons at the end: what a new set costs, or why there cannot be one. */
  note: string;
}) {
  const [typed, setTyped] = useState('');
  const shown = useRef<HTMLElement>(null);
  const item = r.items[r.at];
  const verdict = r.marks[r.at] ?? null;

  // The press that brought this exercise (or the result) up was on a button that has now gone, which leaves the
  // keyboard nowhere. It is put on what has just appeared, unless the student has already moved somewhere else.
  useEffect(() => {
    const at = document.activeElement;
    if (at && at !== document.body) return;
    shown.current?.focus({ preventScroll: true });
  }, [r.at, r.finished]);

  const answer = (given: string) => {
    if (verdict) return;
    const v = judge(item, given);
    if (v.ok) sfx.correct(); else { sfx.wrong(); haptic([30, 30, 30]); }
    onAnswer(v);
  };
  const next = () => { setTyped(''); onNext(); };

  if (r.finished) {
    const right = r.marks.filter((m) => m.ok).length;
    const missed = r.items.map((it, k) => ({ it, k, v: r.marks[k] })).filter((x) => x.v && !x.v.ok);
    return (
      <motion.section ref={shown} tabIndex={-1} initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} className="card p-6 sm:p-8" aria-label="Your result" data-testid="ai-practice-done">
        <div className="flex flex-col items-center gap-2 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-olive text-white" aria-hidden><Icon name="check" size={28} /></span>
          <h2 className="font-display text-2xl font-semibold" data-testid="ai-practice-score">{right} of {r.items.length} right</h2>
          <p className="max-w-md text-ink-soft">This practice was just for you. Nothing was handed in.</p>
        </div>
        {missed.length > 0 && (
          <div className="mt-4 rounded-2xl bg-white/70 p-3 ring-1 ring-ink/5">
            <p className="eyebrow">To look at again</p>
            <ol className="mt-2 grid gap-1 text-sm">
              {missed.map(({ it, k, v }) => <li key={k} className="rounded-lg bg-terracotta-50 px-2.5 py-1.5"><span lang="es" className="text-ink-soft">{it.prompt}</span> <span lang="es" className="font-semibold text-terracotta-dark">{v.given || '—'}</span><span lang="es" className="text-ink-soft"> → <b className="text-ink">{v.expected}</b></span></li>)}
            </ol>
            <AiNote sample={sample} className="mt-2" />
          </div>
        )}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {another}
          {/* Going through the same set again costs nothing, so it is always offered. */}
          <button type="button" className="btn-soft" onClick={() => { setTyped(''); onRedo(); }} disabled={r.busy} data-testid="ai-practice-redo"><Icon name="refresh" size={16} /> Try this set again</button>
          <button type="button" className="btn-ghost" onClick={() => navigate('student')}><Icon name="arrowLeft" size={16} /> Back to overview</button>
        </div>
        {note && <p className="mt-3 text-center text-xs text-ink-mute">{note}</p>}
      </motion.section>
    );
  }

  return (
    <section ref={shown} tabIndex={-1} className="card p-5" aria-label={`Exercise ${r.at + 1} of ${r.items.length}`} data-testid="ai-practice-item">
      <div className="flex items-center justify-between gap-3">
        <p className="eyebrow">{r.at + 1}/{r.items.length} · {MATERIAL_KIND_LABEL[item.kind]}</p>
        <div className="w-32"><Bar value={(r.at + (verdict ? 1 : 0)) / r.items.length} /></div>
      </div>
      <ReadAloud key={r.at} parts={practiceParts(item)} auto={!verdict} className="mt-2" />
      <div className="mt-4">
        {item.kind === 'gap' ? (
          <div>
            <p className="text-sm text-ink-mute">Type the missing word or words.</p>
            <div className="mt-1"><Sentence text={item.prompt} fill={verdict?.expected} /></div>
            <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (typed.trim()) answer(typed); }}>
              <input lang="es" className="input min-w-0 flex-1 text-lg" value={verdict ? verdict.given : typed} onChange={(e) => setTyped(e.target.value)} disabled={!!verdict} autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} placeholder="Your answer" aria-label="Your answer" data-testid="ai-practice-typed" />
              <button type="submit" className="btn-primary" disabled={!!verdict || !typed.trim()} data-testid="ai-practice-check">Check</button>
            </form>
          </div>
        ) : (
          <div>
            <Sentence text={item.prompt} fill={verdict?.expected} />
            <div className="mt-4 grid gap-2 sm:grid-cols-2" role="group" aria-label="Choose the answer">
              {item.options.map((o) => <button key={o} type="button" lang="es" className={`rounded-2xl px-4 py-3 text-left text-lg font-medium ring-1 transition ${verdict ? (o === item.answer ? 'bg-olive-50 ring-olive' : o === verdict.given ? 'bg-terracotta-50 ring-terracotta' : 'ring-ink/10 opacity-60') : 'bg-white ring-ink/10 hover:ring-ink/40'}`} disabled={!!verdict} onClick={() => answer(o)} data-testid="ai-practice-option">{o}</button>)}
            </div>
          </div>
        )}
      </div>
      <div className={verdict ? `mt-4 rounded-2xl p-4 ${verdict.ok ? 'bg-olive-50' : 'bg-terracotta-50'}` : ''}>
        {/* Always here, so a screen reader is already listening when the verdict arrives. */}
        <p aria-live="polite" className="font-semibold" data-testid="ai-practice-feedback">
          {verdict && (verdict.ok
            ? <>Right.{verdict.accents && <> Mind the accent: <span lang="es" className="font-display text-lg" data-testid="ai-practice-accent">{verdict.expected}</span></>}</>
            : <>Not quite. The answer is: <span lang="es" className="font-display text-lg">{verdict.expected}</span></>)}
        </p>
        {verdict && <button type="button" className="btn-dark mt-3" onClick={next} autoFocus data-testid="ai-practice-next">{r.at + 1 < r.items.length ? 'Next' : 'See my result'} <Icon name="arrowRight" size={16} /></button>}
      </div>
      <AiNote sample={sample} className="mt-4" />
    </section>
  );
}
