import { SENTENCE_SHARE, laddersFor } from '../data/ladders';
import { topicsOf } from '../data/topics';
import type { Activity, AppState, Cefr, Region } from '../types';
import { withinLevel } from './platform/level';
import { eventSubject, isImpersonal } from '../data/verbUsage';
import { HABER_FORMS, VERBS, VERB_BY_INF, conjugate, getActiveVariety, hasTense, isCompound, parseExample, personsForTense, verbKey, type Tense, type Verb, type VerbExample } from '../data/verbs';
import { conjugateSimple } from '../data/conjugation';
import { GRAMMAR_DRILLS, type GrammarItem, type GrammarMode } from '../data/grammar';
import { regularPresent } from './answer';

export type ExKind = 'type' | 'choice' | 'match' | 'build' | 'listen' | 'fix' | 'translate' | 'context' | 'serEstar' | 'grammar' | 'extend';

export const EX_LABEL: Record<ExKind, string> = {
  type: 'Conjugate',
  choice: 'Choose the form',
  match: 'Match the pairs',
  build: 'Build the sentence',
  listen: 'Listen',
  fix: 'Fix the mistake',
  translate: 'Translate',
  context: 'In conversation',
  serEstar: 'Ser or estar?',
  grammar: 'Grammar',
  extend: 'Grow the sentence',
};

export interface SerEstarItem {
  before: string;
  after: string;
  answer: string;
  options: string[];
  en: string;
  why: string;
  person: number;
  verb: 'ser' | 'estar';
  /** The other verb is also possible with a different meaning (e.g. está simpática = being nice today). */
  ambiguous?: boolean;
}

export const SER_ESTAR: SerEstarItem[] = [
  { before: 'Mi piso', after: 'en Lavapiés.', answer: 'está', options: ['es', 'está'], en: 'My flat is in Lavapiés.', why: 'Location → estar.', person: 2, verb: 'estar' },
  { before: 'Mi piso', after: 'pequeño pero bonito.', answer: 'es', options: ['es', 'está'], en: 'My flat is small but pretty.', why: 'Characteristics → ser.', person: 2, verb: 'ser', ambiguous: true },
  { before: 'Yo', after: 'de Manchester.', answer: 'soy', options: ['soy', 'estoy'], en: 'I am from Manchester.', why: 'Origin → ser.', person: 0, verb: 'ser' },
  { before: 'Hoy', after: 'muy cansado.', answer: 'estoy', options: ['soy', 'estoy'], en: 'Today I am very tired.', why: 'Temporary state → estar.', person: 0, verb: 'estar' },
  { before: 'Carmen', after: 'muy simpática.', answer: 'es', options: ['es', 'está'], en: 'Carmen is very nice.', why: 'Personality → ser.', person: 2, verb: 'ser', ambiguous: true },
  { before: 'La farmacia', after: 'al lado del café.', answer: 'está', options: ['es', 'está'], en: 'The pharmacy is next to the café.', why: 'Location of a thing → estar.', person: 2, verb: 'estar' },
  { before: 'Javi', after: 'camarero.', answer: 'es', options: ['es', 'está'], en: 'Javi is a waiter.', why: 'Profession → ser.', person: 2, verb: 'ser' },
  { before: '¿Cómo', after: '? — Bien, gracias.', answer: 'estás', options: ['eres', 'estás'], en: 'How are you? — Fine, thanks.', why: 'How you are right now → estar.', person: 1, verb: 'estar' },
  { before: 'La fiesta', after: 'en casa de Marta.', answer: 'es', options: ['es', 'está'], en: 'The party is at Marta\'s place.', why: 'Where an EVENT takes place → ser (a classic exception!).', person: 2, verb: 'ser' },
  { before: 'Nosotros', after: 'en el metro.', answer: 'estamos', options: ['somos', 'estamos'], en: 'We are on the metro.', why: 'Location → estar.', person: 3, verb: 'estar' },
  { before: '', after: 'las ocho y media.', answer: 'Son', options: ['Son', 'Están'], en: 'It\'s half past eight.', why: 'Time → ser.', person: 5, verb: 'ser' },
  { before: 'El café', after: 'frío.', answer: 'está', options: ['es', 'está'], en: 'The coffee is cold (it\'s gone cold).', why: 'Condition right now → estar.', person: 2, verb: 'estar', ambiguous: true },
  { before: 'Mis vecinos', after: 'muy ruidosos.', answer: 'son', options: ['son', 'están'], en: 'My neighbours are very noisy (by nature).', why: 'A characteristic → ser.', person: 5, verb: 'ser', ambiguous: true },
  { before: 'Marta', after: 'contenta con su trabajo nuevo.', answer: 'está', options: ['es', 'está'], en: 'Marta is happy with her new job.', why: 'Emotion / state → estar.', person: 2, verb: 'estar' },
  { before: 'Hoy', after: 'lunes.', answer: 'es', options: ['es', 'está'], en: 'Today is Monday.', why: 'Days and dates → ser.', person: 2, verb: 'ser' },
  { before: 'La sopa', after: 'muy caliente.', answer: 'está', options: ['es', 'está'], en: 'The soup is very hot.', why: 'A current condition → estar.', person: 2, verb: 'estar', ambiguous: true },
  { before: 'Mi hermana', after: 'médica.', answer: 'es', options: ['es', 'está'], en: 'My sister is a doctor.', why: 'Profession → ser.', person: 2, verb: 'ser' },
  { before: 'El concierto', after: 'en el teatro.', answer: 'es', options: ['es', 'está'], en: 'The concert is (taking place) at the theatre.', why: 'Where an event happens → ser.', person: 2, verb: 'ser' },
  { before: 'Las llaves', after: 'en la mesa.', answer: 'están', options: ['son', 'están'], en: 'The keys are on the table.', why: 'Location of things → estar.', person: 5, verb: 'estar' },
  { before: '¿De dónde', after: '?', answer: 'eres', options: ['eres', 'estás'], en: 'Where are you from?', why: 'Origin → ser.', person: 1, verb: 'ser' },
  { before: 'Yo', after: 'muy contenta hoy.', answer: 'estoy', options: ['soy', 'estoy'], en: 'I\'m very happy today.', why: 'Mood right now → estar.', person: 0, verb: 'estar' },
  { before: 'La reunión', after: 'a las diez.', answer: 'es', options: ['es', 'está'], en: 'The meeting is at ten.', why: 'Time of an event → ser.', person: 2, verb: 'ser' },
  { before: 'Este restaurante', after: 'muy caro.', answer: 'es', options: ['es', 'está'], en: 'This restaurant is very expensive.', why: 'A characteristic → ser.', person: 2, verb: 'ser', ambiguous: true },
  { before: 'Los niños', after: 'dormidos.', answer: 'están', options: ['son', 'están'], en: 'The children are asleep.', why: 'A resulting state → estar.', person: 5, verb: 'estar' },
  { before: 'Mi abuelo', after: 'muy mayor.', answer: 'es', options: ['es', 'está'], en: 'My grandfather is very old.', why: 'Age as a characteristic → ser.', person: 2, verb: 'ser', ambiguous: true },
  { before: 'La tienda', after: 'cerrada.', answer: 'está', options: ['es', 'está'], en: 'The shop is closed.', why: 'A current state → estar.', person: 2, verb: 'estar' },
  { before: '', after: 'las tres de la tarde.', answer: 'Son', options: ['Son', 'Están'], en: 'It\'s three in the afternoon.', why: 'Telling the time → ser.', person: 5, verb: 'ser' },
  { before: 'Nosotros', after: 'de vacaciones.', answer: 'estamos', options: ['somos', 'estamos'], en: 'We\'re on holiday.', why: 'Estar de vacaciones — a temporary situation.', person: 3, verb: 'estar' },
  { before: 'Esta mesa', after: 'de madera.', answer: 'es', options: ['es', 'está'], en: 'This table is made of wood.', why: 'Material → ser.', person: 2, verb: 'ser' },
  { before: '¿Cómo', after: 'tu madre? — Bien, gracias.', answer: 'está', options: ['es', 'está'], en: 'How is your mother? — Fine, thanks.', why: 'How someone is doing → estar.', person: 2, verb: 'estar' },
  { before: 'Juan', after: 'aburrido: no hay nada que hacer.', answer: 'está', options: ['es', 'está'], en: 'Juan is bored: there\'s nothing to do.', why: 'Estar aburrido = to be bored (a feeling).', person: 2, verb: 'estar' },
  { before: 'Esta película', after: 'aburrida.', answer: 'es', options: ['es', 'está'], en: 'This film is boring.', why: 'Ser aburrido = to be boring (a characteristic).', person: 2, verb: 'ser', ambiguous: true },
  { before: 'Mi casa', after: 'cerca del metro.', answer: 'está', options: ['es', 'está'], en: 'My house is near the metro.', why: 'Location → estar.', person: 2, verb: 'estar' },
];

export type Exercise =
  | { kind: 'type' | 'choice' | 'listen'; verb: string; tense: Tense; person: number; options?: string[]; pronoun: string }
  | { kind: 'context'; verb: string; tense: 'present'; person: number; example: VerbExample }
  | { kind: 'match'; verb: string; tense: Tense; persons: number[]; pronouns: string[] }
  | { kind: 'build'; verb: string; example: VerbExample; tiles: string[] }
  | { kind: 'fix'; verb: string; example: VerbExample; wrong: string; options: string[] }
  | { kind: 'translate'; verb: string; example: VerbExample; options: string[] }
  | { kind: 'serEstar'; item: SerEstarItem }
  | { kind: 'grammar'; mode: Exclude<GrammarMode, 'ser-estar'>; index: number; item: GrammarItem }
  /** One step up a growing sentence: the sentence so far is shown and the student adds the next part. */
  | { kind: 'extend'; verb: string; tense: Tense; ladder: string; rung: number };

export type Rng = () => number;

export function shuffle<T>(arr: T[], rng: Rng = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const PRONOUN_CHOICES: string[][] = [['yo'], ['tú'], ['él', 'ella', 'usted'], ['nosotros', 'nosotras'], ['vosotros', 'vosotras'], ['ellos', 'ellas', 'ustedes']];
const IO_PRONOUN_CHOICES: string[][] = [['a mí'], ['a ti'], ['a él', 'a ella', 'a usted'], ['a nosotros'], ['a vosotros'], ['a ellos', 'a ellas', 'a ustedes']];

export function pronounFor(verb: Verb, person: number, rng: Rng = Math.random): string {
  if (isImpersonal(verb.inf)) return ''; // "llueve", never "él llueve"
  const subject = eventSubject(verb.inf, person); // "el accidente ___", "los accidentes ___": never "usted ocurre"
  if (subject) return subject;
  const vos = getActiveVariety() === 'argentina' && person === 1;
  if (vos) return verb.pronominal ? 'a vos' : 'vos';
  const list = (verb.pronominal ? IO_PRONOUN_CHOICES : PRONOUN_CHOICES)[person];
  return list[Math.floor(rng() * list.length)];
}

/** Distractors: other persons' forms plus the "regularised" mistake for irregular verbs. */
export function formOptions(verb: Verb, tense: Tense, person: number, region: Region, rng: Rng = Math.random, n = 4): string[] {
  const answer = conjugate(verb, tense, person);
  const pool = new Set<string>();
  if (tense === 'present' && getActiveVariety() === 'argentina' && person === 1 && !verb.pronominal) pool.add(verb.present[1]); // tú form as a distractor for vos
  if (tense === 'present' && verb.group !== 'regular' && !verb.pronominal) {
    const reg = regularPresent(verb.inf, person);
    // "ir" made regular is only an ending (o, es, en…), which reads as another word, not as a verb slip.
    if (reg !== answer && verb.inf.length > 2) pool.add(reg);
  }
  if (tense !== 'present' && tense !== 'progressive' && tense !== 'negative-imperative' && !isCompound(tense) && verb.group !== 'regular' && !verb.pronominal) {
    // The "regularised" mistake for irregular verbs in the simple tenses (tener → tení, ser → sé…).
    const reg = conjugateSimple({ inf: verb.inf, group: 'regular', present: verb.present }, tense, person);
    if (reg && reg !== answer) pool.add(reg);
  }
  for (const p of shuffle(personsForTense(tense, region), rng)) {
    const f = conjugate(verb, tense, p);
    if (f !== answer) pool.add(f);
  }
  if (tense === 'progressive' && !verb.pronominal) pool.add(`${['he', 'has', 'ha', 'hemos', 'habéis', 'han'][person]} ${verb.gerund}`);
  if (isCompound(tense) && tense !== 'perfect' && !verb.pronominal) {
    // The same person with haber in a neighbouring tense (había / habría / habrá hablado) is the natural slip.
    for (const other of ['pluperfect', 'conditional-perfect', 'future-perfect', 'perfect-subjunctive', 'pluperfect-subjunctive', 'perfect'] as const) if (other !== tense) pool.add(`${HABER_FORMS[other][person]} ${verb.participle}`);
  }
  if (tense === 'negative-imperative' && !verb.pronominal) {
    const affirmative = conjugate(verb, 'imperative', person); // "no habla" for "no hables" is the classic mistake
    if (affirmative) pool.add(`no ${affirmative}`);
    pool.add(`no ${verb.present[person]}`);
  }
  if (tense === 'perfect' && !verb.pronominal) pool.add(`${['estoy', 'estás', 'está', 'estamos', 'estáis', 'están'][person]} ${verb.participle}`);
  // Never offer a blank, the answer twice, or two options that read the same.
  const seen = new Set([answer.toLowerCase()]);
  const wrong = [...pool].filter((f) => { const k = f.trim().toLowerCase(); if (!k || seen.has(k)) return false; seen.add(k); return true; });
  return shuffle([answer, ...wrong.slice(0, n - 1)], rng);
}

/** The persons this verb really has a form for in this tense (gustar has no imperative, nobody has a "yo" command). */
export function personsWithForm(verb: Verb, tense: Tense, region: Region): number[] {
  return personsForTense(tense, region).filter((p) => !!conjugate(verb, tense, p));
}

/** Up to n persons whose forms all differ, so a matching exercise never has two identical tiles (yo hablaba / él hablaba). */
export function distinctPersons(verb: Verb, tense: Tense, region: Region, rng: Rng = Math.random, n = 4): number[] {
  const seen = new Set<string>(); const out: number[] = [];
  for (const p of shuffle(personsWithForm(verb, tense, region), rng)) {
    const f = conjugate(verb, tense, p).toLowerCase();
    if (seen.has(f)) continue;
    seen.add(f); out.push(p);
    if (out.length === n) break;
  }
  return out;
}

export function tokenize(sentence: string): string[] {
  return sentence.split(/\s+/).filter(Boolean);
}

export interface PlanInput {
  state: AppState;
  focus?: string[];
  tense: Tense;
  length?: number;
  now?: number;
  rng?: Rng;
  mode?: GrammarMode;
  /** The teacher's level ceiling for this student (null/undefined = none): verbs above it are never picked by the app. */
  maxLevel?: Cefr | null;
  /** The teacher's lowest level (null/undefined = none): the app's own picks start here. Verbs the student chose stay open. */
  minLevel?: Cefr | null;
  /** Gradual release: only these verbs may be picked (null = any). */
  allowed?: Set<string> | null;
  /** How long sentences get, 1 to 5 (see data/ladders.ts). Follows the student's level unless the teacher sets it. */
  sentence?: number;
  /** What the student loves (data/topics.ts): sentences come from these topics whenever there is one for the verb. */
  topics?: string[];
  /** Learning support "less typing": at most two typed forms and one typed gap; the rest become choosing, listening or tapping. */
  lessTyping?: boolean;
}

/** Picks which verbs to practise: due → weak → in-progress → new (by frequency, within level). */
export function pickVerbs(state: AppState, tense: Tense, count: number, now = Date.now(), maxLevel: Cefr | null = null, allowed: Set<string> | null = null, minLevel: Cefr | null = null): string[] {
  const region = state.profile?.region ?? 'spain';
  const persons = personsForTense(tense, region);
  // Frequency order; A2 verbs come later for A1 learners naturally (they rank lower). A teacher's ceiling removes verbs above it,
  // and her lowest level the ones below it.
  // Only verbs that have this tense at all (estar has no present progressive), so a session still gets its five.
  const eligible = VERBS.filter((v) => hasTense(v, tense) && (allowed ? allowed.has(v.inf) : withinLevel(v.level, maxLevel, minLevel))).sort((a, b) => a.frequencyRank - b.frequencyRank);
  const info = eligible.map((v) => {
    const cards = persons.map((p) => state.srs[verbKey(v.inf, tense, p)]).filter(Boolean);
    const attempts = cards.reduce((a, c) => a + c!.attempts, 0);
    const correct = cards.reduce((a, c) => a + c!.correct, 0);
    const due = cards.some((c) => c!.attempts > 0 && c!.due <= now);
    return { inf: v.inf, attempts, acc: attempts ? correct / attempts : 1, due };
  });
  const due = info.filter((i) => i.due).map((i) => i.inf);
  const weak = info.filter((i) => i.attempts >= 2 && i.acc < 0.75 && !due.includes(i.inf)).sort((a, b) => a.acc - b.acc).map((i) => i.inf);
  const started = info.filter((i) => i.attempts > 0 && !due.includes(i.inf) && !weak.includes(i.inf)).map((i) => i.inf);
  const fresh = info.filter((i) => i.attempts === 0).map((i) => i.inf);
  // Mix: never more than 2 brand-new verbs per session so new forms stick.
  const out: string[] = [];
  for (const list of [due, weak, fresh.slice(0, 2), started, fresh.slice(2)]) for (const v of list) if (out.length < count && !out.includes(v)) out.push(v);
  return out;
}

const KIND_PREF: Record<Activity, ExKind[]> = {
  games: ['match', 'choice'],
  writing: ['type', 'build'],
  audio: ['listen'],
  stories: ['context', 'translate'],
  visual: ['match', 'build'],
  speaking: ['context'],
};

/** Builds a varied session. Preferences tilt the mix but every learner sees every kind. */
export function buildSession({ state, focus, tense, length = 12, now = Date.now(), rng = Math.random, mode, maxLevel = null, minLevel = null, allowed = null, sentence, topics, lessTyping }: PlanInput): Exercise[] {
  const region = state.profile?.region ?? 'spain';
  if (mode === 'ser-estar') {
    const items = shuffle(SER_ESTAR, rng).slice(0, Math.min(length, SER_ESTAR.length));
    const mixed: Exercise[] = items.map((item) => ({ kind: 'serEstar', item }));
    // Interleave a couple of conjugation items for ser/estar themselves.
    mixed.splice(3, 0, { kind: 'match', verb: 'ser', tense: 'present', persons: distinctPersons(VERB_BY_INF.ser, 'present', region, rng), pronouns: [] });
    mixed.splice(7, 0, { kind: 'match', verb: 'estar', tense: 'present', persons: distinctPersons(VERB_BY_INF.estar, 'present', region, rng), pronouns: [] });
    return fillPronouns(mixed, rng);
  }
  if (mode) {
    // The other grammar drills: items within the student's level ceiling, shuffled.
    const inLevel = GRAMMAR_DRILLS[mode].map((item, index) => ({ item, index })).filter((x) => withinLevel(x.item.level, maxLevel));
    // Items built on verbs from the verb bank: on gradual release, the ones whose verbs are open to the student. A few
    // others join in only when too few are open for a drill.
    const open = (x: { item: GrammarItem }) => !allowed || !x.item.verbs?.length || x.item.verbs.every((v) => allowed.has(v));
    const mine = inLevel.filter(open);
    const all = mine.length >= Math.min(6, inLevel.length) ? mine : [...mine, ...inLevel.filter((x) => !open(x)).slice(0, Math.min(6, inLevel.length) - mine.length)];
    // Shorter sentences at the lower sentence levels; when there are not enough short ones, the next shortest join in.
    const words = (x: { item: GrammarItem }) => `${x.item.before} ${x.item.after}`.trim().split(/\s+/).length + 1;
    const cap = sentence ? [6, 8, 10, 13, 99][Math.max(1, Math.min(5, sentence)) - 1] : 99;
    const short = all.filter((x) => words(x) <= cap);
    const pool = short.length >= Math.min(length, all.length) ? short : [...short, ...all.filter((x) => words(x) > cap).sort((a, b) => words(a) - words(b)).slice(0, Math.min(length, all.length) - short.length)];
    // With a lowest level, items at it come first; lower ones only fill the set (the student chose this drill).
    const dealt = shuffle(pool, rng);
    const ordered = minLevel ? [...dealt.filter((x) => withinLevel(x.item.level, null, minLevel)), ...dealt.filter((x) => !withinLevel(x.item.level, null, minLevel))] : dealt;
    // Options in a new order each time, so the right one is never always in the same place.
    return ordered.slice(0, Math.min(length, pool.length)).map((x) => ({ kind: 'grammar' as const, mode, index: x.index, item: { ...x.item, options: shuffle(x.item.options, rng) } }));
  }

  // Only verbs that have a form in this tense; a focus list that has none falls back to the app's own pick.
  const usable = (list: string[]) => list.filter((v) => VERB_BY_INF[v] && personsWithForm(VERB_BY_INF[v], tense, region).length > 0);
  let verbs = focus?.length ? usable(focus) : [];
  if (!verbs.length) verbs = usable(pickVerbs(state, tense, 5, now, maxLevel, allowed, minLevel));
  if (!verbs.length) verbs = usable(pickVerbs(state, tense, 5, now, null, null));
  if (!verbs.length) return [];
  const prefs = state.profile?.activities ?? [];
  const base: ExKind[] = ['choice', 'type', 'match', 'listen', 'fix', 'type', 'choice', 'build'];
  if (tense === 'present') base.push('context', 'translate', 'context');
  const kinds: ExKind[] = [...base];
  for (const a of prefs) for (const k of KIND_PREF[a]) if (tense === 'present' || !['context', 'translate', 'build', 'fix'].includes(k)) kinds.push(k);

  const out: Exercise[] = [];
  let i = 0;
  // Progression within a session: recognition first, production later.
  const order = (k: ExKind) => ({ match: 0, choice: 1, listen: 2, translate: 3, fix: 4, build: 5, context: 6, type: 7, serEstar: 1, grammar: 1, extend: 8 })[k];
  // Always a full session: when one round of kinds is not enough, deal another.
  let deck = shuffle(kinds, rng);
  while (deck.length < length) deck = [...deck, ...shuffle(kinds, rng)];
  // From words to sentences: the higher the student's step, the more of the session uses the verb inside a
  // sentence instead of on its own. Example sentences exist for the present; other tenses lean on growing sentences.
  const share = sentence ? SENTENCE_SHARE[Math.max(1, Math.min(5, Math.round(sentence))) - 1] : null;
  if (share !== null && tense === 'present') {
    const deal = (list: ExKind[], n: number) => { let d: ExKind[] = []; while (d.length < n) d = [...d, ...shuffle(list, rng)]; return d.slice(0, n); };
    const inSentence = Math.round(length * share);
    deck = [...deal(['context', 'build', 'fix', 'translate'], inSentence), ...deal(['choice', 'type', 'match', 'listen', 'type', 'choice'], length - inSentence)];
  }
  // Sentences are for words the student already knows: a verb answered right most of the time goes into them first.
  const knows = (inf: string) => {
    const cards = personsWithForm(VERB_BY_INF[inf], tense, region).map((p) => state.srs[verbKey(inf, tense, p)]).filter(Boolean);
    const attempts = cards.reduce((a, c) => a + c!.attempts, 0);
    return attempts >= 6 && cards.reduce((a, c) => a + c!.correct, 0) / attempts >= 0.8;
  };
  const known = share === null ? [] : (focus?.length ? verbs : VERBS.filter((v) => (allowed ? allowed.has(v.inf) : withinLevel(v.level, maxLevel, minLevel))).sort((a, b) => a.frequencyRank - b.frequencyRank).map((v) => v.inf)).filter((inf) => VERB_BY_INF[inf] && knows(inf)).slice(0, 4);
  // Personal topics: sentences about what the student loves. Most sentence questions use one when the verb has it,
  // and a sentence question whose verb has none often swaps to a verb that does (among the verbs the student may use).
  const mine = topicsOf(topics);
  const themed: Record<string, VerbExample[]> = {};
  for (const t of mine) for (const [inf, list] of Object.entries(t.examples)) {
    const v = VERB_BY_INF[inf]; if (!v || (allowed ? !allowed.has(inf) : !withinLevel(v.level, maxLevel, minLevel))) continue;
    const ok = list.filter((e) => (region !== 'mexico' || e.person !== 4) && parseExample(e).answer.toLowerCase() === v.present[e.person]);
    if (ok.length) themed[inf] = [...(themed[inf] ?? []), ...ok];
  }
  const themedVerbs = Object.keys(themed);
  let k = 0;
  const lighter = (list: ExKind[]) => {
    if (!lessTyping) return list;
    let typed = 0, gaps = 0;
    return list.map((k, n): ExKind => (k === 'type' ? (++typed <= 2 ? k : n % 2 ? 'listen' : 'choice') : k === 'context' ? (++gaps <= 1 ? k : n % 2 ? 'build' : 'fix') : k));
  };
  const picks = lighter(deck.slice(0, length)).sort((a, b) => order(a) - order(b));
  for (const kind of picks) {
    let inf = known.length && ['context', 'build', 'fix', 'translate'].includes(kind) ? known[k++ % known.length] : verbs[i++ % verbs.length];
    const wantsSentence = ['context', 'build', 'fix', 'translate'].includes(kind) && tense === 'present';
    if (wantsSentence && themedVerbs.length && !themed[inf] && !focus?.length && rng() < 0.6) inf = themedVerbs[Math.floor(rng() * themedVerbs.length)];
    const verb = VERB_BY_INF[inf];
    const persons = personsWithForm(verb, tense, region);
    const examples = verb.examples.filter((e) => e.person >= 0 && (region !== 'mexico' || e.person !== 4) && !!parseExample(e).answer && !!verb.present[e.person]);
    const own = wantsSentence && themed[inf] && rng() < 0.8 ? themed[inf] : null;
    const ex = own ? own[Math.floor(rng() * own.length)] : examples.length ? examples[Math.floor(rng() * examples.length)] : undefined;
    const person = persons[Math.floor(rng() * persons.length)];
    const typedForm: Exercise = { kind: 'type', verb: inf, tense, person, pronoun: '' };
    // When a question cannot be made (no example sentence, too few forms) it becomes a typed form; with "less typing"
    // on, a choice between forms instead.
    const typed: Exercise = (() => {
      if (!lessTyping) return typedForm;
      const options = formOptions(verb, tense, person, region, rng);
      return options.length >= 2 ? { kind: 'choice', verb: inf, tense, person, options, pronoun: '' } : typedForm;
    })();
    const needsExample = ['context', 'build', 'fix', 'translate'].includes(kind);
    if (needsExample && (!ex || tense !== 'present')) { out.push(typed); continue; }
    switch (kind) {
      case 'type':
        out.push(typedForm);
        break;
      case 'choice':
      case 'listen': {
        const options = formOptions(verb, tense, person, region, rng);
        out.push(options.length >= 2 ? { kind, verb: inf, tense, person, options, pronoun: '' } : typed);
        break;
      }
      case 'match': {
        const ps = distinctPersons(verb, tense, region, rng);
        out.push(ps.length >= 3 ? { kind, verb: inf, tense, persons: ps, pronouns: [] } : typed);
        break;
      }
      case 'context':
        out.push({ kind, verb: inf, tense: 'present', person: ex!.person, example: ex! });
        break;
      case 'build':
        out.push({ kind, verb: inf, example: ex!, tiles: shuffle(tokenize(parseExample(ex!).plain), rng) });
        break;
      case 'fix': {
        const right = verb.present[ex!.person];
        // The mistake is always a real form of this same verb for another person (Ellos «vamos»), never an
        // invented form or a word that is not a verb.
        const real = new Set(verb.present);
        const wrongs = formOptions(verb, 'present', ex!.person, region, rng).filter((f) => f !== right && real.has(f));
        if (!wrongs.length) { out.push(typed); break; }
        out.push({ kind, verb: inf, example: ex!, wrong: wrongs[0], options: shuffle([right, ...(wrongs.length > 1 ? wrongs.slice(1, 3) : wrongs)], rng) });
        break;
      }
      case 'translate': {
        const pe = parseExample(ex!);
        const wrongForms = formOptions(verb, 'present', ex!.person, region, rng).filter((f) => f.toLowerCase() !== pe.answer.toLowerCase()).slice(0, 2);
        if (!wrongForms.length) { out.push(typed); break; }
        const sentences = wrongForms.map((w) => pe.before + (pe.answer[0] === pe.answer[0].toUpperCase() ? w[0].toUpperCase() + w.slice(1) : w) + pe.after);
        out.push({ kind, verb: inf, example: ex!, options: shuffle([pe.plain, ...sentences], rng) });
        break;
      }
      default:
        out.push(typed);
        break;
    }
  }
  // The session ends with a growing sentence in this tense: one step for each sentence level the student is on.
  // On gradual release, only a sentence whose verb the teacher has released.
  const ladders = laddersFor(tense).filter((l) => !allowed || allowed.has(l.verb));
  if (ladders.length && sentence !== 0) {
    // A sentence built on one of the verbs being practised, when there is one.
    const onVerbs = ladders.filter((l) => verbs.includes(l.verb));
    // A growing sentence about what the student loves, when there is one in this tense.
    const loved = mine.flatMap((t) => t.ladders).filter((l) => l.tense === tense && VERB_BY_INF[l.verb] && (allowed ? allowed.has(l.verb) : withinLevel(VERB_BY_INF[l.verb].level, maxLevel)));
    const from = loved.length && rng() < 0.75 ? loved : onVerbs.length ? onVerbs : ladders;
    const ladder = from[Math.floor(rng() * from.length)];
    // Less typing (learning support): only the first two steps, which are short (the verb, then a time word).
    const top = Math.max(1, Math.min(ladder.rungs.length, sentence ?? 2, lessTyping ? 2 : 5));
    for (let r = 0; r < top; r++) out.push({ kind: 'extend', verb: ladder.verb, tense, ladder: ladder.id, rung: r });
    // Tenses with no example sentences get a second growing sentence at the higher steps, so they too move into sentences.
    const second = !lessTyping && tense !== 'present' && (sentence ?? 0) >= 4 ? from.find((l) => l.id !== ladder.id) ?? ladders.find((l) => l.id !== ladder.id) : undefined;
    if (second) for (let r = 0; r < top; r++) out.push({ kind: 'extend', verb: second.verb, tense, ladder: second.id, rung: r });
  }
  return fillPronouns(out, rng);
}

function fillPronouns(list: Exercise[], rng: Rng): Exercise[] {
  return list.map((e) => {
    if (e.kind === 'type' || e.kind === 'choice' || e.kind === 'listen') return { ...e, pronoun: pronounFor(VERB_BY_INF[e.verb], e.person, rng) };
    if (e.kind === 'match') return { ...e, pronouns: e.persons.map((p) => pronounFor(VERB_BY_INF[e.verb], p, rng)) };
    return e;
  });
}

export function cardKeyFor(e: Exercise): { key: string; person: number; tense: Tense } | null {
  switch (e.kind) {
    case 'type': case 'choice': case 'listen': return { key: verbKey(e.verb, e.tense, e.person), person: e.person, tense: e.tense };
    case 'context': case 'build': case 'fix': case 'translate': return { key: verbKey(e.verb, 'present', e.example.person), person: e.example.person, tense: 'present' };
    case 'serEstar': return { key: verbKey(e.item.verb, 'present', e.item.person), person: e.item.person, tense: 'present' };
    case 'grammar': return { key: `grammar:${e.mode}|${e.index}`, person: 0, tense: 'present' };
    case 'match': return null;
    case 'extend': return { key: `ladder:${e.ladder}|${e.rung}`, person: 0, tense: e.tense };
  }
}
