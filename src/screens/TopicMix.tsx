import { Pic } from '../components/WordPic';
import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../components/Icon';
import { Bar } from '../components/ui';
import { PICTURE_TOPIC_BY_ID } from '../data/wordBank';
import { vocabForm } from '../data/vocab';
import { useSay } from '../hooks/useSpeech';
import { speakable } from '../lib/speech';
import { sfx } from '../lib/fx';
import { navigate } from '../lib/router';
import { useStore } from '../lib/store';
import { usePlatform } from '../lib/platform/context';
import { MIX_PAIRS, mixWords, pickSentences, tilesOf, writingCheck, type MixPair, type MixSentence } from '../lib/topicMix';

// ───────────────────────────────────────────────────────────────
// Level 2 of the picture word bank: two topics together. #/words/mix-<pair> has three parts: choose the right
// sentence for two pictures, build sentences from their words, then write your own (and send it to Dina).
// ───────────────────────────────────────────────────────────────

const QUESTIONS = 8, BUILDS = 5;
type Part = 'choose' | 'build' | 'write';
const PARTS: { id: Part; label: string; icon: 'check' | 'plus' | 'edit' }[] = [
  { id: 'choose', label: 'Choose', icon: 'check' },
  { id: 'build', label: 'Build', icon: 'plus' },
  { id: 'write', label: 'Write', icon: 'edit' },
];

/** The cards on the topic list: two topics side by side. */
export function MixList() {
  return (
    <section className="mt-8" data-testid="mix-list" aria-labelledby="mix-title">
      <p className="eyebrow">Level 2</p>
      <h2 id="mix-title" className="font-display text-2xl font-semibold">Mix two topics</h2>
      <p className="mt-1 text-sm text-ink-soft">Put words from two topics together: choose the right sentence, build it, then write your own.</p>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {MIX_PAIRS.map((p) => {
          const a = PICTURE_TOPIC_BY_ID[p.a], b = PICTURE_TOPIC_BY_ID[p.b];
          return (
            <li key={p.id} className="min-w-0">
              <button type="button" className="card flex h-full w-full items-center gap-3 p-4 text-left transition hover:shadow-lift" onClick={() => navigate(`words/mix-${p.id}`)} data-testid="mix-card" data-pair={p.id}>
                <span className="flex shrink-0 items-center text-4xl leading-none" aria-hidden>{a?.pic}<span className="mx-1 text-xl text-ink-mute">+</span>{b?.pic}</span>
                <span className="min-w-0">
                  <span className="block font-semibold leading-tight">{p.title}</span>
                  <span className="block text-sm text-ink-soft" lang="es">{p.es}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function MixPage({ pair }: { pair: MixPair }) {
  const [part, setPart] = useState<Part>('choose');
  const a = PICTURE_TOPIC_BY_ID[pair.a], b = PICTURE_TOPIC_BY_ID[pair.b];
  return (
    <div data-testid="mix" data-pair={pair.id} data-part={part}>
      <button type="button" className="ctrl min-h-[44px]" onClick={() => navigate('words')}><Icon name="arrowLeft" size={16} /> All topics</button>
      <div className="mt-4 flex items-center gap-4">
        <span className="flex shrink-0 items-center text-5xl leading-none" aria-hidden>{a?.pic}<span className="mx-1 text-2xl text-ink-mute">+</span>{b?.pic}</span>
        <div className="min-w-0">
          <p className="eyebrow">Level 2 · Mix two topics</p>
          <h1 className="font-display text-3xl font-semibold leading-tight">{pair.title}</h1>
          <p className="text-ink-soft" lang="es">{pair.es}</p>
        </div>
      </div>
      <p className="mt-3 rounded-2xl bg-azul-50 p-3 text-sm" data-testid="mix-skill"><Icon name="sparkle" size={14} className="mr-1 inline" /> {pair.skill}</p>
      <div className="mt-4 grid grid-cols-3 gap-2" role="tablist" aria-label="Parts">
        {PARTS.map((p, i) => (
          <button key={p.id} type="button" role="tab" aria-selected={part === p.id} className={`flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl px-2 text-sm font-semibold ring-1 ${part === p.id ? 'bg-ink text-white ring-ink' : 'bg-white ring-ink/10'}`} onClick={() => setPart(p.id)} data-testid={`mix-tab-${p.id}`}>
            <span className="text-xs opacity-70">{i + 1}</span> <Icon name={p.icon} size={16} /> {p.label}
          </button>
        ))}
      </div>
      <div className="mt-4">
        {part === 'choose' && <Choose key={`c-${pair.id}`} pair={pair} onDone={() => setPart('build')} />}
        {part === 'build' && <Build key={`b-${pair.id}`} pair={pair} onDone={() => setPart('write')} />}
        {part === 'write' && <Write key={`w-${pair.id}`} pair={pair} />}
      </div>
    </div>
  );
}

function usePicked(pair: MixPair, count: number, run: number) {
  const { state } = useStore();
  const region = state.profile?.region ?? 'spain';
  return useMemo(() => pickSentences(pair, region, count), [pair, region, count, run]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** The two pictures a sentence is about, big, with the English under them. */
function Pictures({ s }: { s: MixSentence }) {
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <div className="flex items-center gap-3 text-7xl leading-none" data-testid="mix-pics">
        <Pic pic={s.a.pic!} en={s.a.en} className="" /><span className="text-3xl text-ink-mute" aria-hidden>+</span><Pic pic={s.b.pic!} en={s.b.en} className="" />
      </div>
      <p className="text-sm text-ink-soft" data-testid="mix-en">{s.en}</p>
    </div>
  );
}

function Finished({ score, total, label, onAgain, onNext, next }: { score: number; total: number; label: string; onAgain: () => void; onNext?: () => void; next?: string }) {
  return (
    <div className="card p-5 text-center" data-testid="mix-finished">
      <p className="text-5xl" aria-hidden>{score === total ? '🎉' : score >= total / 2 ? '👏' : '💪'}</p>
      <p className="mt-2 font-display text-2xl font-semibold">{score} of {total} {label}</p>
      <div className="mt-4 flex flex-col justify-center gap-2 sm:flex-row">
        <button type="button" className="btn-ghost min-h-[48px]" onClick={onAgain} data-testid="mix-again"><Icon name="refresh" size={16} /> Again</button>
        {onNext && <button type="button" className="btn-primary min-h-[48px]" onClick={onNext} data-testid="mix-next-part">{next} <Icon name="arrowRight" size={16} /></button>}
      </div>
    </div>
  );
}

// ── 1. Choose the right sentence ──
function Choose({ pair, onDone }: { pair: MixPair; onDone: () => void }) {
  const say = useSay();
  const [run, setRun] = useState(0);
  const list = usePicked(pair, QUESTIONS, run);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const s = list[i];
  const options = useMemo(() => (s ? [s.es, ...s.wrong.slice(0, 3)].map((o) => ({ o, k: Math.random() })).sort((x, y) => x.k - y.k).map((x) => x.o) : []), [s]);
  if (!s) return <Finished score={score} total={list.length} label="right" onAgain={() => { setRun((r) => r + 1); setI(0); setScore(0); setPicked(null); }} onNext={onDone} next="Build sentences" />;
  const pick = (o: string) => {
    if (picked) return;
    setPicked(o);
    if (o === s.es) { setScore((n) => n + 1); sfx.correct(); } else sfx.wrong();
    void say(speakable(s.es));
  };
  return (
    <div className="card p-5" data-testid="mix-choose">
      <Bar value={i / list.length} />
      <p className="mt-3 text-center text-sm font-semibold text-ink-soft">Which sentence is right?</p>
      <div className="mt-3"><Pictures s={s} /></div>
      <ul className="mt-4 grid gap-2">
        {options.map((o) => {
          const st = !picked ? '' : o === s.es ? 'bg-olive-50 ring-olive' : o === picked ? 'bg-terracotta-50 ring-terracotta' : 'opacity-60';
          return (
            <li key={o}>
              <button type="button" lang="es" className={`flex min-h-[52px] w-full items-center justify-between gap-2 rounded-2xl bg-white px-4 text-left text-lg ring-1 ring-ink/10 ${st}`} onClick={() => pick(o)} disabled={!!picked} data-testid="mix-option" data-right={o === s.es ? '1' : undefined}>
                {o}{picked && o === s.es && <Icon name="check" size={18} />}{picked && o === picked && o !== s.es && <Icon name="x" size={18} />}
              </button>
            </li>
          );
        })}
      </ul>
      {picked && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2" role="status">
          <p className="text-sm font-semibold" data-testid="mix-verdict">{picked === s.es ? '¡Muy bien!' : <>It’s <span lang="es">{s.es}</span></>}</p>
          <button type="button" className="btn-primary min-h-[48px]" onClick={() => { setI((n) => n + 1); setPicked(null); }} data-testid="mix-next">Next <Icon name="arrowRight" size={16} /></button>
        </div>
      )}
    </div>
  );
}

// ── 2. Build the sentence from its words ──
function Build({ pair, onDone }: { pair: MixPair; onDone: () => void }) {
  const say = useSay();
  const [run, setRun] = useState(0);
  const list = usePicked(pair, BUILDS, run);
  const [i, setI] = useState(0);
  const [placed, setPlaced] = useState<number[]>([]);
  const [checked, setChecked] = useState<boolean | null>(null);
  const [score, setScore] = useState(0);
  const s = list[i];
  const tiles = useMemo(() => (s ? tilesOf(s.es).map((t, k) => ({ t, k, r: Math.random() })).sort((x, y) => x.r - y.r) : []), [s]);
  if (!s) return <Finished score={score} total={list.length} label="built right" onAgain={() => { setRun((r) => r + 1); setI(0); setScore(0); setPlaced([]); setChecked(null); }} onNext={onDone} next="Write your own" />;
  const tileText = (k: number) => tiles.find((x) => x.k === k)?.t ?? '';
  const built = placed.map(tileText).join(' ');
  const next = () => { setPlaced([]); setChecked(null); setI((n) => n + 1); };
  const check = () => {
    const ok = built === s.es;
    setChecked(ok);
    if (ok) { setScore((n) => n + 1); sfx.correct(); } else sfx.wrong();
    void say(speakable(s.es));
  };
  return (
    <div className="card p-5" data-testid="mix-build" data-answer={s.es}>
      <Bar value={i / list.length} />
      <p className="mt-3 text-center text-sm font-semibold text-ink-soft">Tap the words in order to make the sentence.</p>
      <div className="mt-3"><Pictures s={s} /></div>
      <div className="mt-4 flex min-h-[60px] flex-wrap items-center gap-2 rounded-2xl bg-cream-100 p-3" data-testid="mix-built" aria-label="Your sentence" lang="es">
        {placed.length === 0 && <span className="text-sm text-ink-mute">Your sentence goes here</span>}
        {placed.map((k) => <button key={k} type="button" className="rounded-xl bg-white px-3 py-2 text-lg font-semibold ring-1 ring-ink/10" onClick={() => checked === null && setPlaced((p) => p.filter((x) => x !== k))}>{tileText(k)}</button>)}
      </div>
      <div className="mt-3 flex flex-wrap gap-2" lang="es">
        {tiles.filter((x) => !placed.includes(x.k)).map((x) => <button key={x.k} type="button" className="min-h-[48px] rounded-xl bg-white px-3 text-lg ring-1 ring-ink/15 hover:ring-ink/40" onClick={() => checked === null && setPlaced((p) => [...p, x.k])} data-testid="mix-tile">{x.t}</button>)}
      </div>
      {checked === null
        ? <button type="button" className="btn-primary mt-4 min-h-[48px] w-full" disabled={placed.length < tiles.length} onClick={check} data-testid="mix-check">Check</button>
        : (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2" role="status">
            <p className="text-sm font-semibold" data-testid="mix-verdict">{checked ? '¡Perfecto!' : <>It’s <span lang="es">{s.es}</span></>}</p>
            <button type="button" className="btn-primary min-h-[48px]" onClick={next} data-testid="mix-next">Next <Icon name="arrowRight" size={16} /></button>
          </div>
        )}
    </div>
  );
}

// ── 3. Write your own, with the words of both topics to hand ──
function Write({ pair }: { pair: MixPair }) {
  const { state } = useStore();
  const region = state.profile?.region ?? 'spain';
  const { backend, me } = usePlatform();
  const say = useSay();
  const draftKey = `lwd-mix-${pair.id}`;
  const [text, setText] = useState(() => { try { return localStorage.getItem(draftKey) ?? ''; } catch { return ''; } });
  const [checked, setChecked] = useState(false);
  const [sent, setSent] = useState<'no' | 'sending' | 'yes'>('no');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { try { localStorage.setItem(draftKey, text); } catch { /* ignore */ } }, [text, draftKey]);
  const example = usePicked(pair, 1, 0)[0];
  const words = [...mixWords(pair, 'a'), ...mixWords(pair, 'b')];
  const c = writingCheck(pair, region, text);
  const a = PICTURE_TOPIC_BY_ID[pair.a], b = PICTURE_TOPIC_BY_ID[pair.b];
  const send = async () => {
    if (!backend) return;
    setSent('sending'); setError(null);
    try { await backend.sendWriting({ title: `Picture words · ${pair.title}`, prompt: `${pair.write.es} (${pair.write.en})`, text }); setSent('yes'); try { localStorage.removeItem(draftKey); } catch { /* ignore */ } }
    catch (e) { setSent('no'); setError(e instanceof Error ? e.message : 'Could not send it. Try again.'); }
  };
  return (
    <div className="card p-5" data-testid="mix-write">
      <p className="font-display text-xl font-semibold" lang="es">{pair.write.es}</p>
      <p className="text-sm text-ink-soft">{pair.write.en} Write two or three sentences with words from both topics.</p>
      {example && <p className="mt-2 rounded-xl bg-olive-50 px-3 py-2 text-sm">For example: <b lang="es">{example.es}</b></p>}
      <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Words you can use" lang="es">
        {words.map((v) => <li key={v.id}><button type="button" className="rounded-full bg-white px-2.5 py-1 text-sm ring-1 ring-ink/10" onClick={() => void say(speakable(vocabForm(v, region)))}><Pic pic={v.pic!} en={v.en} className="align-[-0.15em]" decorative /> {vocabForm(v, region)}</button></li>)}
      </ul>
      <textarea className="input mt-3 min-h-[140px] text-lg" lang="es" value={text} onChange={(e) => { setText(e.target.value); setChecked(false); }} placeholder={example?.es ?? ''} data-testid="mix-text" aria-label="Your sentences" />
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn-ghost min-h-[48px]" disabled={!text.trim()} onClick={() => setChecked(true)} data-testid="mix-write-check"><Icon name="check" size={16} /> Check my words</button>
        {me?.role === 'student' && backend && <button type="button" className="btn-primary min-h-[48px]" disabled={c.words < 5 || sent !== 'no'} onClick={send} data-testid="mix-send"><Icon name="send" size={16} /> {sent === 'yes' ? 'Sent to Dina' : sent === 'sending' ? 'Sending…' : 'Send to Dina to mark'}</button>}
      </div>
      {checked && (
        <div className="mt-3 grid gap-1 rounded-2xl bg-cream-100 p-3 text-sm" role="status" data-testid="mix-write-result">
          <p><b>{c.sentences}</b> {c.sentences === 1 ? 'sentence' : 'sentences'} · <b>{c.words}</b> words</p>
          <p>{a?.pic} {a?.title}: {c.fromA.length ? <span lang="es">{c.fromA.map((v) => vocabForm(v, region)).join(', ')}</span> : <span className="text-terracotta-dark">none yet</span>}</p>
          <p>{b?.pic} {b?.title}: {c.fromB.length ? <span lang="es">{c.fromB.map((v) => vocabForm(v, region)).join(', ')}</span> : <span className="text-terracotta-dark">none yet</span>}</p>
          <p className="font-semibold">{c.fromA.length && c.fromB.length && c.sentences >= 2 ? '¡Muy bien! You used both topics.' : 'Try to use a word from each topic in two or three sentences.'}</p>
        </div>
      )}
      {sent === 'yes' && <p className="mt-2 text-sm font-semibold text-olive" role="status" data-testid="mix-sent">Sent. Dina will mark it, and you’ll see it in your homework.</p>}
      {error && <p className="mt-2 text-sm text-terracotta-dark" role="alert">{error}</p>}
    </div>
  );
}
