import type { ErrorCategory } from '../types';
import { conjugate, getActiveVariety, isCompound, TENSES, VERBS, type Tense, type Verb } from '../data/verbs';
import { conjugateSimple } from '../data/conjugation';
import { VOCAB } from '../data/vocab';
import { LADDER_BY_ID, LADDERS } from '../data/ladders';
import { endingStart } from './endings';

/** Lower-case, trim, remove punctuation (keeps accents and ñ). */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[¿?¡!.,;:"“”«»()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Removes accents but keeps ñ distinct (ñ → ñ). */
export function stripAccents(s: string): string {
  return s
    .replace(/ñ/g, '\u0000')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\u0000/g, 'ñ');
}

export type CheckResult = 'correct' | 'accent' | 'wrong';

/** Exact (normalised) → correct; differs only in accents → accent; else wrong. */
export function checkAnswer(given: string, accepted: string[]): CheckResult {
  const g = normalize(given);
  if (!g) return 'wrong';
  const acc = accepted.map(normalize);
  if (acc.includes(g)) return 'correct';
  if (acc.map(stripAccents).includes(stripAccents(g))) return 'accent';
  return 'wrong';
}

export function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}

const ENDINGS: Record<'ar' | 'er' | 'ir', string[]> = {
  ar: ['o', 'as', 'a', 'amos', 'áis', 'an'],
  er: ['o', 'es', 'e', 'emos', 'éis', 'en'],
  ir: ['o', 'es', 'e', 'imos', 'ís', 'en'],
};

/** What a learner would produce if they treated the verb as fully regular. */
export function regularPresent(inf: string, person: number): string {
  const clean = inf.replace('í', 'i');
  const type = clean.slice(-2) as 'ar' | 'er' | 'ir';
  const stem = clean.slice(0, -2);
  return stem + (ENDINGS[type]?.[person] ?? '');
}

const PLAIN_ENDINGS: Partial<Record<Tense, Record<'ar' | 'er' | 'ir', string[]>>> = (() => {
  const er = (a: string[]) => ({ er: a, ir: a });
  return {
    preterite: { ar: ['é', 'aste', 'ó', 'amos', 'asteis', 'aron'], ...er(['í', 'iste', 'ió', 'imos', 'isteis', 'ieron']) },
    imperfect: { ar: ['aba', 'abas', 'aba', 'ábamos', 'abais', 'aban'], ...er(['ía', 'ías', 'ía', 'íamos', 'íais', 'ían']) },
    subjunctive: { ar: ['e', 'es', 'e', 'emos', 'éis', 'en'], ...er(['a', 'as', 'a', 'amos', 'áis', 'an']) },
    'imperfect-subjunctive': { ar: ['ara', 'aras', 'ara', 'áramos', 'arais', 'aran'], ...er(['iera', 'ieras', 'iera', 'iéramos', 'ierais', 'ieran']) },
  };
})();
/** A simple-tense form built straight from the infinitive, as if the verb had nothing irregular ('' if there is none). */
function plainForm(inf: string, tense: Tense, person: number): string {
  const i = stripAccents(inf);
  const type = i.slice(-2) as 'ar' | 'er' | 'ir';
  if (!['ar', 'er', 'ir'].includes(type)) return '';
  if (tense === 'future') return i + ['é', 'ás', 'á', 'emos', 'éis', 'án'][person];
  if (tense === 'conditional') return i + ['ía', 'ías', 'ía', 'íamos', 'íais', 'ían'][person];
  const end = PLAIN_ENDINGS[tense]?.[type][person];
  if (!end) return '';
  // The spelling rules before e still apply (empecé, jugué, busqué): getting those wrong is spelling, not the verb.
  const stem = type === 'ar' && /^[eé]/.test(end) ? i.slice(0, -2).replace(/[zgc]$/, (m) => ({ z: 'c', g: 'gu', c: 'qu' })[m] ?? m) : i.slice(0, -2);
  return stem + end;
}
/** Diagnoses *why* a conjugation answer was wrong. */
export function classifyVerbError(verb: Verb, tense: Tense, person: number, given: string): ErrorCategory {
  const g = normalize(given);
  const expected = normalize(conjugate(verb, tense, person));
  if (stripAccents(g) === stripAccents(expected)) return 'accents';
  if (getActiveVariety() === 'argentina' && person === 1 && tense === 'present' && g === normalize(verb.present[1])) return 'voseo';

  const sameTenseForms = [0, 1, 2, 3, 4, 5].map((p) => normalize(conjugate(verb, tense, p)));
  if (sameTenseForms.includes(g) || sameTenseForms.map(stripAccents).includes(stripAccents(g))) return 'person-agreement';

  if ((tense === 'progressive' || isCompound(tense)) && !verb.pronominal) {
    const [aux, ...rest] = g.split(' ');
    const [expAux, ...expRest] = expected.split(' ');
    if (rest.join(' ') === expRest.join(' ') && aux !== expAux) return 'auxiliary';
    if (aux === expAux) return verb.group === 'regular' ? 'spelling' : 'irregular-verb';
  }
  if (tense !== 'present' && tense !== 'progressive' && tense !== 'negative-imperative' && !isCompound(tense) && !verb.pronominal && verb.group !== 'regular') {
    // Treated the verb as regular in a simple tense (tení for tuve, haceré for haré).
    const reg = normalize(conjugateSimple({ inf: verb.inf, group: 'regular', present: verb.present }, tense, person));
    // Also the form built straight from the infinitive, as if nothing about the verb were irregular (tenamos for
    // tengamos, teneré for tendré, hací for hice): the tables above keep a verb's irregular stems.
    if (g === reg || stripAccents(g) === stripAccents(reg)) return verb.group.startsWith('stem') ? 'stem-change' : 'irregular-verb';
    const plain = plainForm(verb.inf, tense, person);
    if (plain && stripAccents(g) === stripAccents(plain)) return 'irregular-verb';
  }

  if (tense === 'present' && !verb.pronominal) {
    const regular = normalize(regularPresent(verb.inf, person));
    if (g === regular || stripAccents(g) === stripAccents(regular)) {
      if (verb.group.startsWith('stem')) return 'stem-change';
      if (verb.group === 'irregular-yo' && person === 0) return 'irregular-yo';
      if (verb.group === 'irregular') return person === 0 ? 'irregular-yo' : 'irregular-verb';
    }
  }

  if (levenshtein(g, expected) <= 2) return 'spelling';
  if (verb.group !== 'regular') return 'irregular-verb';
  return 'other';
}

export const CATEGORY_LABEL: Record<ErrorCategory, string> = {
  accents: 'Missing or wrong accents',
  'person-agreement': 'Verb ending doesn’t match the person',
  'stem-change': 'Forgetting stem changes (e→ie, o→ue, e→i)',
  'irregular-yo': 'Irregular "yo" forms (tengo, hago, salgo…)',
  'irregular-verb': 'Irregular verb forms',
  'ser-estar': 'Ser vs estar',
  register: 'Formal vs informal register (tú / usted)',
  vocabulary: 'Vocabulary recall',
  spelling: 'Spelling slips',
  auxiliary: 'Auxiliary verb (estar / haber)',
  voseo: 'Using tú forms instead of vos',
  other: 'Other',
};

export const CATEGORY_TIP: Record<ErrorCategory, string> = {
  accents: 'Accents change meaning and stress (habló ≠ hablo). Practise typing them: on mobile, long-press the vowel.',
  'person-agreement': 'Say the subject pronoun aloud before the verb: "yo… hablo", "tú… hablas".',
  'stem-change': 'Picture a "boot": yo, tú, él and ellos change the stem; nosotros and vosotros don\'t.',
  'irregular-yo': 'Group the -go verbs together: tengo, vengo, hago, pongo, salgo, digo, traigo, oigo.',
  'irregular-verb': 'Irregular verbs are the most common ones — short daily recall beats long sessions.',
  'ser-estar': 'Ser = what something is (identity, origin, job, characteristics). Estar = where and how it is right now.',
  register: 'Use usted with older people, officials and strangers until they invite you to use tú.',
  vocabulary: 'Use Help me remember on missed words — the clue you build yourself is what sticks.',
  spelling: 'Slow down on the final letters: most slips are in the ending.',
  auxiliary: 'Progressive uses estar (estoy hablando); perfect tenses use haber in the right tense (he hablado, había hablado, habré hablado).',
  voseo: 'In Buenos Aires vos takes the stress on the ending and no stem change: vos querés, podés, tenés, sos.',
  other: 'Review the model sentence and say it aloud twice.',
};

/**
 * Does a wrong answer look like a slip of the fingers rather than not knowing it? 'accents' when only the accents
 * differ, 'spelling' when a letter or two is off in a word long enough for that to be a typo. A category that names
 * a real grammar mistake (wrong person, wrong tense) rules it out: "hablo" for "habla" is one letter but not a typo.
 */
export function spellingSlip(given: string, expected: string | undefined, category?: string): 'accents' | 'spelling' | null {
  if (category === 'accents' || category === 'spelling') return category;
  if (category && category !== 'vocabulary' && category !== 'other') return null;
  const g = normalize(given);
  if (!g || !expected) return null;
  let best: 'accents' | 'spelling' | null = null;
  for (const alt of expected.split(/\s*(?:\||\s\/\s)\s*/).map(normalize).filter(Boolean)) {
    if (g === alt) return null;
    if (stripAccents(g) === stripAccents(alt)) return 'accents';
    const d = levenshtein(stripAccents(g), stripAccents(alt));
    const words = alt.split(' ').length;
    const allowed = alt.length >= 12 && words > 1 ? 2 : alt.length >= 8 ? 2 : alt.length >= 5 ? 1 : 0;
    if (d > 0 && d <= allowed) best = 'spelling';
  }
  return best;
}

const wordsOf = (s: string) => stripAccents(s.toLowerCase()).split(/[^a-zñ]+/).filter(Boolean);

const ARTICLES = new Set(['el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas']);
let known: Set<string> | null = null;
/**
 * Every real Spanish word the app knows, without accents: each form of each verb in each tense (including the
 * gerund and participle inside the longer tenses), every vocabulary word in each region, and the words of the
 * example and growing sentences. Built the first time kind spelling needs it.
 */
function knownWords(): Set<string> {
  if (known) return known;
  const set = new Set<string>();
  const add = (s: string | undefined) => { if (s) for (const w of wordsOf(s)) set.add(w); };
  for (const v of VERBS) {
    add(v.inf); add(v.gerund); add(v.participle);
    for (const t of TENSES) for (let p = 0; p < 6; p++) for (const variety of ['spain', 'argentina'] as const) {
      try { add(conjugate(v, t.id, p, variety)); } catch { /* a tense this verb does not have */ }
    }
    for (const e of v.examples ?? []) add(e.es);
  }
  // Vocabulary words, and the plural of a one-word noun ("ventanas" for "ventana" is a number mistake, not a typo).
  // Only for a single noun (with or without its article): little words in phrases have no plural ("con", "por").
  for (const item of VOCAB) for (const f of [item.es, item.mx, item.ar, item.co]) {
    if (!f) continue;
    const words = wordsOf(f);
    words.forEach((w) => set.add(w));
    const noun = ARTICLES.has(words[0]) ? words.slice(1) : words;
    const w = noun[0];
    if (noun.length === 1 && w.length >= 4 && !w.endsWith('s')) set.add(/[aeiou]$/.test(w) ? `${w}s` : w.endsWith('z') ? `${w.slice(0, -1)}ces` : `${w}es`);
  }
  for (const l of [...LADDERS, ...Object.values(LADDER_BY_ID)]) for (const r of l.rungs) add(r.es);
  known = set;
  return set;
}

type Op = { kind: 'sub'; a: string; b: string } | { kind: 'ins' | 'del'; c: string; doubled: boolean } | { kind: 'swap' };
const VOWEL = /^[aeiou]$/;

/**
 * The edits that turn `typed` into `right` (a swap of two letters side by side counts as one edit). Of the ways with
 * the fewest edits, the one with the fewest changed vowels: "corieendo" for "corriendo" is a missed r and an e
 * pressed twice, not two changed letters.
 */
function editsBetween(typed: string, right: string): Op[] {
  const a = [...typed], b = [...right];
  const EDIT = 100; // one edit; a changed vowel adds 1, so fewer edits always wins and vowels only break ties
  const vowelIf = (c: string, doubled: boolean) => (VOWEL.test(c) && !doubled ? 1 : 0);
  const insDoubled = (i: number, j: number) => b[j - 1] === a[i - 1] || b[j] === a[i - 1];
  const delDoubled = (j: number) => b[j - 2] === b[j - 1] || b[j] === b[j - 1];
  const subCost = (i: number, j: number) => (a[i - 1] === b[j - 1] ? 0 : EDIT + (VOWEL.test(a[i - 1]) && VOWEL.test(b[j - 1]) ? 1 : 0));
  const ins = (i: number, j: number) => EDIT + vowelIf(a[i - 1], insDoubled(i, j));
  const del = (j: number) => EDIT + vowelIf(b[j - 1], delDoubled(j));
  const swap = (i: number, j: number) => i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] && a[i - 1] !== a[i - 2];
  const d = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) d[i][0] = d[i - 1][0] + ins(i, 0);
  for (let j = 1; j <= b.length; j++) d[0][j] = d[0][j - 1] + del(j);
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + ins(i, j), d[i][j - 1] + del(j), d[i - 1][j - 1] + subCost(i, j));
      if (swap(i, j)) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + EDIT);
    }
  const ops: Op[] = [];
  let i = a.length, j = b.length;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + subCost(i, j)) {
      if (a[i - 1] !== b[j - 1]) ops.push({ kind: 'sub', a: a[i - 1], b: b[j - 1] });
      i--; j--; continue;
    }
    if (swap(i, j) && d[i][j] === d[i - 2][j - 2] + EDIT) { ops.push({ kind: 'swap' }); i -= 2; j -= 2; continue; }
    // A key pressed twice: the extra letter sits next to the same letter in the right word ("quiieres"). Judged
    // against the right word, so a vowel that does not belong there typed twice ("quiieremos") is not one.
    if (i > 0 && d[i][j] === d[i - 1][j] + ins(i, j)) { ops.push({ kind: 'ins', c: a[i - 1], doubled: insDoubled(i, j) }); i--; continue; }
    ops.push({ kind: 'del', c: b[j - 1], doubled: delDoubled(j) }); j--;
  }
  return ops;
}

/** One word: the same, only accents off, a typing slip, or a real mistake (null). */
function wordSlip(typed: string, right: string): 'same' | 'accents' | 'slip' | null {
  if (typed === right) return 'same';
  const t = stripAccents(typed), r = stripAccents(right);
  if (t === r) return 'accents';
  // Another real word ("hablábamos" for "hablamos", "pastilla" for "pantalla") is never a slip.
  if (knownWords().has(t)) return null;
  const ops = editsBetween(t, r);
  const allowed = r.length >= 8 ? 2 : r.length >= 5 ? 1 : 0;
  if (!ops.length || ops.length > allowed) return null;
  // A changed vowel is how Spanish marks person, tense, gender and stem change ("pieden", "quieremos"), so it is a
  // grammar mistake, unless it is just a key pressed twice ("quiieres").
  const telling = ops.filter((o) => !(o.kind !== 'sub' && o.kind !== 'swap' && o.doubled));
  const vowel = (o: Op) => (o.kind === 'sub' ? VOWEL.test(o.a) && VOWEL.test(o.b) : o.kind !== 'swap' && VOWEL.test(o.c));
  // Any changed vowel, even alongside a typo ("quieremoz"), is the grammar mistake, not the typo.
  if (telling.some(vowel)) return null;
  return 'slip';
}

/**
 * Kind spelling (a learning-support setting): does a wrong answer count as right because it is only a spelling slip?
 * Word by word, each word long enough for a typo (five letters or more) may have one slip, eight or more two. Never
 * when a typed word is another real Spanish word (another person, tense or noun), when only a vowel changed, or when
 * the grammar check has already named a real mistake (wrong person, wrong tense, stem change).
 */
export function kindSlip(given: string, expected: string, category?: string): boolean {
  if (category && !['spelling', 'other', 'vocabulary'].includes(category)) return false;
  const g = normalize(given).split(' ').filter(Boolean);
  if (!g.length || !expected) return false;
  return expected.split(/\s*(?:\||\s\/\s)\s*/).map(normalize).filter(Boolean).some((alt) => {
    const r = alt.split(' ');
    if (r.length !== g.length) return false;
    const each = r.map((w, k) => wordSlip(g[k], w));
    return !each.includes(null) && each.includes('slip');
  });
}

/**
 * Which letters of the right answer differ from what was typed, for showing the right spelling with those letters
 * marked. Returns one flag per character of `expected` (true = this letter was missing or different).
 */
export function spellingMarks(given: string, expected: string): boolean[] {
  const a = [...given.toLowerCase()], b = [...expected.toLowerCase()];
  const dp = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const marks = b.map(() => true);
  let i = 0, j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { marks[j] = false; i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  return b.map((ch, k) => (ch === ' ' ? false : marks[k]));
}

/**
 * True when what was typed matches the answer except in the last few letters of one word: "habla" for "hablan",
 * "comemo" for "comemos", "tiene" for "tienen", "perr" for "perro". For learners who tend to miss or change the end
 * of a word, this is the moment to look again at the ending before the answer is marked. At least three letters at
 * the start (and half the word) must match, at most three letters at the end may differ, and the difference must
 * lie in the ending ("repete" for "repite" is a stem change, not an ending). Accents are ignored here, so "comí" for
 * "comió" counts.
 */
export function endingSlip(given: string, expected: string): boolean {
  return endingSlipWord(given, expected) >= 0;
}

/** Which word of the typed answer has the ending slip (see endingSlip), or -1 when there is none. */
export function endingSlipWord(given: string, expected: string): number {
  const g = stripAccents(normalize(given)).split(' ').filter(Boolean);
  if (!g.length || !expected) return -1;
  for (const raw of expected.split(/\s*(?:\||\s\/\s)\s*/).map(normalize).filter(Boolean)) {
    const accented = raw.split(' ');
    const r = accented.map(stripAccents);
    if (r.length !== g.length) continue;
    const diff = r.map((w, k) => (w === g[k] ? -1 : k)).filter((k) => k >= 0);
    if (diff.length !== 1) continue;
    const k = diff[0], a = g[k], b = r[k];
    let p = 0;
    while (p < a.length && p < b.length && a[p] === b[p]) p++;
    // Where the right word's ending starts (found on the accented word: "ías" and "íamos" need their accent).
    const e = endingStart(accented[k]);
    if (p >= 3 && p * 2 >= b.length && a.length - p <= 3 && b.length - p <= 3 && (e < 0 || p >= e)) return k;
  }
  return -1;
}
