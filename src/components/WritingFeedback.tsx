import { useEffect, useId, useRef, useState } from 'react';
import { AiNote, useStudentAi } from '../lib/studentAi';
import type { WritingNote } from '../../supabase/functions/_shared/tutor';
import { Icon } from './Icon';

// ───────────────────────────────────────────────────────────────
// "Get AI comments first": before a piece of writing goes to Dina, the
// student can ask the AI helper for first comments on it: what works,
// what to work on next, and corrections on their own words. Every press
// is paid for, so the helper is asked only when the button is pressed,
// one call at a time, and never again by itself. The comments are shown
// here and nowhere else: they are not saved and not sent to Dina, and
// they carry no mark, because the mark is hers.
// Nothing is shown at all unless the helper is on for the student
// signed in, so everyone else sees the page as it always was.
// ───────────────────────────────────────────────────────────────

/** The server gives no comments on fewer words than this, so the button waits for them. */
export const WRITING_MIN_WORDS = 3;
/** The server reads no more of a text than this many characters. */
export const WRITING_MAX = 3000;

// The same tidy-up the server does (see `str` in _shared/tutor.ts), so what is counted here is what it will count.
const tidy = (text: string) => (text ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim();

/** The text as it is sent: tidied, and cut to the length the server reads. */
export function textToSend(text: string): string {
  const cut = tidy(text).slice(0, WRITING_MAX);
  // Cut on a whole character: half of an emoji would arrive as a broken sign.
  const last = cut.charCodeAt(cut.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
}

/** Whether the text is longer than the helper reads, so the student can be told its end is left out. */
export const isCutShort = (text: string) => tidy(text).length > WRITING_MAX;

/** The words the helper would read, with one space between them: two texts with the same words are the same piece to it. */
export const asRead = (text: string) => textToSend(text).split(/\s+/).filter(Boolean).join(' ');

/** Whether there is enough written to ask about. The server refuses less, so less is never sent. */
export const enoughToComment = (text: string) => textToSend(text).split(/\s+/).filter(Boolean).length >= WRITING_MIN_WORDS;

export interface WritingComments { praise: string; summary: string; corrections: WritingNote[] }

/**
 * What came back, as the screen can rely on it, or null when there is nothing in it to show. Only these three
 * things are kept, so nothing else that ever comes with an answer (a count, or a mark) can reach the student.
 */
export function commentsFrom(raw: unknown): WritingComments | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const corrections = (Array.isArray(r.corrections) ? r.corrections : [])
    .map((c) => { const o = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>; return { original: s(o.original), better: s(o.better), why: s(o.why) }; })
    .filter((c) => c.original && c.better);
  const praise = s(r.praise), summary = s(r.summary);
  return praise || summary || corrections.length ? { praise, summary, corrections } : null;
}

/** The comments on screen, and the text they were written about. */
type Got = WritingComments & { about: string };

export function WritingFeedback({ text, prompt, level, className = '' }: {
  /** What the student has written so far. */
  text: string;
  /** The task they were set, when there is one. */
  prompt?: string;
  /** Their level (A1 to C2), when the page knows it. */
  level?: string;
  className?: string;
}) {
  const ai = useStudentAi();
  const [busy, setBusy] = useState(false);
  const [got, setGot] = useState<Got | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The state shows the button greyed out a moment after the press; this stops a second tap in that moment.
  const running = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  const shown = useRef<HTMLDivElement>(null);
  const hadFocus = useRef(false);
  const failed = useRef(false);
  const whyId = useId();

  const reading = asRead(text);
  const enough = enoughToComment(text);
  // The comments are about the text as it was when the button was pressed. Typing on never asks again by itself.
  const changed = !!got && got.about !== reading;
  // Comments on exactly these words are already on the screen: asking again would be paid for and say the same.
  const upToDate = !!got && !changed;

  const ask = async () => {
    if (running.current || !ai.available || !enough || upToDate) return;
    running.current = true;
    hadFocus.current = document.activeElement === button.current;
    failed.current = false;
    setBusy(true);
    setError(null);
    try {
      const task = prompt?.trim(), lv = level?.trim();
      const r = commentsFrom(await ai.ask<'writing'>({ kind: 'writing', text: textToSend(text), ...(task ? { prompt: task } : {}), ...(lv ? { level: lv } : {}) }));
      if (!r) throw new Error('The AI helper sent no comments. Press the button to ask again.');
      setGot({ ...r, about: reading });
    } catch (e) {
      // No second try by itself: the message is shown and the button comes back. Earlier comments stay where they are.
      failed.current = true;
      setError((e as Error)?.message || 'The AI helper could not read your text just now. Press the button to ask again.');
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  // The press leaves the keyboard on a button that greys out. When the call is over the keyboard is put on the
  // comments (after a failure, back on the button), unless the student has gone back to their text meanwhile.
  useEffect(() => {
    if (busy || !hadFocus.current) return;
    hadFocus.current = false;
    const at = document.activeElement;
    if (at && at !== document.body && at !== button.current) return;
    (failed.current ? button.current : shown.current ?? button.current)?.focus({ preventScroll: true });
  }, [busy]);

  // Comments the student has already asked for stay on the screen, even if that press was the last one of the month.
  if (!ai.available && !busy && !got) return null;

  const reason = busy ? null : !enough ? 'Write at least three words first.' : upToDate ? 'Change your text to ask again.' : null;
  return (
    <div className={className} data-testid="writing-feedback">
      {ai.available ? (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <button ref={button} type="button" className="btn-soft !py-2.5" onClick={ask} disabled={busy || !enough || upToDate} aria-describedby={reason ? whyId : undefined} data-testid="writing-ai">
              <Icon name="sparkle" size={16} className="text-azul" /> {busy ? 'Reading your text…' : got ? 'Get AI comments again' : 'Get AI comments first'}
            </button>
            {reason && <span id={whyId} className="text-xs text-ink-mute" data-testid="writing-ai-reason">{reason}</span>}
          </div>
          {isCutShort(text) && <p className="mt-1.5 text-xs text-ink-mute" data-testid="writing-ai-long">Your text is long: the AI reads only the first 3,000 letters.</p>}
          {!got && !ai.sample && <p className="mt-1.5 text-xs text-ink-mute">{prompt?.trim() ? 'Your text and the task are' : 'Your text is'} sent to Anthropic’s Claude to write the comments.</p>}
        </>
      ) : got && ai.limit > 0 && ai.used >= ai.limit && (
        <p className="text-xs text-ink-mute" data-testid="writing-ai-spent">That was the last of this month’s AI help.</p>
      )}
      {error && <p role="alert" className="mt-3 rounded-xl bg-terracotta-50 px-3 py-2 text-sm text-terracotta-dark" data-testid="writing-ai-error">{error}</p>}
      {/* Always here once the button is, so a screen reader is already listening when the comments arrive. */}
      <div aria-live="polite">
        {busy && <p className="mt-3 flex items-center gap-2 text-sm text-ink-soft" data-testid="writing-ai-busy"><span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-azul" aria-hidden /> Reading your text. This can take a moment.</p>}
        {got && (
          <div ref={shown} tabIndex={-1} role="group" aria-labelledby={`${whyId}-head`} className="mt-3 grid gap-3 rounded-2xl bg-white p-3 ring-1 ring-azul/25 sm:p-4" data-testid="writing-ai-result">
            <div className="flex items-center gap-2">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-azul text-white" aria-hidden><Icon name="sparkle" size={16} /></span>
              <p id={`${whyId}-head`} className="text-sm font-semibold">First comments from the AI</p>
            </div>
            {changed && <p className="rounded-xl bg-saffron-50 px-3 py-2 text-sm ring-1 ring-saffron/40" data-testid="writing-ai-changed">You have changed your text since these comments were written.</p>}
            {got.praise && (
              <div>
                <p className="eyebrow">What works</p>
                <p className="mt-1 whitespace-pre-line break-words text-sm leading-relaxed" data-testid="writing-ai-praise">{got.praise}</p>
              </div>
            )}
            {got.summary && (
              <div>
                <p className="eyebrow">What to work on</p>
                <p className="mt-1 whitespace-pre-line break-words text-sm leading-relaxed" data-testid="writing-ai-summary">{got.summary}</p>
              </div>
            )}
            {got.corrections.length > 0 ? (
              <div>
                <p className="eyebrow">Corrections on your own words</p>
                <ul className="mt-1 grid gap-2">
                  {got.corrections.map((c, i) => (
                    <li key={i} className="grid gap-0.5 rounded-xl px-3 py-2 text-sm ring-1 ring-ink/10" data-testid="writing-ai-correction">
                      <p className="break-words"><span className="text-xs font-semibold text-ink-soft">You wrote: </span><span lang="es" className="text-terracotta-dark">{c.original}</span></p>
                      <p className="break-words"><span className="text-xs font-semibold text-ink-soft">Better: </span><b lang="es" className="text-olive">{c.better}</b></p>
                      {c.why && <p className="break-words text-xs text-ink-soft">{c.why}</p>}
                    </li>
                  ))}
                </ul>
              </div>
            ) : <p className="text-sm text-ink-soft">It picked out nothing to correct.</p>}
            <div className="grid gap-1">
              <AiNote sample={ai.sample} />
              <p className="text-xs text-ink-mute" data-testid="writing-ai-dina">Dina still marks your work, and her marking is what counts.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
