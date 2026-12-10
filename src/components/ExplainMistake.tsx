import { useEffect, useRef, useState } from 'react';
import { AiNote, useStudentAi } from '../lib/studentAi';
import { Icon } from './Icon';

// ───────────────────────────────────────────────────────────────
// "Explain why": after a wrong answer, the student can ask the AI
// helper why theirs was not right. Every press is paid for, so the
// helper is asked only when the button is pressed, one call at a time,
// and never again by itself; there is one explanation per mistake.
// Nothing is shown at all unless the helper is on for the student
// signed in, so everyone else sees the feedback as it always was.
// ───────────────────────────────────────────────────────────────

/** What came back, and the mistake it was about. */
interface Got { about: string; answer?: string; error?: string }

export function ExplainMistake({ prompt, expected, given, category, className = '' }: {
  /** The exercise as the student saw it. */
  prompt: string;
  /** The right answer. */
  expected: string;
  /** What the student typed or chose. */
  given: string;
  /** The app's own guess at the kind of slip, when it has one. */
  category?: string;
  className?: string;
}) {
  const ai = useStudentAi();
  const [busy, setBusy] = useState(false);
  const [got, setGot] = useState<Got | null>(null);
  // The state shows the button greyed out a moment after the press; this stops a second tap in that moment.
  const running = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  const shown = useRef<HTMLDivElement>(null);
  const hadFocus = useRef(false);

  const right = expected.trim(), wrote = given.trim();
  // Callers give each mistake its own `key`; if the same component is handed another mistake all the same, what it
  // holds is for the old one and is not shown.
  const mistake = JSON.stringify([prompt, right, wrote]);
  const mine = got?.about === mistake ? got : null;

  const explain = async () => {
    if (running.current || !right || !wrote) return;
    running.current = true;
    hadFocus.current = document.activeElement === button.current;
    setBusy(true);
    setGot(null);
    try {
      // Named as 'ask' | 'explain' because the two share one result shape (an answer in words).
      // "other" is the app saying it has no guess, so it is not passed on as one.
      const r = await ai.ask<'ask' | 'explain'>({ kind: 'explain', prompt: prompt.trim(), expected: right, given: wrote, ...(category && category !== 'other' ? { category } : {}) });
      setGot({ about: mistake, answer: r.answer });
    } catch (e) {
      // No second try by itself: the message is shown and the button comes back.
      setGot({ about: mistake, error: (e as Error).message || 'The AI helper could not explain this one. Please try again.' });
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  // The press leaves the keyboard on a button that greys out and then goes away. When the call is over the keyboard
  // is put on the explanation (after a failure, back on the button), unless the student has moved on meanwhile.
  useEffect(() => {
    if (busy || !hadFocus.current) return;
    hadFocus.current = false;
    const at = document.activeElement;
    if (at && at !== document.body && at !== button.current) return;
    (shown.current ?? button.current)?.focus({ preventScroll: true });
  }, [busy]);

  if (!right || !wrote) return null;
  // What the student has already asked for stays on the screen, even if that press was the last one of the month.
  if (!ai.available && !busy && !mine) return null;

  return (
    <div className={className} data-testid="explain-mistake">
      {/* Always here once the button is, so a screen reader is already listening when the explanation arrives. */}
      <div aria-live="polite">
        {mine?.answer ? (
          <div ref={shown} tabIndex={-1} className="rounded-2xl bg-white/70 p-3 ring-1 ring-ink/10">
            <p className="whitespace-pre-line break-words text-sm leading-relaxed" data-testid="explain-answer">{mine.answer}</p>
            <AiNote sample={ai.sample} className="mt-2" />
          </div>
        ) : (ai.available || busy) && (
          <button ref={button} type="button" className="ctrl" onClick={explain} disabled={busy} data-testid="explain-why"><Icon name="sparkle" size={16} /> {busy ? 'Explaining…' : 'Explain why'}</button>
        )}
      </div>
      {mine?.error && <p role="alert" className="mt-2 text-sm text-terracotta-dark" data-testid="explain-error">{mine.error}</p>}
    </div>
  );
}
