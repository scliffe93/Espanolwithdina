import type { Region } from '../types';
import { acceptedAnswers, vocabForm, type VocabItem } from '../data/vocab';

// ───────────────────────────────────────────────────────────────
// Practice questions for the picture word bank (screens/WordBank.tsx). Pure: the same items, options and random
// source always give the same questions, so it can be tested without a browser.
//
// Recognition comes first (picture → word, word → picture, listen → picture), then el/la and matching, then
// production (spell with letter tiles, type). Every Spanish word is the learner's regional form (vocabForm).
// ───────────────────────────────────────────────────────────────

export type WordKind = 'pic-word' | 'word-pic' | 'listen-pic' | 'gender' | 'spell' | 'match' | 'type';

/** A picture to choose. `en` is its meaning, for the screen reader label. */
export interface PicOption { id: string; pic: string; en: string }
export interface MatchPair { id: string; pic: string; en: string; word: string }

/**
 * One question. `id` is the word asked about (a VocabItem id); `word` is its Spanish form for this region, with the
 * article, as shown in the feedback; `pic` and `en` are its picture and English meaning.
 */
export type WordQuestion =
  /** Show the picture, choose the Spanish word (`options` are Spanish forms; the right one is `word`). */
  | { kind: 'pic-word'; id: string; pic: string; en: string; word: string; options: string[] }
  /** Show and say the Spanish word, choose the picture (the right option has `id`). */
  | { kind: 'word-pic'; id: string; pic: string; en: string; word: string; options: PicOption[] }
  /** Hear the word (not shown), choose the picture. */
  | { kind: 'listen-pic'; id: string; pic: string; en: string; word: string; options: PicOption[] }
  /** Picture and the noun without its article: el or la? */
  | { kind: 'gender'; id: string; pic: string; en: string; word: string; noun: string; answer: 'el' | 'la' }
  /** Picture and English: build the word (no article) from shuffled letter tiles, one tile per letter. */
  | { kind: 'spell'; id: string; pic: string; en: string; word: string; answer: string; tiles: string[] }
  /** Four pictures and four words to pair up. `order` is the order the words are shown in (ids). */
  | { kind: 'match'; id: string; pairs: MatchPair[]; order: string[] }
  /** Picture and English: type the Spanish. `answers` are accepted with or without the article. */
  | { kind: 'type'; id: string; pic: string; en: string; word: string; answers: string[] };

export interface WordQuizOptions {
  count: number;
  /** "Less typing" (learning support): no typed questions. */
  lessTyping?: boolean;
  region: Region;
  rand?: () => number;
}

const ARTICLE = /^(el|la|los|las)\s+/i;

/** "el perro" → { article: 'el', rest: 'perro' }. Phrases and colours have no article (article null). */
export function splitArticle(form: string): { article: 'el' | 'la' | 'los' | 'las' | null; rest: string } {
  const m = form.match(ARTICLE);
  if (!m) return { article: null, rest: form };
  return { article: m[1].toLowerCase() as 'el' | 'la' | 'los' | 'las', rest: form.slice(m[0].length) };
}

/** The word without its article: "la mano" → "mano". */
export function bareWord(form: string): string {
  return form.replace(ARTICLE, '');
}

/** The first of a form's alternatives: "el gimnasio / el gym" → "el gimnasio". */
export function mainForm(form: string): string {
  return form.split(/\s+\/\s+/)[0];
}

/** Masculine for el / los, feminine for la / las, null for no article. */
export function articleGender(article: string | null): 'm' | 'f' | null {
  if (article === 'el' || article === 'los') return 'm';
  if (article === 'la' || article === 'las') return 'f';
  return null;
}

/** What the right answer is, as one string (for a test hook): the option text, the picture's id, el/la or the word. */
export function answerOf(q: WordQuestion): string {
  switch (q.kind) {
    case 'pic-word': return q.word;
    case 'word-pic': case 'listen-pic': return q.id;
    case 'gender': return q.answer;
    case 'spell': return q.answer;
    case 'match': return q.pairs.map((p) => p.id).join(',');
    case 'type': return bareWord(mainForm(q.word));
  }
}

// Pictures close in meaning: kept apart as wrong options, so the choice is about the word and not a guess.
const NEAR: string[][] = [
  ['w-sol', 'w-calor', 'w-verano'],
  ['w-nieve', 'w-frio', 'w-invierno'],
  ['w-lluvia', 'w-tormenta', 'w-nube'],
  ['w-avion', 'aeropuerto'],
  ['w-tren', 'w-metro', 'w-estacion'],
  ['w-hotel', 'w-hospital'],
  ['w-hombre', 'w-padre'],
  ['w-mujer', 'w-madre'],
  ['w-nino', 'w-bebe'],
  ['w-nina', 'w-bebe'],
];
const near = (a: string, b: string) => NEAR.some((g) => g.includes(a) && g.includes(b));

function shuffle<T>(arr: T[], rand: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const pick = <T,>(arr: T[], rand: () => number): T => arr[Math.floor(rand() * arr.length)];

const SPELLABLE = /^[a-záéíóúüñ]+$/;

/** The kinds a word can be asked in, beyond recognition. */
function canGender(item: VocabItem, form: string): boolean {
  const m = form.match(/^(el|la) ([^\s/]+)$/);
  if (!m) return false;
  // The article of the form shown decides; where the item names a gender it must agree (so "el agua" never comes up).
  return !item.gender || item.gender === (m[1] === 'el' ? 'm' : 'f');
}
function canSpell(form: string): boolean {
  const w = bareWord(form).normalize('NFC');
  return SPELLABLE.test(w) && [...w].length >= 3 && [...w].length <= 8;
}

/**
 * The order of question kinds for a set of `count`: recognition first (about 40%), then el/la and matching (about
 * 30%), then production. With less typing, typing is replaced by spelling with tiles and listening.
 */
export function planKinds(count: number, lessTyping = false): WordKind[] {
  const rec = Math.ceil(count * 0.4);
  const mid = Math.round(count * 0.3);
  const prod = Math.max(0, count - rec - mid);
  const R: WordKind[] = ['pic-word', 'word-pic', 'listen-pic'];
  const M: WordKind[] = ['gender', 'match', 'word-pic', 'listen-pic'];
  const P: WordKind[] = lessTyping ? ['spell', 'listen-pic'] : ['spell', 'type'];
  const out: WordKind[] = [];
  for (let i = 0; i < rec; i++) out.push(R[i % R.length]);
  for (let i = 0; i < mid; i++) out.push(M[i % M.length]);
  for (let i = 0; i < prod; i++) out.push(P[i % P.length]);
  return out.slice(0, Math.max(0, count));
}

/** Builds a practice set from a topic's words (only words with a picture are used). */
export function buildWordQuiz(items: VocabItem[], opts: WordQuizOptions): WordQuestion[] {
  const rand = opts.rand ?? Math.random;
  const pool: VocabItem[] = [];
  for (const v of items) if (v.pic && !pool.some((p) => p.id === v.id)) pool.push(v);
  if (!pool.length || opts.count <= 0) return [];
  const form = (v: VocabItem) => vocabForm(v, opts.region);

  // Distinct enough to stand side by side as options: a different picture and a different word.
  const distinct = (a: VocabItem, b: VocabItem) => a.id !== b.id && a.pic !== b.pic && bareWord(form(a)).toLowerCase() !== bareWord(form(b)).toLowerCase();
  const canChoose = pool.length >= 2;
  const canMatch = (() => {
    const got: VocabItem[] = [];
    for (const v of pool) if (got.every((g) => distinct(g, v))) got.push(v);
    return got.length >= 4;
  })();

  const ok = (kind: WordKind, v: VocabItem): boolean => {
    switch (kind) {
      case 'gender': return canGender(v, form(v));
      case 'spell': return canSpell(form(v));
      case 'type': return !opts.lessTyping;
      case 'match': return canMatch;
      default: return canChoose;
    }
  };
  const fallback = (kind: WordKind): WordKind[] => {
    switch (kind) {
      case 'gender': return ['gender', 'word-pic', 'pic-word', 'spell', 'type'];
      case 'spell': return opts.lessTyping ? ['spell', 'pic-word', 'listen-pic', 'gender'] : ['spell', 'type', 'pic-word'];
      case 'type': return ['type', 'spell', 'pic-word', 'gender'];
      case 'match': return ['match', 'pic-word', 'word-pic', 'spell', 'type'];
      default: return [kind, 'spell', 'type', 'gender'];
    }
  };

  const uses: Record<string, number> = {};
  const prodUses: Record<string, number> = {};
  let last = '';

  /** The word to ask next for a kind: the least asked so far, never the one just asked if another will do. */
  const target = (kind: WordKind): VocabItem | null => {
    const eligible = pool.filter((v) => ok(kind, v));
    // Only the word just asked would do: ask another kind instead (unless there is only one word).
    if (!eligible.length || (eligible.length === 1 && eligible[0].id === last && pool.length > 1)) return null;
    let cands = eligible.length > 1 ? eligible.filter((v) => v.id !== last) : eligible;
    const production = kind === 'spell' || kind === 'type';
    if (production) {
      // Spelling and typing a word come after it has been seen in this set, where possible.
      const met = cands.filter((v) => (uses[v.id] ?? 0) > 0);
      if (met.length) cands = met;
      const lowP = Math.min(...cands.map((v) => prodUses[v.id] ?? 0));
      cands = cands.filter((v) => (prodUses[v.id] ?? 0) === lowP);
    }
    const low = Math.min(...cands.map((v) => uses[v.id] ?? 0));
    return pick(cands.filter((v) => (uses[v.id] ?? 0) === low), rand);
  };

  /** Up to n other words to show beside `t`, kept apart from pictures close in meaning where there are enough. */
  const others = (t: VocabItem, n: number): VocabItem[] => {
    const chosen: VocabItem[] = [];
    const all = shuffle(pool, rand).filter((v) => distinct(t, v));
    const fine = all.filter((v) => !near(t.id, v.id));
    for (const v of [...fine, ...all.filter((x) => !fine.includes(x))]) {
      if (chosen.length >= n) break;
      if (chosen.every((c) => distinct(c, v))) chosen.push(v);
    }
    return chosen;
  };

  const picOption = (v: VocabItem): PicOption => ({ id: v.id, pic: v.pic!, en: v.en });
  const out: WordQuestion[] = [];

  for (const planned of planKinds(opts.count, opts.lessTyping)) {
    let made: WordQuestion | null = null;
    for (const kind of fallback(planned)) {
      if (kind === 'match') {
        if (!canMatch) continue;
        // Four words: the least asked first, no two close in meaning where it can be helped.
        const order = shuffle(pool, rand).sort((a, b) => (uses[a.id] ?? 0) - (uses[b.id] ?? 0));
        const four: VocabItem[] = [];
        for (const strict of [true, false]) {
          for (const v of order) {
            if (four.length >= 4) break;
            if (four.includes(v)) continue;
            if (four.every((f) => distinct(f, v) && (!strict || !near(f.id, v.id)))) four.push(v);
          }
        }
        if (four.length < 4) continue;
        for (const v of four) uses[v.id] = (uses[v.id] ?? 0) + 1;
        const pairs = four.map((v) => ({ id: v.id, pic: v.pic!, en: v.en, word: form(v) }));
        let wordOrder = shuffle(pairs.map((p) => p.id), rand);
        for (let k = 0; k < 5 && wordOrder.some((id, j) => id === pairs[j].id); k++) wordOrder = shuffle(wordOrder, rand);
        made = { kind: 'match', id: four[0].id, pairs, order: wordOrder };
        last = four[3].id;
        break;
      }
      const t = target(kind);
      if (!t) continue;
      const word = form(t);
      const base = { id: t.id, pic: t.pic!, en: t.en, word };
      if (kind === 'pic-word') {
        made = { kind, ...base, options: shuffle([word, ...others(t, 3).map(form)], rand) };
      } else if (kind === 'word-pic' || kind === 'listen-pic') {
        made = { kind, ...base, options: shuffle([t, ...others(t, 3)].map(picOption), rand) };
      } else if (kind === 'gender') {
        const { article, rest } = splitArticle(word);
        made = { kind, ...base, noun: rest, answer: article === 'la' ? 'la' : 'el' };
      } else if (kind === 'spell') {
        const answer = bareWord(word).normalize('NFC').toLowerCase();
        const letters = [...answer];
        let tiles = shuffle(letters, rand);
        // Never hand over the word already in order (when its letters allow anything else).
        for (let k = 0; k < 8 && tiles.join('') === answer && new Set(letters).size > 1; k++) tiles = shuffle(letters, rand);
        made = { kind, ...base, answer, tiles };
      } else if (kind === 'type') {
        made = { kind, ...base, answers: acceptedAnswers(word) };
      }
      if (made) {
        uses[t.id] = (uses[t.id] ?? 0) + 1;
        if (kind === 'spell' || kind === 'type') prodUses[t.id] = (prodUses[t.id] ?? 0) + 1;
        last = t.id;
        break;
      }
    }
    if (made) out.push(made);
  }
  return out;
}
