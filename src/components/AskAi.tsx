import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { motion } from 'motion/react';
import { Icon } from './Icon';
import { usePlatform } from '../lib/platform/context';
import { AiNote, useStudentAi, type StudentAi } from '../lib/studentAi';
import type { TutorResult } from '../../supabase/functions/_shared/tutor';

// ───────────────────────────────────────────────────────────────
// "Ask AI": a small round button on every page of a student's app. It
// opens a helper where the student types a question about Spanish, or
// about what is on the page they are on, and the AI answers. Every
// answer is paid for, so one is asked for only when the student presses
// Send, one at a time, and never again by itself after a failure.
// It is drawn outside <main>, so its own words are never sent as "what
// the page shows". For the teacher, for guests and for a student the
// helper is not on for, nothing is drawn at all.
// ───────────────────────────────────────────────────────────────

export const QUESTION_MAX = 600;
export const CONTEXT_MAX = 1500;
export const HISTORY_PAIRS = 4;

/** One question of this visit and the answer it got. */
export interface AskTurn { q: string; a: string }

/**
 * What the page shows, as it is sent with a question: every run of blank space becomes one space (one line break
 * where the run had one, so the lines of the page stay apart), and the text is cut to `max` characters.
 */
export function pageContext(text: string | null | undefined, max = CONTEXT_MAX): string {
  const tidy = (text ?? '').replace(/\s+/g, (gap) => (/[\n\r]/.test(gap) ? '\n' : ' ')).trim();
  if (tidy.length <= max) return tidy;
  // Cut on a whole character: half of an emoji would arrive as a broken sign.
  const cut = tidy.slice(0, Math.max(0, max));
  const last = cut.charCodeAt(cut.length - 1);
  return (last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut).trimEnd();
}

/** The last few questions and answers, oldest first: what the AI is told of the conversation so far. */
export function recentPairs(turns: AskTurn[], keep = HISTORY_PAIRS): AskTurn[] {
  return keep > 0 ? turns.slice(-keep).map(({ q, a }) => ({ q, a })) : [];
}

// A panel beside the page needs room: a wide window, or a tablet held upright. Anything smaller, a phone on its
// side included, gets the sheet.
const WIDE = '(min-width: 1024px) and (min-height: 520px), (min-width: 640px) and (min-height: 700px)';
function useMatches(query: string) {
  const [on, setOn] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(query).matches === true);
  useEffect(() => {
    const m = window.matchMedia?.(query);
    if (!m) return;
    const check = () => setOn(m.matches);
    check();
    m.addEventListener?.('change', check);
    return () => m.removeEventListener?.('change', check);
  }, [query]);
  return on;
}

export function AskAi({ page }: { page: string }) {
  const ai = useStudentAi();
  const { me } = usePlatform();
  // Another person on the same device starts with an empty helper: nobody is shown someone else's questions.
  return <Helper key={me?.id ?? ''} ai={ai} page={page} />;
}

function Helper({ ai, page }: { ai: StudentAi; page: string }) {
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<AskTurn[]>([]);
  /** The question being answered now, or null when nothing is on its way. */
  const [asking, setAsking] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false); // set at once, so a second Enter cannot start a second paid call before the screen catches up
  const wide = useMatches(WIDE);
  const opener = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const newest = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  const busy = asking !== null;

  // Opening puts the cursor in the box; closing hands it back to the button, unless the student has already put it
  // somewhere on the page. Neither moves the page underneath, so they are exactly where they were.
  useEffect(() => {
    if (open) box.current?.focus({ preventScroll: true });
    else if (wasOpen.current && (!document.activeElement || document.activeElement === document.body)) opener.current?.focus({ preventScroll: true });
    wasOpen.current = open;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const on = (e: globalThis.KeyboardEvent) => {
      // A sheet opened on top of the helper ("Report a problem", or one of the page's own) takes Escape first.
      if (e.key === 'Escape' && !document.querySelector('[role="dialog"][aria-modal="true"]')) setOpen(false);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [open]);

  // The newest question is brought to the top of the list, so its answer is read from the first line. Only the
  // list is scrolled, never the page.
  useEffect(() => {
    const el = log.current;
    if (open && el) el.scrollTop = newest.current ? newest.current.offsetTop - 8 : el.scrollHeight;
  }, [open, turns.length, asking]);

  const send = async () => {
    const question = draft.trim().slice(0, QUESTION_MAX);
    // Each answer costs money: nothing is sent without a question, or while an answer is on its way.
    if (!question || running.current || !ai.available) return;
    running.current = true;
    setAsking(question); setDraft(''); setError(null);
    box.current?.focus({ preventScroll: true }); // pressing Send would otherwise leave the cursor on a button that is now off
    try {
      const context = pageContext(document.getElementById('main')?.innerText);
      // Read as the shared result type: the hook's own return type comes out empty for this kind of help.
      const r = (await ai.ask({ kind: 'ask', question, page, context, history: recentPairs(turns) })) as TutorResult;
      const answer = 'answer' in r ? r.answer.trim() : '';
      if (!answer) throw new Error('The AI helper sent no answer. Press Send to ask again.');
      setTurns((t) => [...t, { q: question, a: answer }]);
    } catch (e) {
      setError((e as Error)?.message || 'The AI helper could not answer just now. Press Send to ask again.');
      // The question goes back in the box, so asking again is one press. It is never sent again by itself.
      setDraft((d) => (d.trim() ? d : question));
    } finally {
      running.current = false;
      setAsking(null);
    }
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends; Shift+Enter makes a new line. Enter that only confirms a word being composed is left alone.
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    // A key held down repeats by itself. That is still one press: without this, a failure that puts the question
    // back in the box would be asked again and again for as long as Enter stayed down.
    if (e.repeat) return;
    void send();
  };
  // What is typed in the helper stays in the helper. Some games answer on a letter, a number or an arrow pressed
  // anywhere in the window, so a typed question would be marked as the student's answers. Escape still gets out.
  const keepKeys = (e: KeyboardEvent<HTMLDivElement>) => { if (e.key !== 'Escape') e.stopPropagation(); };

  // The answer that used up the month's help stays readable until the student closes the panel. After that, and
  // for everyone the helper is not on for, there is nothing here at all.
  const spent = !ai.available;
  if (spent && !(open && (turns.length > 0 || busy))) return null;

  return (
    <>
      {/* Stacked above "Report a problem", which is above the phone's bottom menu: clear of both and of the bottom edge. */}
      {!spent && (
        <button ref={opener} type="button" onClick={() => setOpen((o) => !o)} aria-label="Ask AI" title="Ask AI" aria-haspopup="dialog" aria-expanded={open} data-testid="ask-ai-open"
          className="fixed bottom-[calc(8.5rem+env(safe-area-inset-bottom))] right-3 z-40 inline-flex h-11 w-11 items-center justify-center gap-1.5 rounded-full bg-azul text-sm font-semibold text-white shadow-lift ring-1 ring-white/50 transition hover:brightness-110 active:scale-[0.97] sm:w-auto sm:px-4 lg:bottom-[3.75rem] lg:right-4 print:hidden">
          <Icon name="sparkle" size={18} /> <span className="hidden sm:inline">Ask AI</span>
        </button>
      )}
      {/* On a phone the page behind is dimmed and a tap on it closes the sheet; a drag on it does not move the page. */}
      {open && !wide && <div className="fixed inset-0 z-[45] touch-none bg-ink/40 backdrop-blur-sm print:hidden" onClick={() => setOpen(false)} />}
      {open && (
        <motion.div role="dialog" aria-label="Ask AI" data-testid="ask-ai-panel" onKeyDown={keepKeys}
          className={`fixed z-[45] flex flex-col overflow-hidden bg-cream shadow-lift ring-1 ring-ink/10 print:hidden ${wide
            ? 'bottom-[calc(11.75rem+env(safe-area-inset-bottom))] right-3 max-h-[min(34rem,calc(100dvh-16.25rem-env(safe-area-inset-bottom)))] w-[380px] max-w-[calc(100vw-1.5rem)] rounded-3xl lg:bottom-28 lg:right-4 lg:max-h-[min(34rem,calc(100dvh-8rem))]'
            : 'inset-x-0 bottom-0 mx-auto h-[85dvh] max-h-[85vh] w-full max-w-2xl rounded-t-4xl'}`}
          initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}>
          <div className="flex items-center gap-3 border-b border-ink/5 px-4 pb-3 pt-4">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-azul text-white" aria-hidden><Icon name="sparkle" size={18} /></span>
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-semibold leading-tight">Ask AI</h2>
              <p className="text-xs text-ink-mute" data-testid="ask-ai-used">{ai.sample ? 'Demo sample: no AI is called.' : `${ai.used} of ${ai.limit} used this month`}</p>
            </div>
            <button type="button" className="ctrl !px-2" onClick={() => setOpen(false)} aria-label="Close" data-testid="ask-ai-close"><Icon name="x" size={18} /></button>
          </div>

          <div ref={log} role="log" aria-live="polite" aria-label="Questions and answers" tabIndex={0} className="relative grid min-h-0 flex-1 content-start gap-3 overflow-y-auto overscroll-contain px-4 py-3" data-testid="ask-ai-log">
            {turns.length === 0 && !busy && (
              <div className="text-sm text-ink-soft">
                <p>Ask about Spanish, or about what is on this page.</p>
                {!ai.sample && <p className="mt-2 text-xs text-ink-mute">Your question and the words on this page are sent to Anthropic’s Claude to answer it.</p>}
              </div>
            )}
            {turns.map((t, i) => (
              <div key={i} ref={!busy && i === turns.length - 1 ? newest : undefined} className="grid gap-1.5">
                <Asked text={t.q} />
                <span className="sr-only">The AI answered:</span>
                <p className="max-w-[94%] whitespace-pre-wrap break-words rounded-2xl rounded-bl-md bg-white px-3 py-2 text-[15px] leading-relaxed ring-1 ring-ink/10" data-testid="ask-ai-answer">{t.a}</p>
              </div>
            ))}
            {asking !== null && (
              <div ref={newest} className="grid gap-1.5">
                <Asked text={asking} />
                <p role="status" className="flex items-center gap-2 text-sm text-ink-mute" data-testid="ask-ai-busy"><span className="h-2 w-2 animate-pulse rounded-full bg-azul" aria-hidden /> Thinking…</p>
              </div>
            )}
            {turns.length > 0 && <AiNote sample={ai.sample} />}
          </div>

          {/* The box and Send stay well clear of the bottom edge, where a phone's or a tablet's bars sit. */}
          <div className={`border-t border-ink/5 px-4 pt-3 ${wide ? 'pb-4' : 'pb-[calc(env(safe-area-inset-bottom)+1.5rem)]'}`}>
            {error && <p role="alert" className="mb-2 rounded-xl bg-terracotta-50 px-3 py-2 text-sm text-terracotta-dark" data-testid="ask-ai-error">{error}</p>}
            {spent ? (
              <p className="rounded-xl bg-cream-100 px-3 py-2 text-sm text-ink-soft" data-testid="ask-ai-spent">{ai.limit > 0 && ai.used >= ai.limit ? 'That was the last of this month’s AI help.' : 'The AI helper is not available now.'} What it wrote stays here until you close this.</p>
            ) : (
              <form onSubmit={(e) => { e.preventDefault(); void send(); }}>
                <div className="flex items-end gap-2">
                  <label htmlFor="ask-ai-input" className="sr-only">Your question</label>
                  <textarea id="ask-ai-input" ref={box} className="input max-h-40 min-h-[3.25rem] flex-1 resize-none !px-3.5 !py-2.5" rows={2} maxLength={QUESTION_MAX} enterKeyHint="send" value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={onKey} placeholder="Type your question" data-testid="ask-ai-input" />
                  <button type="submit" className="btn-primary mb-1 !px-4 !py-2.5" disabled={busy || !draft.trim()} data-testid="ask-ai-send"><Icon name="send" size={16} /> {busy ? 'Asking…' : 'Send'}</button>
                </div>
                {(wide || draft.length >= QUESTION_MAX - 100) && (
                  <p className="mt-1.5 flex gap-3 text-[11px] text-ink-mute">
                    {wide && <span>Enter sends. Shift+Enter makes a new line.</span>}
                    {draft.length >= QUESTION_MAX - 100 && <span className="ml-auto tabular-nums">{draft.length} of {QUESTION_MAX} letters</span>}
                  </p>
                )}
              </form>
            )}
          </div>
        </motion.div>
      )}
    </>
  );
}

/** The student's own question, on the right, as in a chat. */
function Asked({ text }: { text: string }) {
  return (
    <>
      <span className="sr-only">You asked:</span>
      <p className="max-w-[88%] justify-self-end whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-azul-50 px-3 py-2 text-sm" data-testid="ask-ai-question">{text}</p>
    </>
  );
}
