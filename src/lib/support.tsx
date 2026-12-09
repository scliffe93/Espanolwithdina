import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { LearningSupport } from '../types';
import { useStore } from './store';
import { usePlatform, usePlatformQuery } from './platform/context';
import type { StudentSettings } from './platform/types';
import { effectiveSupport } from './supportOptions';
import { looksSpanish, speakParts, stopSpeaking, ttsSupported, type SpeechPart } from './speech';
import { useTtsSpeaking } from '../hooks/useSpeech';
import { Icon } from '../components/Icon';

// Learning support: reading, spelling and timing help that a learner switches on in Settings, or the teacher
// switches on for a student. Screens ask useSupport() what is on. Larger text and the page tint are set here,
// on <html>, so every screen gets them; see index.css.

interface SupportValue {
  /** What applies now: the teacher's switches with the learner's own choices on top. */
  support: LearningSupport;
  /** What the teacher switched on, for a student (undefined otherwise). */
  teacher: LearningSupport | undefined;
  /** Changes one of the learner's own choices. */
  setOwn: <K extends keyof LearningSupport>(key: K, value: LearningSupport[K]) => void;
}

const SupportContext = createContext<SupportValue>({ support: {}, teacher: undefined, setOwn: () => undefined });

/** How much longer timed things last: 1.5 with "more time" on, else 1. */
export function timeScale(s: LearningSupport): number {
  return s.moreTime ? 1.5 : 1;
}

export function useSupport(): SupportValue {
  return useContext(SupportContext);
}

export function SupportProvider({ children }: { children: ReactNode }) {
  const { state, update } = useStore();
  const { me } = usePlatform();
  const isStudent = me?.role === 'student';
  const q = usePlatformQuery<StudentSettings | null>((b) => (isStudent ? b.studentSettings(me!.id) : Promise.resolve(null)), [me?.id, isStudent]);
  const teacher = isStudent ? q.data?.support : undefined;
  const own = state.settings.support;
  const key = JSON.stringify([teacher ?? null, own ?? null]);
  const support = useMemo(() => effectiveSupport(teacher, own), [key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const d = document.documentElement.dataset;
    if (support.easyRead) d.easyRead = 'on'; else delete d.easyRead;
    if (support.tint && support.tint !== 'none') d.tint = support.tint; else delete d.tint;
  }, [support.easyRead, support.tint]);

  const setOwn = useCallback<SupportValue['setOwn']>((k, v) => {
    update((s) => ({ ...s, settings: { ...s.settings, support: { ...(s.settings.support ?? {}), [k]: v } } }));
  }, [update]);

  const value = useMemo(() => ({ support, teacher, setOwn }), [support, teacher, setOwn]);
  return (
    <SupportContext.Provider value={value}>
      {children}
      {support.readAloud && ttsSupported && <ReadingPen />}
    </SupportContext.Provider>
  );
}

/** Splits text into lines and guesses the language of each, for text the app has not marked. */
export function partsOf(text: string, lang?: 'es' | 'en'): SpeechPart[] {
  if (lang) return [{ text, lang }];
  return text.split(/\n+|(?<=[.!?])\s+(?=[A-Z¿¡ÁÉÍÓÚÑ])/).map((t) => t.trim()).filter(Boolean).map((t) => ({ text: t, lang: looksSpanish(t) ? 'es' : 'en' }));
}

/** Reads parts aloud in the learner's Spanish voice (and the device's English voice for English). */
export function useReader() {
  const { state } = useStore();
  const region = state.profile?.region ?? 'spain';
  const rate = state.settings.speechRate;
  return useCallback((parts: SpeechPart[], opts: { auto?: boolean } = {}) => speakParts(parts, { region, rate, auto: opts.auto }), [region, rate]);
}

/**
 * A "Read aloud" button for a question or an instruction. Shown when Read aloud is on (or `always`).
 * With `auto`, new text is also read out by itself when the learner has “Read questions out” on.
 */
export function ReadAloud({ parts, auto, always, className = '', label = 'Read aloud' }: { parts: SpeechPart[]; auto?: boolean; always?: boolean; className?: string; label?: string }) {
  const { support } = useSupport();
  const read = useReader();
  const speaking = useTtsSpeaking();
  const [mine, setMine] = useState(false);
  const text = parts.map((p) => p.text).join(' | ');
  const on = (support.readAloud || support.autoRead || always) && ttsSupported;
  const last = useRef('');
  useEffect(() => {
    if (!auto || !support.autoRead || !ttsSupported || !text || last.current === text) return;
    last.current = text;
    const t = window.setTimeout(() => void read(parts, { auto: true }), 450);
    return () => window.clearTimeout(t);
  }, [text, auto, support.autoRead]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!speaking) setMine(false); }, [speaking]);
  if (!on || !text) return null;
  const playing = mine && speaking;
  return (
    <button
      type="button"
      className={`ctrl !py-1.5 ${className}`}
      onClick={() => { if (playing) { stopSpeaking(); setMine(false); return; } setMine(true); void read(parts); }}
      aria-pressed={playing}
      data-testid="read-aloud"
    >
      <Icon name={playing ? 'pause' : 'volume'} size={15} /> {playing ? 'Stop' : label}
    </button>
  );
}

/**
 * The reading pen: select any text (press and hold on a phone) and a "Read aloud" button appears under it.
 * Text inside an element marked lang="es" is read in Spanish; other text is guessed line by line.
 */
function ReadingPen() {
  const read = useReader();
  const [sel, setSel] = useState<{ parts: SpeechPart[]; x: number; y: number } | null>(null);
  useEffect(() => {
    let t: number | undefined;
    const on = () => {
      window.clearTimeout(t);
      t = window.setTimeout(() => {
        const s = window.getSelection();
        const text = s && s.rangeCount ? s.toString().trim() : '';
        if (!s || !text || text.length > 2000) { setSel(null); return; }
        const node = s.anchorNode;
        const el = node instanceof Element ? node : node?.parentElement;
        if (el?.closest('input, textarea, [contenteditable="true"]')) { setSel(null); return; }
        const marked = el?.closest('[lang]');
        const lang = marked && marked !== document.documentElement ? (marked.getAttribute('lang')?.startsWith('es') ? 'es' : 'en') : undefined;
        const r = s.getRangeAt(0).getBoundingClientRect();
        setSel({ parts: partsOf(text, lang), x: Math.min(window.innerWidth - 80, Math.max(80, r.left + r.width / 2)), y: Math.max(8, Math.min(window.innerHeight - 64, r.bottom + 12)) });
      }, 250);
    };
    document.addEventListener('selectionchange', on);
    return () => { document.removeEventListener('selectionchange', on); window.clearTimeout(t); };
  }, []);
  if (!sel) return null;
  return (
    <button
      type="button"
      className="fixed z-[90] -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white shadow-lift"
      style={{ left: sel.x, top: sel.y }}
      onPointerDown={(e) => e.preventDefault()}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => void read(sel.parts)}
      data-testid="reading-pen"
    >
      <span className="inline-flex items-center gap-1.5"><Icon name="volume" size={15} /> Read aloud</span>
    </button>
  );
}
