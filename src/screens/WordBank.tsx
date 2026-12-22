import { Pic } from '../components/WordPic';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { Bar, PageHeader } from '../components/ui';
import { SpellingDiff } from '../components/SpellingDiff';
import { EndingNudge, caretToEnd, useEndingCheck } from '../components/EndingCheck';
import { PICTURE_TOPICS, PICTURE_TOPIC_BY_ID, type PictureTopic } from '../data/wordBank';
import { VOCAB_BY_ID, vocabForm, vocabKey, type VocabItem } from '../data/vocab';
import { useSay } from '../hooks/useSpeech';
import { speakable, ttsSupported, type SpeechPart } from '../lib/speech';
import { ReadAloud, useSupport } from '../lib/support';
import { checkAnswer, kindSlip } from '../lib/answer';
import { addToDeck, completeLesson, recordAttempt } from '../lib/state';
import { useStore } from '../lib/store';
import { navigate } from '../lib/router';
import { sfx } from '../lib/fx';
import { useHomeworkCompletion } from '../lib/platform/homework';
import { answerOf, articleGender, bareWord, buildWordQuiz, mainForm, splitArticle, type PicOption, type WordKind, type WordQuestion } from '../lib/wordQuiz';
import type { Grade } from '../lib/srs';
import { TeacherWordsBar } from './WordRequests';
import { MixList, MixPage } from './TopicMix';
import { MIX_PAIR_BY_ID } from '../lib/topicMix';

// ───────────────────────────────────────────────────────────────
// Picture word bank: everyday words by topic, each with a big picture, and practice built on the pictures.
// #/words lists the topics; #/words/<topic> shows one topic's words and its practice.
// For every learner, and especially for those with a strong visual memory who find reading, spelling and holding
// sounds in mind harder: few words on screen, big pictures, everything can be heard, and colour is never the only cue
// (the article itself is always written).
// ───────────────────────────────────────────────────────────────

/** Article colours: fixed, not the city theme, so the key "blue / red" is always true. */
const GENDER_TEXT = { m: 'text-blue-700', f: 'text-red-700' } as const;

/** A Spanish form with its article marked by gender: "el" / "los" in blue, "la" / "las" in red. */
export function GenderWord({ form, className = '' }: { form: string; className?: string }) {
  const parts = form.split(/\s+\/\s+/);
  return (
    <span lang="es" className={className}>
      {parts.map((p, k) => {
        const { article, rest } = splitArticle(p);
        const g = articleGender(article);
        return (
          <span key={k}>
            {k > 0 && <span className="text-ink-mute"> / </span>}
            {article && g ? <><span className={`font-bold ${GENDER_TEXT[g]}`} data-gender={g}>{article}</span> </> : null}
            {rest}
          </span>
        );
      })}
    </span>
  );
}

/** A word's picture, named for screen readers by its English meaning. */
function GenderKey() {
  return (
    <p className="mt-3 text-sm text-ink-soft" data-testid="gender-key">
      <b className={GENDER_TEXT.m} lang="es">el</b> = masculine (blue) · <b className={GENDER_TEXT.f} lang="es">la</b> = feminine (red)
    </p>
  );
}

/** Says a word straight after the question appears (for the listening question). */
function AutoSay({ text }: { text: string }) {
  const say = useSay();
  useEffect(() => { const t = window.setTimeout(() => void say(text), 300); return () => window.clearTimeout(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

const topicItems = (t: PictureTopic): VocabItem[] => t.ids.map((id) => VOCAB_BY_ID[id]).filter((v): v is VocabItem => !!v && !!v.pic);

export function WordBank({ id }: { id?: string }) {
  const pair = id?.startsWith('mix-') ? MIX_PAIR_BY_ID[id.slice(4)] : undefined;
  if (pair) return <MixPage pair={pair} />;
  const topic = id ? PICTURE_TOPIC_BY_ID[id] : undefined;
  if (topic) return <TopicPage topic={topic} />;
  return <TopicList unknown={!!id} />;
}

// ─────────────────────────── Topic list ───────────────────────────

function TopicList({ unknown }: { unknown?: boolean }) {
  const { state } = useStore();
  return (
    <div data-testid="wordbank" data-view="list">
      <PageHeader eyebrow="Palabras" title="Picture word bank" subtitle="Words by topic, each with a picture. Look, listen, then practise." />
      <TeacherWordsBar />
      {unknown && <p className="mb-4 rounded-2xl bg-saffron-50 p-3 text-sm" role="status">That topic was not found. Choose one below.</p>}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {PICTURE_TOPICS.map((t) => {
          const items = topicItems(t);
          const have = items.filter((v) => state.srs[vocabKey(v.id)]).length;
          return (
            <li key={t.id} className="min-w-0">
              <button type="button" className="card flex h-full min-h-[44px] w-full flex-col items-center p-4 text-center transition hover:shadow-lift" onClick={() => navigate(`words/${t.id}`)} data-testid="topic-card" data-topic={t.id} data-in-deck={have}>
                <span className="text-5xl leading-none" aria-hidden>{t.pic}</span>
                <span className="mt-3 font-semibold leading-tight">{t.title}</span>
                <span className="mt-0.5 text-sm leading-tight text-ink-soft" lang="es">{t.es}</span>
                <span className="mt-2 text-xs text-ink-mute">{items.length} words{have === items.length ? ' · all in your deck' : have ? ` · ${have} in your deck` : ''}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <MixList />
    </div>
  );
}

// ─────────────────────────── One topic ───────────────────────────

function TopicPage({ topic }: { topic: PictureTopic }) {
  const { state, update, notify } = useStore();
  const region = state.profile?.region ?? 'spain';
  const say = useSay();
  const items = useMemo(() => topicItems(topic), [topic]);
  const [practising, setPractising] = useState(false);
  const [run, setRun] = useState(0);
  const [added, setAdded] = useState<string | null>(null);
  const keys = items.map((v) => vocabKey(v.id));
  const missing = keys.filter((k) => !state.srs[k]).length;

  const addAll = () => {
    if (!missing) { setAdded(`All ${keys.length} words are already in your memory deck.`); return; }
    update((s) => addToDeck(s, keys));
    const words = `${missing} ${missing === 1 ? 'word' : 'words'}`;
    setAdded(`Added ${words} to your memory deck.`);
    notify('Added to your deck', `${topic.title}: ${words}. They come up in Memoria from now on.`);
  };

  if (practising) {
    return <Practice key={run} topic={topic} items={items} onExit={() => { setPractising(false); setAdded(null); }} onAgain={() => { setRun((r) => r + 1); setAdded(null); }} onAdd={addAll} added={added} />;
  }

  return (
    <div data-testid="wordbank" data-view="topic" data-topic={topic.id}>
      <button type="button" className="ctrl min-h-[44px]" onClick={() => navigate('words')}><Icon name="arrowLeft" size={16} /> All topics</button>
      <div className="mt-4 flex items-center gap-4">
        <span className="shrink-0 text-6xl leading-none" aria-hidden>{topic.pic}</span>
        <div className="min-w-0">
          <p className="eyebrow">Picture word bank</p>
          <h1 className="font-display text-3xl font-semibold leading-tight">{topic.title}</h1>
          <p className="text-ink-soft" lang="es">{topic.es}</p>
        </div>
      </div>
      <div className="mt-4"><TeacherWordsBar topic={topic} /></div>
      <p className="mt-3 text-sm text-ink-soft">Tap a picture to hear the word.</p>
      <GenderKey />
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button type="button" className="btn-primary min-h-[48px]" onClick={() => { setAdded(null); setPractising(true); }} data-testid="wb-start"><Icon name="play" size={18} filled /> Practise these words</button>
        <button type="button" className="btn-ghost min-h-[48px]" onClick={addAll} data-testid="wb-add"><Icon name="plus" size={18} /> Add to my memory deck</button>
      </div>
      {added && <p className="mt-2 text-sm font-medium text-ink-soft" role="status" data-testid="wb-added">{added}</p>}

      <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {items.map((v) => {
          const form = vocabForm(v, region);
          return (
            <li key={v.id} className="min-w-0">
              <button type="button" className="card flex h-full w-full flex-col items-center p-3 text-center transition hover:shadow-lift" onClick={() => void say(speakable(form))} data-testid="word-card" data-id={v.id}>
                <Pic pic={v.pic!} en={v.en} className="mt-1 text-6xl" />
                <GenderWord form={form} className="mt-3 font-display text-xl font-semibold leading-tight [overflow-wrap:anywhere]" />
                <span className="mt-0.5 text-sm text-ink-soft">{v.en}</span>
                {v.visual && <span className="mt-2 rounded-xl bg-rosa-50 p-2 text-left text-xs"><b>Picture this (invented).</b> {v.visual}</span>}
                <span className="mt-auto pt-2 text-ink-mute" aria-hidden><Icon name="volume" size={16} /></span>
              </button>
            </li>
          );
        })}
      </ul>
      {topic.phrases && topic.phrases.length > 0 && (
        <section className="card mt-5 p-4" data-testid="wb-phrases">
          <h2 className="font-display text-xl font-semibold"><span lang="es">Frases útiles</span> <span className="text-base font-normal text-ink-soft">· Useful phrases</span></h2>
          <ul className="mt-2 grid gap-1.5">{topic.phrases.map((ph) => (
            <li key={ph.es}><button type="button" className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-ink/5" onClick={() => void say(speakable(ph.es))} data-testid="wb-phrase">
              <Icon name="volume" size={16} className="shrink-0 text-ink-mute" />
              <span><b lang="es" className="block">{ph.es}</b><span className="text-sm text-ink-soft">{ph.en}</span></span>
            </button></li>
          ))}</ul>
        </section>
      )}
    </div>
  );
}

// ─────────────────────────── Practice ───────────────────────────

/** How a question went. `given` is what the learner chose or wrote, in words; `missed` the words mixed up in a match. */
interface Answer {
  correct: boolean;
  grade: Grade;
  given: string;
  note?: 'accent' | 'spelling' | 'hint';
  missed?: string[];
}

const KIND_LABEL: Record<WordKind, string> = {
  'pic-word': 'Look and choose',
  'word-pic': 'Read and choose',
  'listen-pic': 'Listen and choose',
  gender: 'El or la',
  spell: 'Build the word',
  match: 'Match the pairs',
  type: 'Type the word',
};

/** What "Read aloud" says for a question: instructions in English, Spanish words in Spanish. */
function readParts(q: WordQuestion): SpeechPart[] {
  switch (q.kind) {
    case 'pic-word': return [{ text: 'Which Spanish word is this picture? The choices are:', lang: 'en' }, { text: q.options.join(', '), lang: 'es' }];
    case 'word-pic': return [{ text: 'Which picture is this word?', lang: 'en' }, { text: q.word, lang: 'es' }];
    case 'listen-pic': return [{ text: 'Listen, then choose the picture.', lang: 'en' }, { text: q.word, lang: 'es' }];
    case 'gender': return [{ text: 'Which goes with this word?', lang: 'en' }, { text: `${q.noun}. ¿El o la?`, lang: 'es' }];
    case 'spell': return [{ text: `Build the Spanish word for ${q.en}. Tap the letters in order.`, lang: 'en' }];
    case 'match': return [{ text: 'Match each picture with its Spanish word. Tap a picture, then its word. The words are:', lang: 'en' }, { text: q.order.map((id) => q.pairs.find((p) => p.id === id)?.word ?? '').join(', '), lang: 'es' }];
    case 'type': return [{ text: `Type the Spanish for ${q.en}.`, lang: 'en' }];
  }
}

function Practice({ topic, items, onExit, onAgain, onAdd, added }: { topic: PictureTopic; items: VocabItem[]; onExit: () => void; onAgain: () => void; onAdd: () => void; added: string | null }) {
  const { state, update } = useStore();
  const { support } = useSupport();
  const say = useSay();
  const hw = useHomeworkCompletion();
  const region = state.profile?.region ?? 'spain';
  // Without speech a listening question cannot be answered: show the word instead.
  const [questions] = useState(() => buildWordQuiz(items, { count: support.shortSets ? 8 : 10, lessTyping: !!support.lessTyping, region }).map((x) => (x.kind === 'listen-pic' && !ttsSupported ? { ...x, kind: 'word-pic' as const } : x)));
  const [i, setI] = useState(0);
  const [res, setRes] = useState<Answer | null>(null);
  const [log, setLog] = useState<{ q: WordQuestion; a: Answer }[]>([]);
  const [done, setDone] = useState(false);
  const sayTimer = useRef<number>();
  useEffect(() => () => window.clearTimeout(sayTimer.current), []);
  const q = questions[i];
  const context = `Word bank · ${topic.title}`;

  const answer = (a: Answer) => {
    if (res || !q) return;
    // A match records each of its words as they are paired (see MatchView).
    if (q.kind !== 'match') {
      const mistake = !a.correct
        ? { expected: q.word, given: a.given, category: 'vocabulary' as const, context }
        : a.note === 'accent' || a.note === 'spelling' ? { expected: q.word, given: a.given, category: a.note === 'accent' ? 'accents' as const : 'spelling' as const, context } : undefined;
      update((s) => recordAttempt(s, { key: vocabKey(q.id), grade: a.grade, exerciseType: 'wordbank', mistake }));
    }
    setLog((l) => [...l, { q, a }]);
    setRes(a);
    if (a.correct) sfx.correct(); else sfx.wrong();
    // The word is said just after the chime, not on top of it.
    if (q.kind !== 'match') { const text = speakable(q.word); window.clearTimeout(sayTimer.current); sayTimer.current = window.setTimeout(() => void say(text), 340); }
  };

  const next = () => {
    window.clearTimeout(sayTimer.current);
    setRes(null);
    if (i + 1 < questions.length) { setI(i + 1); return; }
    const ok = log.filter((l) => l.a.correct).length;
    update((s) => completeLesson(s));
    hw.log('practice', `Word bank (${topic.title}): ${ok}/${log.length} right`);
    sfx.win();
    setDone(true);
  };

  if (!q && !done) {
    return (
      <div className="mx-auto max-w-xl"><div className="card p-6 text-center" data-testid="wb-done">
        <h2 className="text-2xl font-semibold">Nothing to practise here yet</h2>
        <button type="button" className="btn-primary mt-4 min-h-[48px]" onClick={onExit}>Back to the words</button>
      </div></div>
    );
  }

  if (done) {
    const ok = log.filter((l) => l.a.correct).length;
    const again: string[] = [];
    for (const { q: lq, a } of log) {
      const ids = lq.kind === 'match' ? (a.missed ?? []) : a.correct ? [] : [lq.id];
      for (const id of ids) if (!again.includes(id) && VOCAB_BY_ID[id]) again.push(id);
    }
    return (
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mx-auto max-w-xl">
        <div className="card p-6 text-center" data-testid="wb-done" data-score={ok} data-total={log.length}>
          <p className="eyebrow">{topic.title} · <span lang="es">{topic.es}</span></p>
          <h2 className="mt-1 text-3xl font-semibold">{ok} of {log.length} right</h2>
          <p className="mt-1 text-ink-soft">{ok === log.length ? <><span lang="es">¡Perfecto!</span> You knew every one.</> : ok / Math.max(1, log.length) >= 0.7 ? <span lang="es">¡Muy bien!</span> : 'Good work. Practice makes these stick.'}</p>
          {again.length > 0 && (
            <div className="mt-5 text-left">
              <h3 className="font-semibold">Look at these again</h3>
              <ul className="mt-2 grid grid-cols-2 gap-2" data-testid="wb-again-words">
                {again.map((id) => {
                  const v = VOCAB_BY_ID[id];
                  const form = vocabForm(v, region);
                  return (
                    <li key={id} className="min-w-0">
                      <button type="button" className="flex h-full min-h-[44px] w-full flex-col items-center rounded-2xl bg-cream-100 p-3 text-center" onClick={() => void say(speakable(form))}>
                        {v.pic && <Pic pic={v.pic} en={v.en} className="text-5xl" />}
                        <GenderWord form={form} className="mt-2 font-display text-lg font-semibold leading-tight [overflow-wrap:anywhere]" />
                        <span className="text-xs text-ink-soft">{v.en}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-center">
            <button type="button" className="btn-primary min-h-[48px]" onClick={onAgain} data-testid="wb-again"><Icon name="refresh" size={18} /> Practise again</button>
            <button type="button" className="btn-ghost min-h-[48px]" onClick={onAdd} data-testid="wb-done-add"><Icon name="plus" size={18} /> Add to my memory deck</button>
            <button type="button" className="btn-ghost min-h-[48px]" onClick={() => navigate('words')} data-testid="wb-topics"><Icon name="arrowLeft" size={18} /> Back to topics</button>
          </div>
          {added && <p className="mt-3 text-sm font-medium text-ink-soft" role="status" data-testid="wb-added">{added}</p>}
        </div>
      </motion.div>
    );
  }

  return (
    <div className="mx-auto max-w-xl" data-testid="wordbank" data-view="practice" data-topic={topic.id}>
      <div className="mb-4 flex items-center gap-3">
        <button type="button" className="ctrl min-h-[44px] shrink-0" onClick={onExit} data-testid="wb-end"><Icon name="x" size={16} /> End</button>
        <Bar value={(i + (res ? 1 : 0)) / questions.length} color="bg-olive" />
        <span className="shrink-0 text-sm tabular-nums text-ink-mute" data-testid="wb-progress">{i + 1}/{questions.length}</span>
      </div>
      <ReadAloud key={i} parts={readParts(q)} auto={!res} className="mb-3 min-h-[44px]" />
      <AnimatePresence>
        <motion.div key={i} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.2 }}>
          <div className="card p-5" data-testid="wb-question" data-kind={q.kind} data-answer={answerOf(q)}>
            <p className="eyebrow">{KIND_LABEL[q.kind]}</p>
            <QuestionView key={i} q={q} qKey={i} locked={!!res} onAnswer={answer} context={context} />
          </div>
        </motion.div>
      </AnimatePresence>
      {res && <Feedback q={q} a={res} onNext={next} onListen={() => { if (q.kind !== 'match') void say(speakable(q.word)); }} />}
    </div>
  );
}

/** The form a kindly-accepted spelling slip was nearest to ("el bus / la buseta": "buseeta" is set against "buseta"). */
function slipTarget(given: string, word: string): string {
  const art = !!splitArticle(given).article;
  const forms = word.split(/\s+\/\s+/).map((f) => (art ? f : bareWord(f)));
  return forms.find((f) => kindSlip(given, f, 'vocabulary')) ?? forms[0];
}

function Feedback({ q, a, onNext, onListen }: { q: WordQuestion; a: Answer; onNext: () => void; onListen: () => void }) {
  const say = useSay();
  const title = a.correct
    ? a.note === 'spelling' ? 'Right — check the spelling' : a.note === 'accent' ? 'Right — check the accent' : a.note === 'hint' ? 'Right, with a hint' : 'Right!'
    : 'Not quite';
  const tone = a.correct ? (a.note ? 'bg-saffron-50 ring-saffron/40' : 'bg-olive-50 ring-olive/30') : 'bg-terracotta-50 ring-terracotta/30';
  // On a phone the feedback can open under the tab bar, Continue and all: bring it into view (scroll-mb clears the bar).
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, []);
  return (
    <motion.div ref={box} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className={`mt-4 scroll-mb-24 rounded-3xl p-5 ring-1 ${tone}`} role="status" data-testid="wb-feedback" data-correct={a.correct ? 'true' : 'false'}>
      <p className="flex items-center gap-2 text-lg font-semibold"><Icon name={a.correct ? 'check' : 'info'} /> {title}</p>
      {q.kind === 'match' ? (
        <ul className="mt-3 grid gap-2">
          {q.pairs.map((p) => (
            <li key={p.id}>
              <button type="button" className="flex min-h-[44px] w-full items-center gap-3 rounded-2xl bg-white/70 px-3 py-2 text-left" onClick={() => void say(speakable(p.word))}>
                <Pic pic={p.pic} en={p.en} className="text-4xl" />
                <GenderWord form={p.word} className="min-w-0 flex-1 font-display text-xl font-semibold [overflow-wrap:anywhere]" />
                {a.missed?.includes(p.id) && <span className="shrink-0 text-xs font-semibold text-terracotta-dark">look again</span>}
                <Icon name="volume" size={16} className="shrink-0 text-ink-mute" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <div className="mt-3 flex items-center gap-4">
            <Pic pic={q.pic} en={q.en} className="shrink-0 text-6xl" />
            <div className="min-w-0">
              <p className="font-display text-2xl font-semibold [overflow-wrap:anywhere]">
                {a.note === 'spelling' && a.given ? <SpellingDiff given={a.given} expected={slipTarget(a.given, q.word)} /> : <GenderWord form={q.word} />}
              </p>
              <p className="text-ink-soft">{q.en}</p>
            </div>
          </div>
          {!a.correct && a.given && <p className="mt-2 text-sm text-ink-soft">{q.kind === 'type' || q.kind === 'spell' ? 'You wrote' : 'You chose'}: <span lang={q.kind === 'word-pic' || q.kind === 'listen-pic' ? 'en' : 'es'}>{a.given}</span></p>}
        </>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {q.kind !== 'match' && <button type="button" className="ctrl min-h-[44px]" onClick={onListen}><Icon name="volume" size={16} /> Listen</button>}
        <button type="button" className="btn-dark min-h-[48px]" autoFocus onClick={onNext} data-testid="wb-continue">Continue <Icon name="arrowRight" size={18} /></button>
      </div>
    </motion.div>
  );
}

// ─────────────────────────── Question views ───────────────────────────

function QuestionView({ q, qKey, locked, onAnswer, context }: { q: WordQuestion; qKey: number; locked: boolean; onAnswer: (a: Answer) => void; context: string }) {
  const say = useSay();
  const { support } = useSupport();
  const [picked, setPicked] = useState<string | null>(null);
  const right = (given: string): Answer => ({ correct: true, grade: 2, given });
  const wrong = (given: string): Answer => ({ correct: false, grade: 0, given });

  switch (q.kind) {
    case 'pic-word':
      return (
        <div>
          <div className="mt-3 flex justify-center"><Pic pic={q.pic} en={q.en} className="text-8xl" /></div>
          <p className="mt-3 text-center font-medium">Which word is this?</p>
          <WordOptions options={q.options} answer={q.word} locked={locked} picked={picked} onPick={(o) => { setPicked(o); onAnswer(o === q.word ? right(o) : wrong(o)); }} />
        </div>
      );
    case 'word-pic':
    case 'listen-pic': {
      const text = speakable(q.word);
      const pick = (id: string) => {
        setPicked(id);
        const o = q.options.find((x) => x.id === id);
        onAnswer(id === q.id ? right(q.word) : wrong(o ? (o.pic.startsWith('art:') ? o.en : `${o.pic} ${o.en}`) : id));
      };
      return (
        <div>
          {q.kind === 'word-pic' ? (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <GenderWord form={q.word} className="font-display text-4xl font-semibold [overflow-wrap:anywhere]" />
              <button type="button" className="ctrl min-h-[44px]" onClick={() => void say(text)}><Icon name="volume" size={16} /> Listen</button>
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button type="button" className="btn-dark min-h-[48px]" onClick={() => void say(text)} data-testid="wb-replay"><Icon name="replay" size={18} /> Replay</button>
              <button type="button" className="ctrl min-h-[44px]" onClick={() => void say(text, { slow: true })} data-testid="wb-slow"><Icon name="slow" size={16} /> Slow</button>
              {/* With "Read questions out", Read aloud says the instruction and then the word. */}
              {!support.autoRead && <AutoSay text={text} />}
            </div>
          )}
          <p className="mt-3 font-medium">{q.kind === 'word-pic' ? 'Which picture is it?' : 'Which picture do you hear?'}</p>
          <PicOptions options={q.options} answer={q.id} locked={locked} picked={picked} onPick={pick} />
        </div>
      );
    }
    case 'gender':
      return (
        <div>
          <div className="mt-3 flex flex-col items-center text-center">
            <Pic pic={q.pic} en={q.en} className="text-8xl" />
            <p className="mt-3 font-display text-4xl font-semibold" lang="es"><span className="inline-block min-w-[2.2ch] border-b-2 border-dashed border-ink/30">{locked ? q.answer : ' '}</span> {q.noun}</p>
            <p className="mt-1 text-ink-mute">{q.en}</p>
          </div>
          <p className="mt-3 text-center font-medium">El or la?</p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            {(['el', 'la'] as const).map((art) => {
              const st = !locked ? 'idle' : art === q.answer ? 'right' : art === picked ? 'wrong' : 'dim';
              return (
                <button key={art} type="button" disabled={locked} onClick={() => { setPicked(art); onAnswer(art === q.answer ? right(`${art} ${q.noun}`) : wrong(`${art} ${q.noun}`)); }} data-testid="wb-option" data-right={art === q.answer ? 'true' : undefined} className={`flex min-h-[80px] flex-col items-center justify-center rounded-2xl ring-1 transition ${optionTone(st)}`}>
                  <span className={`text-4xl font-bold ${GENDER_TEXT[art === 'el' ? 'm' : 'f']}`} lang="es">{art}</span>
                  <span className="text-xs text-ink-mute">{art === 'el' ? 'masculine' : 'feminine'}</span>
                  <Mark st={st} />
                </button>
              );
            })}
          </div>
        </div>
      );
    case 'spell':
      return <SpellView q={q} locked={locked} onAnswer={onAnswer} />;
    case 'type':
      return <TypeView q={q} qKey={qKey} locked={locked} onAnswer={onAnswer} />;
    case 'match':
      return <MatchView q={q} locked={locked} onAnswer={onAnswer} context={context} />;
  }
}

type OptionState = 'idle' | 'right' | 'wrong' | 'dim';
const optionTone = (st: OptionState) =>
  st === 'right' ? 'bg-olive-50 ring-2 ring-olive' : st === 'wrong' ? 'bg-terracotta-50 ring-2 ring-terracotta' : st === 'dim' ? 'bg-white/50 opacity-60 ring-ink/5' : 'bg-white ring-ink/10 hover:ring-ink/30';

/** A tick or a cross on an answered option, so right and wrong are never shown by colour alone. */
function Mark({ st }: { st: OptionState }) {
  if (st === 'right') return <span className="inline-flex items-center gap-1 text-xs font-semibold text-olive"><Icon name="check" size={14} /> right</span>;
  if (st === 'wrong') return <span className="inline-flex items-center gap-1 text-xs font-semibold text-terracotta-dark"><Icon name="x" size={14} /> your choice</span>;
  return null;
}

function WordOptions({ options, answer, locked, picked, onPick }: { options: string[]; answer: string; locked: boolean; picked: string | null; onPick: (o: string) => void }) {
  return (
    <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
      {options.map((o) => {
        const st: OptionState = !locked ? 'idle' : o === answer ? 'right' : o === picked ? 'wrong' : 'dim';
        return (
          <button key={o} type="button" disabled={locked} onClick={() => onPick(o)} data-testid="wb-option" data-right={o === answer ? 'true' : undefined} className={`flex min-h-[56px] flex-wrap items-center justify-between gap-x-2 rounded-2xl px-4 py-3 text-left text-xl ring-1 transition ${optionTone(st)}`}>
            <GenderWord form={o} className="min-w-0 [overflow-wrap:anywhere]" />
            <Mark st={st} />
          </button>
        );
      })}
    </div>
  );
}

function PicOptions({ options, answer, locked, picked, onPick }: { options: PicOption[]; answer: string; locked: boolean; picked: string | null; onPick: (id: string) => void }) {
  return (
    <div className="mt-3 grid grid-cols-2 gap-3">
      {options.map((o) => {
        const st: OptionState = !locked ? 'idle' : o.id === answer ? 'right' : o.id === picked ? 'wrong' : 'dim';
        return (
          <button key={o.id} type="button" disabled={locked} onClick={() => onPick(o.id)} aria-label={o.en} data-testid="wb-option" data-id={o.id} data-right={o.id === answer ? 'true' : undefined} className={`flex min-h-[112px] flex-col items-center justify-center gap-1 rounded-2xl p-2 ring-1 transition ${optionTone(st)}`}>
            <Pic pic={o.pic} en={o.en} className="text-6xl" decorative />
            {locked && <span className="text-xs text-ink-soft" aria-hidden>{o.en}</span>}
            <Mark st={st} />
          </button>
        );
      })}
    </div>
  );
}

function SpellView({ q, locked, onAnswer }: { q: Extract<WordQuestion, { kind: 'spell' }>; locked: boolean; onAnswer: (a: Answer) => void }) {
  const [used, setUsed] = useState<number[]>([]);
  const tilesRow = useRef<HTMLDivElement>(null);
  const built = used.map((k) => q.tiles[k]).join('');
  // A used tile hides and a Back with nothing left to take off is disabled: keep keyboard focus on the next free
  // tile, or on Check once every tile is placed.
  const refocus = () => requestAnimationFrame(() => (tilesRow.current?.querySelector<HTMLButtonElement>('button:not([disabled])') ?? document.querySelector<HTMLButtonElement>('[data-testid="wb-check"]:not([disabled])'))?.focus());
  const full = used.length === q.tiles.length;
  return (
    <div>
      <div className="mt-3 flex flex-col items-center text-center">
        <Pic pic={q.pic} en={q.en} className="text-8xl" />
        <p className="mt-2 text-lg font-medium">{q.en}</p>
      </div>
      <p className="mt-3 text-center font-medium">Tap the letters in order.</p>
      {/* One row that narrows to fit, so a long word never breaks onto two lines and looks like two words. */}
      <div className="mt-3 flex justify-center gap-1" lang="es" data-testid="wb-built" data-value={built}>
        {q.tiles.map((_, k) => (
          <span key={k} className="flex h-12 w-9 min-w-0 items-end justify-center border-b-2 border-ink/30 pb-1 font-display text-2xl font-semibold" aria-hidden>{used[k] !== undefined ? q.tiles[used[k]] : ''}</span>
        ))}
      </div>
      <p className="sr-only" aria-live="polite">{built ? <>Your word so far: <span lang="es">{[...built].join(' ')}</span></> : 'No letters yet.'}</p>
      <div ref={tilesRow} className="mt-4 flex flex-wrap justify-center gap-2">
        {q.tiles.map((t, k) => (
          <button key={k} type="button" lang="es" disabled={locked || used.includes(k)} onClick={() => { setUsed((u) => [...u, k]); refocus(); }} className={`h-12 min-w-[48px] rounded-xl px-2 font-display text-2xl ring-1 transition ${used.includes(k) ? 'invisible' : 'bg-white ring-ink/15 hover:ring-ink/30'}`} data-testid="wb-tile">{t}</button>
        ))}
      </div>
      {!locked && (
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button type="button" className="ctrl min-h-[44px]" disabled={!used.length} onClick={() => { setUsed((u) => u.slice(0, -1)); if (used.length <= 1) refocus(); }} data-testid="wb-undo"><Icon name="arrowLeft" size={16} /> Back</button>
          <button type="button" className="btn-primary min-h-[48px]" disabled={!full} onClick={() => onAnswer(built === q.answer ? { correct: true, grade: 2, given: built } : { correct: false, grade: 0, given: built })} data-testid="wb-check">Check</button>
        </div>
      )}
    </div>
  );
}

const ACCENTS = ['á', 'é', 'í', 'ó', 'ú', 'ñ', 'ü'];

function TypeView({ q, qKey, locked, onAnswer }: { q: Extract<WordQuestion, { kind: 'type' }>; qKey: number; locked: boolean; onAnswer: (a: Answer) => void }) {
  const { support } = useSupport();
  const [v, setV] = useState('');
  const [hint, setHint] = useState(false);
  const [showStart, setShowStart] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  // "Check the endings": an answer wrong only at the end of the word gets one more look (counted as a hint).
  const ending = useEndingCheck(qKey);
  // "a la izquierda" is accepted as "izquierda": the hint counts that word's letters.
  const bare = bareWord(mainForm(q.word)).replace(/^(?:a la|al)\s+/i, '');

  const submit = () => {
    if (locked || !v.trim()) return;
    if (ending.hold(v, q.answers)) { setHint(true); caretToEnd(ref.current, q.answers); return; }
    const given = v.trim();
    const r = checkAnswer(given, q.answers);
    if (r === 'correct') return onAnswer({ correct: true, grade: hint ? 1 : 2, given, note: hint ? 'hint' : undefined });
    if (r === 'accent') return onAnswer({ correct: true, grade: 1, given, note: 'accent' });
    // Kind spelling (learning support): a slip in a long enough word counts as right, and the right spelling is shown.
    if (support.kindSpelling && q.answers.some((a) => kindSlip(given, a, 'vocabulary'))) return onAnswer({ correct: true, grade: 1, given, note: 'spelling' });
    onAnswer({ correct: false, grade: 0, given });
  };
  const insert = (c: string) => {
    const el = ref.current;
    if (!el) { setV((x) => x + c); return; }
    const s = el.selectionStart ?? v.length, e = el.selectionEnd ?? v.length;
    setV(v.slice(0, s) + c + v.slice(e));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(s + 1, s + 1); });
  };

  return (
    <div>
      <div className="mt-3 flex flex-col items-center text-center">
        <Pic pic={q.pic} en={q.en} className="text-8xl" />
        <p className="mt-2 text-lg font-medium">{q.en}</p>
      </div>
      <form className="mt-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="flex gap-2">
          <input ref={ref} autoFocus disabled={locked} className="input min-w-0 text-xl" value={v} onChange={(e) => setV(e.target.value)} placeholder="Type in Spanish" lang="es" autoCapitalize="off" autoComplete="off" autoCorrect="off" spellCheck={false} aria-label="Your answer" data-testid="wb-input" />
          <button type="submit" className="btn-primary min-h-[48px] shrink-0" disabled={locked || !v.trim()} data-testid="wb-check">Check</button>
        </div>
        <p className="mt-1.5 text-xs text-ink-mute">With or without the article (<span lang="es">el, la, los, las</span>).</p>
        <EndingNudge show={ending.looking && !locked} />
        {!locked && (
          <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Add an accented letter">
            {ACCENTS.map((c) => <button key={c} type="button" className="h-11 w-10 rounded-xl bg-white text-lg ring-1 ring-ink/10 hover:ring-ink/30" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(c)}>{c}</button>)}
          </div>
        )}
        {!locked && (showStart
          ? <p className="mt-3 text-sm text-ink-soft" role="status">It starts with <b lang="es">{bare.slice(0, 1)}</b> and has {[...bare].length} letters.</p>
          : <button type="button" className="ctrl mt-3 min-h-[44px]" onClick={() => { setShowStart(true); setHint(true); }} data-testid="wb-hint"><Icon name="bulb" size={16} /> Hint</button>)}
      </form>
    </div>
  );
}

function MatchView({ q, locked, onAnswer, context }: { q: Extract<WordQuestion, { kind: 'match' }>; locked: boolean; onAnswer: (a: Answer) => void; context: string }) {
  const { update } = useStore();
  const say = useSay();
  const [sel, setSel] = useState<string | null>(null);
  const [matched, setMatched] = useState<string[]>([]);
  const [missed, setMissed] = useState<string[]>([]);
  const [flash, setFlash] = useState<string | null>(null);
  /** The picture whose last try was a wrong word, so the status line says so in words (not only the red shake). */
  const [wrongFor, setWrongFor] = useState<string | null>(null);
  const tries = useRef<string[]>([]);
  const flashTimer = useRef<number>();
  useEffect(() => () => window.clearTimeout(flashTimer.current), []);
  const byId = Object.fromEntries(q.pairs.map((p) => [p.id, p]));

  const pickWord = (id: string) => {
    if (!sel || locked || matched.includes(id)) return;
    const p = byId[sel];
    if (id === sel) {
      // Each word is recorded once: right first time, or wrong at its first mix-up (below).
      if (!missed.includes(sel)) update((s) => recordAttempt(s, { key: vocabKey(sel), grade: 2, exerciseType: 'wordbank' }));
      void say(speakable(p.word));
      const m = [...matched, sel];
      setMatched(m);
      setSel(null);
      setWrongFor(null);
      if (m.length === q.pairs.length) {
        const ok = missed.length === 0;
        onAnswer({ correct: ok, grade: ok ? 2 : 0, given: ok ? 'Matched every pair first time' : `Mixed up: ${tries.current.slice(0, 8).join(', ')}`, missed });
      }
    } else {
      if (!missed.includes(sel)) {
        setMissed((x) => [...x, sel]);
        update((s) => recordAttempt(s, { key: vocabKey(sel), grade: 0, exerciseType: 'wordbank', mistake: { expected: p.word, given: byId[id].word, category: 'vocabulary', context } }));
      }
      tries.current.push(`${p.en} + ${byId[id].word}`);
      setWrongFor(sel);
      setFlash(id);
      window.clearTimeout(flashTimer.current);
      flashTimer.current = window.setTimeout(() => setFlash(null), 450);
    }
  };
  const badge = (id: string) => matched.indexOf(id) + 1;

  return (
    <div>
      <p className="mt-2 font-medium">Tap a picture, then its word.</p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div className="grid gap-2">
          {q.pairs.map((p) => {
            const done = matched.includes(p.id);
            return (
              <button key={p.id} type="button" disabled={locked || done} onClick={() => { setSel(p.id); setWrongFor(null); }} aria-pressed={sel === p.id} aria-label={done ? `${p.en}, matched` : p.en} data-testid="wb-match-pic" data-id={p.id} className={`relative flex h-20 items-center justify-center rounded-2xl ring-1 transition ${done ? 'bg-olive-50 ring-olive/40' : sel === p.id ? 'bg-ink/5 ring-[3px] ring-ink' : 'bg-white ring-ink/10 hover:ring-ink/30'}`}>
                <Pic pic={p.pic} en={p.en} className="text-5xl" decorative />
                {done && <span className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-olive text-xs font-bold text-white" aria-hidden>{badge(p.id)}</span>}
              </button>
            );
          })}
        </div>
        <div className="grid gap-2">
          {q.order.map((id) => {
            const p = byId[id];
            const done = matched.includes(id);
            return (
              <motion.button key={id} type="button" animate={flash === id ? { x: [0, -6, 6, -4, 0] } : {}} disabled={locked || done} onClick={() => pickWord(id)} data-testid="wb-match-word" data-id={id} className={`relative flex h-20 items-center justify-center rounded-2xl px-2 text-center text-lg ring-1 transition ${done ? 'bg-olive-50 ring-olive/40' : flash === id ? 'bg-terracotta-50 ring-terracotta' : 'bg-white ring-ink/10 hover:ring-ink/30'}`}>
                <GenderWord form={p.word} className="leading-tight [overflow-wrap:anywhere]" />
                {done && <span className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-olive text-xs font-bold text-white" aria-hidden>{badge(id)}</span>}
              </motion.button>
            );
          })}
        </div>
      </div>
      {!locked && <p className="mt-3 text-sm text-ink-mute" role="status">{sel ? (wrongFor === sel ? `Not that one. Try another word for ${byId[sel].en}.` : `Now tap the word for ${byId[sel].en}.`) : matched.length ? `${matched.length} of ${q.pairs.length} matched.` : 'Choose a picture first.'}</p>}
    </div>
  );
}
