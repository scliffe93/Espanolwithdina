import { useT } from '../../lib/i18n';
import { timeScale, useSupport } from '../../lib/support';
import { AnimatePresence, motion, useAnimationControls } from 'motion/react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../../components/Icon';
import { confetti, haptic, sfx } from '../../lib/fx';
import { navigate } from '../../lib/router';
import { completeLesson, recordAttempt, updateDay, type AttemptInput } from '../../lib/state';
import { useStore } from '../../lib/store';
import type { AppState, ErrorCategory } from '../../types';
import { GAMES, type GameInfo } from './registry';
import { useHomeworkCompletion } from '../../lib/platform/homework';

export interface Hud {
  score: number;
  combo: number;
  lives: number;
  timeLeft: number;
  level: number;
}

export interface LogItem { label: string; correct: boolean; detail?: string; category?: ErrorCategory }

export interface GameApi {
  hud: Hud;
  playing: boolean;
  /** Award points (multiplied by combo) and record a correct answer. */
  hit: (base: number, attempt?: Omit<AttemptInput, 'grade'> | null, log?: LogItem, at?: { x: number; y: number }) => void;
  /** Lose a life and record a mistake. */
  miss: (attempt?: Omit<AttemptInput, 'grade'> | null, log?: LogItem) => void;
  /** Bonus without affecting combo (e.g. tips). */
  bonus: (n: number) => void;
}

function Popup({ text, x, y }: { text: string; x: number; y: number }) {
  return (
    <motion.div className="pointer-events-none fixed z-[70] -translate-x-1/2 font-display text-3xl font-bold text-terracotta drop-shadow-[0_2px_0_white]" style={{ left: x, top: y }} initial={{ opacity: 0, y: 0, scale: 0.6 }} animate={{ opacity: [0, 1, 1, 0], y: -60, scale: 1.1 }} transition={{ duration: 0.9 }}>
      {text}
    </motion.div>
  );
}

/**
 * `onExit`: where the back button and the end-of-game “Back” go instead of the arcade —
 * set when the game is embedded somewhere else (the pitch page), where the arcade and
 * the review screen don't apply.
 */
export function GameShell({ id, duration: baseDuration = 60, lives: startLives = 3, onExit, children }: { id: GameInfo['id']; duration?: number; lives?: number; onExit?: () => void; children: (api: GameApi) => ReactNode }) {
  const info = GAMES.find((g) => g.id === id)!;
  // Learning support "more time": the round lasts half as long again.
  const { support } = useSupport();
  // More time (learning support) may load after the game mounts, so the clock is set again when the round starts.
  const duration = Math.round(baseDuration * timeScale(support));
  const { t } = useT();
  const { state, update } = useStore();
  const [phase, setPhase] = useState<'intro' | 'countdown' | 'play' | 'paused' | 'over'>('intro');
  const [count, setCount] = useState(3);
  const [hud, setHud] = useState<Hud>({ score: 0, combo: 0, lives: startLives, timeLeft: duration, level: 1 });
  const [log, setLog] = useState<LogItem[]>([]);
  const [popups, setPopups] = useState<{ id: number; text: string; x: number; y: number }[]>([]);
  // The miss shake is an animation on the wrapper, never a remount: a key change here would reset the game's own state mid-round.
  const shake = useAnimationControls();
  const [bestCombo, setBestCombo] = useState(0);
  const popId = useRef(0);
  const hudRef = useRef(hud);
  hudRef.current = hud;
  const setH = (h: Hud) => { hudRef.current = h; setHud(h); };
  const record = state.games[id];
  const [newBest, setNewBest] = useState(false);
  const hw = useHomeworkCompletion();
  const logRef = useRef(log);
  logRef.current = log;

  // Saving after every tap made the games stutter (each save redraws the app and writes to storage). Answers are
  // collected and saved together a moment later, and always when the game pauses, ends or is left.
  const pending = useRef<((s: AppState) => AppState)[]>([]);
  const flushTimer = useRef<number>();
  const flush = useCallback(() => {
    window.clearTimeout(flushTimer.current); flushTimer.current = undefined;
    const q = pending.current;
    if (!q.length) return;
    pending.current = [];
    update((s) => q.reduce((acc, f) => f(acc), s));
  }, [update]);
  const queue = (f: (s: AppState) => AppState) => { pending.current.push(f); flushTimer.current ??= window.setTimeout(flush, 1800); };
  useEffect(() => () => flush(), [flush]);

  // countdown
  useEffect(() => {
    if (phase !== 'countdown') return;
    if (count === 0) { setPhase('play'); sfx.coin(); return; }
    sfx.tick();
    const t = setTimeout(() => setCount((c) => c - 1), 650);
    return () => clearTimeout(t);
  }, [phase, count]);

  // clock
  useEffect(() => {
    if (phase !== 'play') return;
    const iv = setInterval(() => setH({ ...hudRef.current, timeLeft: Math.max(0, hudRef.current.timeLeft - 1) }), 1000);
    return () => clearInterval(iv);
  }, [phase]);

  const finish = useCallback(() => {
    flush();
    setPhase('over');
    const h = hudRef.current;
    const prev = state.games[id];
    const best = Math.max(prev?.best ?? 0, h.score);
    const isBest = h.score > 0 && h.score > (prev?.best ?? 0);
    setNewBest(isBest);
    if (isBest) { sfx.win(); confetti({ count: 140 }); haptic([30, 40, 30]); } else sfx.lose();
    update((s) => completeLesson({ ...s, games: { ...s.games, [id]: { best, plays: (prev?.plays ?? 0) + 1, lastAt: Date.now(), bestCombo: Math.max(prev?.bestCombo ?? 0, bestCombo) } } }));
    if (!hw.isHomework) hw.log('game', `${info.title}: ${h.score} points${isBest ? ' (new best)' : ''}`);
    if (hw.isHomework) {
      const l = logRef.current;
      const correct = l.filter((x) => x.correct).length;
      hw.submit({ score: l.length ? correct / l.length : 0, attempts: l.length, correct, summary: `${info.title}: ${h.score} points · ${correct}/${l.length} correct · best streak ${bestCombo}`, items: l.slice(0, 60).map((x) => ({ prompt: `${info.title} (game)`, expected: x.label, given: x.detail ?? x.label, correct: x.correct, ...(x.category ? { category: x.category } : {}) })) });
    }
  }, [id, update, state.games, bestCombo, hw, info.title, flush]);

  useEffect(() => {
    if (phase === 'play' && (hud.timeLeft <= 0 || hud.lives <= 0)) finish();
  }, [phase, hud.timeLeft, hud.lives, finish]);

  // Pause when tab hidden
  useEffect(() => {
    const on = () => { if (document.visibilityState === 'hidden') { flush(); setPhase((p) => (p === 'play' ? 'paused' : p)); } };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, [flush]);

  const pop = (text: string, at?: { x: number; y: number }) => {
    const id2 = ++popId.current;
    const x = at?.x ?? window.innerWidth / 2;
    const y = at?.y ?? window.innerHeight / 3;
    setPopups((p) => [...p, { id: id2, text, x, y }]);
    setTimeout(() => setPopups((p) => p.filter((q) => q.id !== id2)), 950);
  };

  const hit: GameApi['hit'] = (base, attempt, item, at) => {
    const h = hudRef.current;
    const combo = h.combo + 1;
    const mult = 1 + Math.floor(combo / 3);
    const pts = base * mult;
    pop(`+${pts}${mult > 1 ? ` ×${mult}` : ''}`, at);
    if (combo % 5 === 0) { sfx.combo(combo); confetti({ count: 40, x: at?.x, y: at?.y, spread: 0.6 }); } else sfx.correct();
    setBestCombo((b) => Math.max(b, combo));
    setH({ ...h, score: h.score + pts, combo, level: 1 + Math.floor(combo / 4) });
    haptic(10);
    const when = Date.now();
    if (attempt) queue((s) => recordAttempt(s, { ...attempt, grade: 2 }, when));
    else queue((s) => updateDay(s, (d) => ({ ...d, exercisesAttempted: d.exercisesAttempted + 1, exercisesCorrect: d.exercisesCorrect + 1 }), when));
    if (item) setLog((l) => [...l, item]);
  };

  const miss: GameApi['miss'] = (attempt, item) => {
    const h = hudRef.current;
    setH({ ...h, combo: 0, lives: h.lives - 1, level: Math.max(1, h.level - 1) });
    sfx.wrong();
    haptic([40, 30, 40]);
    void shake.start({ x: [0, -10, 10, -6, 6, 0], transition: { duration: 0.35 } });
    const at = Date.now();
    if (attempt) queue((s) => recordAttempt(s, { ...attempt, grade: 0 }, at));
    else queue((s) => updateDay(s, (d) => ({ ...d, exercisesAttempted: d.exercisesAttempted + 1 }), at));
    if (item) setLog((l) => [...l, item]);
  };

  const bonus = (n: number) => setH({ ...hudRef.current, score: hudRef.current.score + n });

  const restart = () => {
    setH({ score: 0, combo: 0, lives: startLives, timeLeft: duration, level: 1 });
    setLog([]);
    setBestCombo(0);
    setCount(3);
    setPhase('countdown');
  };

  const mistakes = log.filter((l) => !l.correct);

  return (
    <div className="mx-auto max-w-3xl">
      {/* Header / HUD */}
      <div className="mb-3 flex items-center gap-3">
        <button className="ctrl !px-2" onClick={() => (phase === 'play' ? setPhase('paused') : onExit ? onExit() : navigate('games'))} aria-label={phase === 'play' ? 'Pause' : onExit ? 'Leave the game' : 'Back to arcade'}>
          <Icon name={phase === 'play' ? 'pause' : 'arrowLeft'} size={18} />
        </button>
        <div className="flex-1">
          <p className="font-display text-xl font-semibold leading-none">{info.title}</p>
          <p className="text-xs text-ink-mute">{info.es}{record ? ` · best ${record.best}` : ''}</p>
        </div>
        {(phase === 'play' || phase === 'paused') && (
          <div className="flex items-center gap-2 text-sm font-bold" aria-live="polite">
            <span className="rounded-full bg-white px-3 py-1.5 shadow-soft tabular-nums">{hud.score}</span>
            {hud.combo >= 2 && <motion.span key={hud.combo} initial={{ scale: 1.6 }} animate={{ scale: 1 }} className="rounded-full bg-saffron px-2.5 py-1.5 tabular-nums">🔥 {hud.combo}</motion.span>}
            <span className="rounded-full bg-white px-2.5 py-1.5 shadow-soft" aria-label={`${hud.lives} lives`}>{'❤️'.repeat(Math.max(0, hud.lives))}{'🤍'.repeat(Math.max(0, startLives - hud.lives))}</span>
          </div>
        )}
      </div>
      {(phase === 'play' || phase === 'paused') && (
        <div className="mb-3 h-2 overflow-hidden rounded-full bg-ink/10" role="progressbar" aria-valuenow={hud.timeLeft} aria-valuemax={duration} aria-label="Time left">
          <motion.div className={`h-full w-full origin-left ${hud.timeLeft <= 10 ? 'bg-terracotta' : 'bg-olive'}`} style={{ willChange: 'transform' }} initial={false} animate={{ scaleX: hud.timeLeft / duration }} transition={{ duration: 1, ease: 'linear' }} />
        </div>
      )}

      <motion.div animate={shake} className="relative">
        {phase === 'play' || phase === 'paused' ? children({ hud, playing: phase === 'play', hit, miss, bonus }) : null}

        <AnimatePresence>
          {phase === 'intro' && (
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className={`relative overflow-hidden rounded-4xl ${info.bg} p-6 text-white shadow-lift sm:p-8`}>
              <motion.span className="absolute -right-6 -top-8 text-[140px] opacity-20" animate={{ rotate: [0, 8, 0] }} transition={{ duration: 4, repeat: Infinity }} aria-hidden>{info.emoji}</motion.span>
              <p className="eyebrow !text-white/80">{t('How to play')}</p>
              <h1 className="mt-1 font-display text-4xl font-semibold">{info.title}</h1>
              <ol className="mt-4 grid gap-2">
                {info.how.map((h, i) => <li key={i} className="flex items-start gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/25 text-sm font-bold">{i + 1}</span><span className="pt-0.5">{h}</span></li>)}
              </ol>
              <p className="mt-4 rounded-2xl bg-black/15 p-3 text-sm"><b>Trains:</b> {info.trains}</p>
              <button className="mt-6 inline-flex items-center gap-2 rounded-full bg-white px-7 py-3.5 text-lg font-bold text-ink shadow-lift transition hover:scale-[1.03] active:scale-95" onClick={() => { setH({ ...hudRef.current, timeLeft: duration }); setCount(3); setPhase('countdown'); }} autoFocus>
                <Icon name="play" size={20} filled /> ¡Vamos!
              </button>
            </motion.div>
          )}
          {phase === 'countdown' && (
            <motion.div className="grid h-80 place-items-center rounded-4xl bg-ink text-white" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <AnimatePresence mode="wait">
                <motion.span key={count} className="font-display text-[120px] font-semibold" initial={{ scale: 2, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.5, opacity: 0 }}>{count || '¡Ya!'}</motion.span>
              </AnimatePresence>
            </motion.div>
          )}
          {phase === 'paused' && (
            <motion.div className="absolute inset-0 z-20 grid place-items-center rounded-4xl bg-ink/80 backdrop-blur" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <div className="text-center text-white">
                <p className="font-display text-4xl font-semibold">Pausa</p>
                <div className="mt-4 flex gap-2">
                  <button className="btn bg-white text-ink" onClick={() => setPhase('play')} autoFocus><Icon name="play" size={18} filled /> {t('Resume')}</button>
                  <button className="btn bg-white/15 text-white" onClick={finish}>{t('End game')}</button>
                </div>
              </div>
            </motion.div>
          )}
          {phase === 'over' && (
            <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="card overflow-hidden">
              <div className={`${info.bg} p-6 text-center text-white`}>
                <p className="eyebrow !text-white/80">{hud.lives <= 0 ? t('Out of lives') : '¡Tiempo!'}</p>
                <motion.p className="font-display text-7xl font-semibold" initial={{ scale: 0.5 }} animate={{ scale: [0.5, 1.15, 1] }}>{hud.score}</motion.p>
                {newBest ? <p className="mt-1 inline-flex rounded-full bg-white px-3 py-1 text-sm font-bold text-ink">🏆 New personal best!</p> : record && <p className="text-sm opacity-90">Best: {record.best}</p>}
              </div>
              <div className="grid grid-cols-3 gap-2 p-5 text-center">
                <div className="rounded-2xl bg-cream-100 p-3"><b className="block text-2xl">{log.filter((l) => l.correct).length}</b><span className="text-xs text-ink-mute">{t('correct')}</span></div>
                <div className="rounded-2xl bg-cream-100 p-3"><b className="block text-2xl">{log.length ? Math.round((log.filter((l) => l.correct).length / log.length) * 100) : 0}%</b><span className="text-xs text-ink-mute">accuracy</span></div>
                <div className="rounded-2xl bg-cream-100 p-3"><b className="block text-2xl">{bestCombo}</b><span className="text-xs text-ink-mute">{t('best streak')}</span></div>
              </div>
              {mistakes.length > 0 && (
                <div className="px-5 pb-2">
                  <p className="eyebrow mb-2">{t('Learn from these')}</p>
                  <ul className="grid gap-1.5">
                    {mistakes.slice(-6).map((m, i) => (
                      <li key={i} className="rounded-xl bg-terracotta-50 px-3 py-2 text-sm"><b>{m.label}</b>{m.detail && <span className="text-ink-soft"> — {m.detail}</span>}</li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs text-ink-mute">Missed verb forms are scheduled in your memory deck automatically.</p>
                </div>
              )}
              <div className="flex flex-wrap gap-2 p-5 pt-3">
                <button className="btn-primary" onClick={restart} autoFocus><Icon name="refresh" size={18} /> {t('Play again')}</button>
                {hw.isHomework && <button className="btn-dark" onClick={hw.backToHomework}><Icon name="check" size={18} /> Homework done</button>}
                {onExit ? <button className="btn-ghost" onClick={onExit}>Back</button> : <button className="btn-ghost" onClick={() => navigate('games')}>{t('Arcade')}</button>}
                {!onExit && mistakes.some((m) => m.category) && <button className="btn-ghost" onClick={() => navigate('review')}>{t('Review')}</button>}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
      {popups.map((p) => <Popup key={p.id} text={p.text} x={p.x} y={p.y} />)}
    </div>
  );
}
