import { TENSES, VERBS, VERB_BY_INF, conjugate, type Tense, type Verb } from '../data/verbs';
import { regularPresentForms } from '../data/conjugation';
import { VOCAB, type VocabItem } from '../data/vocab';
import type { Cefr } from '../types';
import { formOptions, shuffle, tokenize, type Rng } from './exercises';
import { levenshtein, normalize, stripAccents } from './answer';
import { withinLevel } from './platform/level';

// ───────────────────────────────────────────────────────────────
// Homework from a teacher's own material. The text is split into
// sentences, every verb form the app knows (all tenses of the whole
// bank) is spotted, vocabulary from the app's bank is matched, and
// exercises are built from the document's own sentences: gap-fills on
// the verbs, sentence building, dictation, vocabulary meaning, plus the
// teacher's open questions. Pure functions; the UI and the runner use
// them. Nothing is sent to any service.
// ───────────────────────────────────────────────────────────────

/** `bare`: a gustar-type verb's form without its pronoun (duelen, gustó). It is counted as the verb, but it is never a
 * gap: its person is who likes or hurts, which the bare word does not say, and the options would all carry a pronoun. */
export interface FormHit { inf: string; tense: Tense; person: number; bare?: true }
export interface SentenceAnalysis { text: string; tokens: string[]; hits: { index: number; span: number; form: string; analyses: FormHit[] }[] }
export interface VocabHit { item: VocabItem; sentence: number }
export interface MaterialAnalysis {
  words: number;
  sentences: SentenceAnalysis[];
  /** Verbs found, most frequent first, with the tenses they appear in. */
  verbs: { inf: string; en: string; count: number; tenses: Tense[] }[];
  /** How many hits per tense. */
  tenses: { id: Tense; label: string; count: number }[];
  /** Forms whose sentence does not say whether they are present or past (hablamos with no time word): no tense, no gap. */
  untimed: string[];
  /** gustar-type forms without their pronoun (gustan, duelen): counted for the verb, but no tense and no gap. */
  bare: string[];
  vocab: VocabHit[];
}

export type MaterialItem =
  | { kind: 'cloze'; before: string; after: string; answer: string; options: string[]; inf: string; tense: Tense; person: number; en: string }
  | { kind: 'build'; sentence: string; tiles: string[] }
  | { kind: 'dictation'; sentence: string }
  | { kind: 'vocab'; es: string; en: string; options: string[]; id: string }
  | { kind: 'question'; prompt: string }
  /** From a lesson: a sentence with ___ and the answer to type (alternatives separated by |). */
  | { kind: 'gap'; sentence: string; answer: string }
  /** From a lesson: a question with options to choose from. */
  | { kind: 'choice'; prompt: string; options: string[]; answer: string };
export type MaterialKind = MaterialItem['kind'];
export const MATERIAL_KIND_LABEL: Record<MaterialKind, string> = { cloze: 'Fill the gap (verbs)', build: 'Build the sentence', dictation: 'Dictation', vocab: 'Vocabulary meaning', question: 'Teacher’s question', gap: 'Fill the gap', choice: 'Choose the answer' };

export interface MaterialSet {
  /** The document's name or the teacher's title. */
  title: string;
  /** The first lines, for the student's context (never the whole document). */
  excerpt: string;
  source: 'pdf' | 'docx' | 'txt' | 'paste';
  words: number;
  items: MaterialItem[];
}

// ── Form index: every surface form the app can conjugate → analyses ──

let FORM_INDEX: Map<string, FormHit[]> | null = null;
/** Built once, lazily: ~20k forms across the bank and every tense, lower-case, accents kept. */
export function formIndex(): Map<string, FormHit[]> {
  if (FORM_INDEX) return FORM_INDEX;
  const idx = new Map<string, FormHit[]>();
  const add = (form: string, inf: string, tense: Tense, person: number, bare = false) => {
    if (!form) return;
    const key = form.toLowerCase();
    const list = idx.get(key) ?? [];
    if (!list.some((h) => h.inf === inf && h.tense === tense && h.person === person)) list.push({ inf, tense, person, ...(bare ? { bare: true as const } : {}) });
    idx.set(key, list);
  };
  for (const v of VERBS) {
    // A gustar-type verb is conjugated with its pronoun (me duele), but a text also has it bare and in the plural
    // ("le duelen las rodillas", "dolió"): those are found too, marked bare, and only where the verb has the tense
    // (gustar has no command, so "no guste" is not gustar).
    const bare = v.pronominal ? { ...v, pronominal: false, present: regularPresentForms(v.inf, v.group) as Verb['present'] } : null;
    for (const t of TENSES) {
      for (let p = 0; p < 6; p++) {
        try { add(conjugate(v, t.id, p, 'spain'), v.inf, t.id, p); } catch { continue; }
      }
      if (bare) for (const p of [2, 5]) if (conjugate(v, t.id, p, 'spain')) add(conjugate(bare, t.id, p, 'spain'), v.inf, t.id, p, true);
    }
  }
  FORM_INDEX = idx;
  return idx;
}

/** Forms that are usually something else in a text (nouns, prepositions, adverbs), so they are never gap-fill targets. */
export const AMBIGUOUS_FORMS = new Set(['como', 'para', 'nada', 'vino', 'trabajo', 'estudio', 'cambio', 'paso', 'juego', 'pago', 'cuenta', 'cena', 'era', 'sobre', 'entre', 'baja', 'bajo', 'muestra', 'prueba', 'pregunta', 'compra', 'carga', 'firma', 'visita', 'viaje', 'gasto', 'uso', 'ayuda', 'duda', 'lucha', 'forma', 'apoyo', 'medida', 'canto', 'baile', 'cocina', 'camino', 'grito', 'saludo', 'habla', 'puesto', 'hecho', 'dicho', 'visto', 'escrito', 'vuelta', 'vista', 'salida', 'llamada', 'mira', 'lista', 'cola', 'seca', 'parte', 'cruce', 'meta', 'manda', 'ande', 'sea', 'fuera', 'cuesta', 'costa', 'volar', 'deje', 'espera', 'falta', 'fin', 'vale', 've', 'di', 'sal', 'sé', 'ten', 'pon', 'haz', 'ven', 'mando', 'parado', 'quedo', 'resto', 'toca', 'tocar', 'marca', 'plantea', 'entrada', 'subida', 'bajada']);

// ── A form in its sentence ──
// Some forms are two things at once: hablamos is the present and the preterite, viste is ver in the past and vestir in
// the present, tenía is yo and él / ella, tenga is the subjunctive and an usted command. The sentence decides. When it
// cannot say whether a form is present or past, the form is not a gap and counts for no tense: a wrong label
// ("Anoche ___ en un restaurante", present) is worse than a missing gap.

type Side = 'present' | 'preterite';
const PAST_TENSES = new Set<Tense>(['preterite', 'imperfect', 'pluperfect']);
const NOW_TENSES = new Set<Tense>(['present', 'progressive']);
const TIME_NOUN = /^(días?|semanas?|mes(es)?|años?|veranos?|inviernos?|otoños?|primaveras?|mañanas?|tardes?|noches?|fin|fines|horas?|minutos?|ratos?|momentos?|siglos?|décadas?|cursos?|tiempo|vez|veces|lunes|martes|miércoles|jueves|viernes|sábados?|domingos?)$/;
const AMOUNT = /^(\d+|un|una|unos|unas|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|veinte|treinta|cuarenta|cincuenta|cien|mil|medio|media|mucho|muchos|mucha|muchas|poco|pocos|pocas|varios|varias|algunos|algunas|bastante|bastantes)$/;
const PAST_WORDS = ['ayer', 'anoche', 'anteayer', 'antier', 'antenoche', 'anteanoche', 'de repente', 'de pronto', 'el otro día'];
const NOW_WORDS = ['siempre', 'normalmente', 'generalmente', 'habitualmente', 'frecuentemente', 'actualmente', 'ahora', 'nunca', 'a menudo', 'a veces', 'con frecuencia', 'de vez en cuando', 'hoy en día', 'hoy día', 'rara vez', 'en este momento', 'desde hace'];
const CLAUSE_WORDS = new Set(['que', 'y', 'e', 'pero', 'porque', 'cuando', 'donde', 'mientras', 'aunque', 'si', 'o', 'u', 'ni', 'pues', 'sino', 'qué', 'dónde', 'cuándo', 'cómo', 'quién', 'quiénes', 'cuál', 'cuáles', 'cuánto', 'cuánta', 'cuántos', 'cuántas']);
const PREPS = new Set(['a', 'al', 'ante', 'bajo', 'con', 'contra', 'de', 'del', 'desde', 'durante', 'en', 'entre', 'hacia', 'hasta', 'para', 'por', 'según', 'sin', 'sobre', 'tras']);
const SING_DET = new Set(['el', 'la', 'un', 'una', 'mi', 'tu', 'su', 'este', 'esta', 'ese', 'esa', 'aquel', 'aquella', 'nuestro', 'nuestra', 'vuestro', 'vuestra']);
const DET = new Set([...SING_DET, 'los', 'las', 'unos', 'unas', 'mis', 'tus', 'sus', 'nuestros', 'nuestras', 'estos', 'estas', 'esos', 'esas']);
const PRONOUN: Record<string, number> = { yo: 0, tú: 1, vos: 1, él: 2, ella: 2, usted: 2, nosotros: 3, nosotras: 3, vosotros: 4, vosotras: 4, ellos: 5, ellas: 5, ustedes: 5 };
/** The pronoun right before a form and the persons it goes with: "se viste" is vestir (él / ella). "Te viste" can be
 * either ("¿Te viste en el espejo?", "Tu madre te viste"), so only "se" settles it. */
const CLITIC: Record<string, number[]> = { se: [2, 5] };
/** Object pronouns: never a subject, even when one opens a sentence ("Te llamé porque tenía…"). */
const OBJECT_PRONOUNS = new Set(['me', 'te', 'se', 'lo', 'la', 'le', 'los', 'las', 'les', 'nos', 'os']);
/** Words after which a verb's tense can differ from the rest of the sentence's ("Creo que ganamos", "No sé dónde vivimos"). */
const TENSE_BREAKS = new Set(['que', 'qué', 'dónde', 'donde', 'cuándo', 'cómo', 'quién', 'quiénes', 'cuál', 'cuáles', 'cuánto', 'cuánta', 'cuántos', 'cuántas', 'porque', 'aunque', 'pero', 'si', 'sino', 'pues']);
/** Words that make a command impossible right after them: the subjunctive follows ("que tenga", "ojalá venga"). */
const SUBJ_TRIGGERS = new Set(['que', 'ojalá', 'quizás', 'quizá', 'vez', 'cuando', 'aunque', 'mientras', 'hasta', 'si']);
/** Words that open a sentence without being a name ("Ayer tenía…" is not someone called Ayer). */
const OPENERS = new Set(['ayer', 'hoy', 'anoche', 'mañana', 'antes', 'después', 'luego', 'entonces', 'ahora', 'siempre', 'nunca', 'jamás', 'también', 'tampoco', 'ya', 'aquí', 'allí', 'allá', 'ahí', 'todavía', 'aún', 'casi', 'solo', 'sólo', 'pronto', 'tarde', 'temprano', 'así', 'además', 'quizás', 'quizá', 'ojalá', 'primero', 'bueno', 'pues', 'claro', 'sí', 'no', 'incluso', 'apenas']);

interface Context { raw: string[]; clean: string[]; cues: { at: number; side: Side }[]; phrase: Set<number>; /** "hoy", "este año", "esta noche": a time that says neither present nor past. */ open: Set<number> }
const CONTEXTS = new WeakMap<SentenceAnalysis, Context>();

/** The time words of a sentence ("ayer", "el año pasado", "cada día", "los domingos", "hace dos años") and which side each points to. */
function contextOf(s: SentenceAnalysis): Context {
  const known = CONTEXTS.get(s);
  if (known) return known;
  const raw = s.tokens;
  const clean = raw.map(cleanToken);
  const cues: Context['cues'] = [];
  const phrase = new Set<number>(); // the words of "hace dos años": "hace" is not a present verb there
  const open = new Set<number>();
  const has = (i: number, words: string) => words.split(' ').every((w, k) => clean[i + k] === w);
  for (let i = 0; i < clean.length; i++) {
    const w = clean[i], prev = clean[i - 1] ?? '', next = clean[i + 1] ?? '', third = clean[i + 2] ?? '';
    const cue = (side: Side) => cues.push({ at: i, side });
    if (PAST_WORDS.some((p) => has(i, p))) cue('preterite');
    else if (NOW_WORDS.some((p) => has(i, p))) cue('present');
    else if (w === 'cada' && (TIME_NOUN.test(next) || (AMOUNT.test(next) && TIME_NOUN.test(third)))) cue('present'); // cada día, cada dos semanas
    else if ((has(i, 'todos los') || has(i, 'todas las')) && TIME_NOUN.test(third)) cue('present');
    else if ((w === 'los' && /^(lunes|martes|miércoles|jueves|viernes|sábados|domingos|fines)$/.test(next)) || (has(i, 'por las') && /^(mañanas|tardes|noches)$/.test(third))) cue('present');
    else if (/^(pasad[oa]s?|anterior(es)?)$/.test(w) && (TIME_NOUN.test(prev) || (w.startsWith('pasad') && next !== 'mañana' && TIME_NOUN.test(next)))) cue('preterite'); // el año pasado, la semana pasada
    else if (/^aquel(la|los|las)?$/.test(w) && TIME_NOUN.test(next)) cue('preterite');
    else if (has(i, 'una vez')) { if (['a', 'al', 'por', 'cada'].includes(third)) cue('present'); else if (!['que', 'más'].includes(third)) cue('preterite'); } // una vez al mes / una vez
    else if (w === 'en' && [next, has(i + 1, 'el año') ? clean[i + 3] ?? '' : ''].some((y) => /^(1[5-9]|20)\d\d$/.test(y) && Number(y) < new Date().getFullYear())) cue('preterite'); // en 2019 (a year gone by)
    else if (w === 'desde' && /^(1[5-9]|20)\d\d$/.test(next) && !clean.includes('hasta')) cue('present'); // desde 2015 (not "desde 2015 hasta 2018")
    else if ((w === 'mañana' && !['la', 'esta', 'esa', 'aquella', 'una', 'cada', 'toda', 'media', 'buena', 'misma', 'de'].includes(prev)) || /^próxim[oa]s?$/.test(w)) cue('present');
    else if (w === 'hoy' || (/^(este|esta|estos|estas)$/.test(w) && TIME_NOUN.test(next))) open.add(i); // "Hoy trabajamos", "Este año vivimos": either
    else if (w === 'hace') {
      // "Hace dos años vivimos en Lima" is the past; "desde hace dos años" is up to now; "hace dos años que…" can be either.
      let j = i + 1;
      if (clean[j] === 'ya') j++;
      const unit = /^(años?|mes(es)?|semanas?|días?|horas?|minutos?|segundos?|siglos?|décadas?|ratos?|momentos?|tiempo)$/;
      let end = -1;
      if (AMOUNT.test(clean[j] ?? '') && unit.test(clean[j + 1] ?? '')) end = j + 2;
      else if (/^(años|meses|semanas|días|horas|minutos|siglos|décadas|tiempo|rato)$/.test(clean[j] ?? '')) end = j + 1;
      else if (/^(poco|mucho)$/.test(clean[j] ?? '') && (j + 1 >= clean.length || /[,;:.]$/.test(raw[j]) || clean[j + 1] === 'que' || (formIndex().has(clean[j + 1]) && !AMBIGUOUS_FORMS.has(clean[j + 1])))) end = j + 1;
      if (end > 0) {
        for (let k = i; k < end; k++) phrase.add(k);
        if (prev === 'desde') cue('present');
        else if (clean[end] !== 'que') cue('preterite');
      }
    }
  }
  const ctx = { raw, clean, cues, phrase, open };
  CONTEXTS.set(s, ctx);
  return ctx;
}

/** The clause around token `at`: from the last comma or linking word (que, y, cuando…) before it to the next one after it. */
function clauseOf(raw: string[], clean: string[], at: number, span = 1): [number, number] {
  let from = 0;
  for (let k = at - 1; k >= 0; k--) {
    if (/[,;:]$/.test(raw[k]) || CLAUSE_WORDS.has(clean[k])) { from = k + 1; break; }
    if (/^[¡¿«(]/.test(raw[k])) { from = k; break; }
  }
  let to = clean.length;
  for (let k = at + span - 1; k < clean.length; k++) {
    if (k > at + span - 1 && (CLAUSE_WORDS.has(clean[k]) || /^[¡¿«(]/.test(raw[k]))) { to = k; break; }
    if (/[,;:]$/.test(raw[k])) { to = k + 1; break; }
  }
  return [from, to];
}

/** A hit that is really a verb here: not a form that is usually something else, not a noun after "el" (el desayuno), not the "hace" of "hace dos años". */
const isVerbHere = (c: Context, x: SentenceAnalysis['hits'][number]) =>
  !AMBIGUOUS_FORMS.has(x.form) && !(x.index > 0 && DET.has(c.clean[x.index - 1])) && !c.phrase.has(x.index);

/**
 * Whether the form at `s.hits[h]` is the present or the preterite (hablamos, cenamos, viste), from its sentence. The
 * form's own clause is read first (its time words, then its other verbs), then the time words of the whole sentence ("ayer", "el año pasado",
 * "hace dos años", "en 2019", "una vez", "de repente" → preterite; "cada día", "todos los años", "los domingos",
 * "siempre", "normalmente", "a menudo", "nunca", "ahora", "hoy en día", "desde hace", "desde 2015", "mañana" → present), then the
 * other verbs whose tense is clear (fuimos, pasó, éramos → preterite; es, vive, está → present). Null when nothing
 * says, or when what decides points both ways. So "Siempre hablamos de lo que pasó ayer" is present: "siempre" is in
 * the clause of "hablamos", "ayer" and "pasó" belong to "lo que pasó ayer".
 */
export function presentOrPreterite(s: SentenceAnalysis, h: number): Side | null {
  const c = contextOf(s);
  const hit = s.hits[h];
  const verbs: Context['cues'] = [];
  s.hits.forEach((x, j) => {
    if (j === h || !isVerbHere(c, x)) return;
    if (x.analyses.every((a) => PAST_TENSES.has(a.tense))) verbs.push({ at: x.index, side: 'preterite' });
    else if (x.analyses.some((a) => NOW_TENSES.has(a.tense)) && !x.analyses.some((a) => PAST_TENSES.has(a.tense))) verbs.push({ at: x.index, side: 'present' });
  });
  const [from, to] = clauseOf(c.raw, c.clean, hit.index, hit.span);
  const inClause = (at: number) => at >= from && at < to;
  // Each step either decides, finds the clues pointing both ways (null), or says nothing and passes to the next.
  const steps = [c.cues.filter((x) => inClause(x.at)), verbs.filter((x) => inClause(x.at))];
  for (const list of steps) {
    const sides = new Set(list.map((x) => x.side));
    if (sides.size > 1) return null;
    if (sides.size === 1) return [...sides][0];
  }
  // Then the rest of the sentence, but not when the form's own clause has a time of its own ("Esta noche cenamos en casa
  // porque anoche cenamos fuera"). Its time words first ("Ayer fuimos al cine y cenamos fuera"); then its other verbs,
  // only when no word that can change the tense stands between them ("Llegamos a Madrid y fuimos al hotel", but not
  // "Creo que ganamos": "creo" says nothing about "ganamos").
  if ([...c.open].some(inClause)) return null;
  const sides = new Set(c.cues.map((x) => x.side));
  if (sides.size) return sides.size === 1 ? [...sides][0] : null;
  if (c.clean.some((w) => TENSE_BREAKS.has(w))) return null;
  const others = new Set(verbs.map((x) => x.side));
  return others.size === 1 ? [...others][0] : null;
}

/**
 * Whether the form at token `i` (tenga, venga, lea; habla) can be a command here. 'command' when it opens the sentence
 * or follows a comma ("Tenga cuidado", "Si ve algo raro, llame a la policía"); 'subjunctive' (that is: not a command)
 * after que, ojalá, cuando, aunque… or after its subject ("Espero que mi hermana tenga suerte", "Mi madre habla"); null
 * when it cannot say, as after "y" ("Abra el libro y lea el texto", "Espero que venga y traiga pan"): both readings
 * stay and the first is taken, as before.
 */
function moodAt(c: Context, i: number): 'command' | 'subjunctive' | null {
  const { raw, clean } = c;
  if (raw[i].startsWith('¡')) return 'command';
  let k = i - 1;
  while (k >= 0 && !/[,;:]$/.test(raw[k]) && (clean[k] === 'no' || OBJECT_PRONOUNS.has(clean[k]))) k--; // "No lo haga"
  if (k < 0 || /[,;:]$/.test(raw[k]) || (!clean[k] && raw[k].includes('¡'))) return 'command';
  if (SUBJ_TRIGGERS.has(clean[k])) return 'subjunctive';
  if (clean[k] === 'favor' && clean[k - 1] === 'por') return 'command'; // "Por favor venga"
  if (['y', 'e', 'o', 'u', 'pero', 'ni'].includes(clean[k])) return null;
  const [from] = clauseOf(raw, clean, i);
  if (SUBJ_TRIGGERS.has(clean[from - 1] ?? '') || (from > k ? false : nounSubject(c, from, i)) || clean.slice(from, i).some((w) => w in PRONOUN)) return 'subjunctive';
  return null;
}

/** "no" opens its clause ("No tenga miedo", "Abra la puerta y no hable"), so "no tenga" may be a command. */
function noOpensClause(raw: string[], clean: string[], i: number): boolean {
  const k = i - 1;
  return k < 0 || /[,;:]$/.test(raw[k]) || (!clean[k] && raw[k].includes('¡')) || ['y', 'e', 'o', 'u', 'pero', 'ni'].includes(clean[k]) || (clean[k] === 'favor' && clean[k - 1] === 'por');
}

/** A noun subject between `from` and `to`: a determiner or possessive and a noun (mi abuela, la casa), or a name (Carmen). */
function nounSubject(c: Context, from: number, to: number): boolean {
  const idx = formIndex();
  for (let k = from; k < to; k++) {
    if (k > 0 && PREPS.has(c.clean[k - 1])) continue; // "en mi casa", "con Carmen"
    const w = c.clean[k], next = c.clean[k + 1] ?? '';
    if (SING_DET.has(w) && k + 1 < to && WORD.test(next) && !idx.has(next) && !TIME_NOUN.test(next)) return true;
    const capital = /^[¿¡«"“(]*[A-ZÁÉÍÓÚÑ]/.test(c.raw[k]) && WORD.test(w) && !idx.has(w) && !DET.has(w) && !(w in PRONOUN) && !OBJECT_PRONOUNS.has(w);
    if (capital && (k > 0 || (to === k + 1 && !OPENERS.has(w) && !w.endsWith('mente')))) return true;
  }
  return false;
}

/** Who does it, when the form is the same for several persons (tenía, tendría, tenga: yo and él / ella). */
function personIn(s: SentenceAnalysis, h: number, persons: number[]): number {
  const c = contextOf(s);
  const hit = s.hits[h];
  const [from, to] = clauseOf(c.raw, c.clean, hit.index, hit.span);
  for (let k = hit.index - 1; k >= from; k--) {
    const p = PRONOUN[c.clean[k]];
    if (p !== undefined && persons.includes(p) && !(k > 0 && PREPS.has(c.clean[k - 1]))) return p; // "yo tenía", not "con él"
  }
  if (persons.includes(2) && nounSubject(c, from, hit.index)) return 2; // "Mi abuela tenía"
  if (persons.includes(2) && c.clean[hit.index - 1] === 'se') return 2; // "se levantaba": se is never yo
  if (persons.includes(2) && c.clean[hit.index - 1] === 'que' && !c.clean.slice(0, hit.index - 1).some(Boolean)) return 2; // "¡Que tenga un buen día!": a wish for usted
  const others = s.hits.filter((x, j) => j !== h && isVerbHere(c, x));
  for (const x of others) {
    const ps = new Set(x.analyses.map((a) => a.person));
    if (x.index >= from && x.index < to && ps.size === 1 && persons.includes([...ps][0])) return [...ps][0]; // another verb of the clause with one person
  }
  // A subject shared with the verb just before "y" ("Mi abuela vivía en el pueblo y tenía una casa"). Only an earlier
  // verb joined by "y", so "Cuando tenía diez años, mi familia vivía en Lima" stays yo.
  if (['y', 'e'].includes(c.clean[from - 1] ?? '')) {
    const before = others.filter((x) => x.index < from - 1).pop();
    if (before) {
      const ps = new Set(before.analyses.map((a) => a.person));
      if (ps.size === 1 && persons.includes([...ps][0])) return [...ps][0];
      const [bf] = clauseOf(c.raw, c.clean, before.index, before.span);
      if (persons.includes(2) && nounSubject(c, bf, before.index)) return 2;
    }
  }
  return persons.includes(0) ? 0 : persons[0];
}

/**
 * The readings of the form at `s.hits[h]` that its sentence allows: present or past (hablamos, viste), the subjunctive
 * or a command (tenga), and the person when one form serves two (tenía). Empty when the sentence cannot say whether the
 * form is present or past: such a form is not a gap and counts for no tense.
 */
export function readingsIn(s: SentenceAnalysis, h: number): FormHit[] {
  const c = contextOf(s);
  const hit = s.hits[h];
  let r = hit.analyses;
  const past = r.filter((x) => PAST_TENSES.has(x.tense)), now = r.filter((x) => NOW_TENSES.has(x.tense));
  if (past.length && now.length) {
    const clitic = CLITIC[c.clean[hit.index - 1] ?? ''];
    const fits = (l: FormHit[]) => !!clitic && l.some((x) => clitic.includes(x.person));
    const side = fits(past) !== fits(now) ? (fits(past) ? 'preterite' : 'present') : presentOrPreterite(s, h);
    if (!side) return [];
    r = side === 'present' ? now : past;
  }
  if (r.some((x) => x.tense === 'imperative') && r.some((x) => x.tense !== 'imperative')) {
    // Tenga, venga, hable: a command at the start of a sentence or clause, otherwise the subjunctive (after que, ojalá,
    // para que, cuando, antes de que, aunque, quizás, tal vez). Habla, come: the present unless it may be a command.
    const mood = moodAt(c, hit.index);
    if (mood === 'command') r = r.filter((x) => x.tense !== 'subjunctive');
    else if (mood === 'subjunctive') r = r.filter((x) => x.tense !== 'imperative');
  }
  const key = (x: FormHit) => `${x.inf}|${x.tense}`;
  const persons = new Map<string, Set<number>>();
  for (const x of r) persons.set(key(x), (persons.get(key(x)) ?? new Set<number>()).add(x.person));
  if ([...persons.values()].some((p) => p.size > 1)) {
    const p = personIn(s, h, [...new Set(r.map((x) => x.person))]);
    r = r.filter((x) => persons.get(key(x))!.size === 1 || x.person === p);
  }
  return r;
}

const SENTENCE_SPLIT = /(?<=[.!?…])\s+(?=[¿¡«"“(]?[A-ZÁÉÍÓÚÑ0-9])/;
const WORD = /^[a-záéíóúñü]+$/i;

/** Splits text into sentences worth using: 4 to 24 words, not headings, lists or page furniture. */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  for (const rawLine of text.split(/\n+/)) {
    const line = rawLine.replace(/\s+/g, ' ').trim();
    if (!line) continue;
    for (const s of line.split(SENTENCE_SPLIT)) {
      const t = s.trim().replace(/^[•\-–*\d.)]+\s*/, '');
      const words = t.split(/\s+/).filter((w) => /[a-záéíóúñü]/i.test(w));
      if (words.length < 4 || words.length > 24) continue;
      if (t === t.toUpperCase() && words.length < 8) continue; // headings
      if (!/[.!?…]$/.test(t) && words.length < 6) continue; // fragments
      out.push(t);
    }
  }
  return out;
}

const cleanToken = (w: string) => w.replace(/^[¿¡«"“(\[]+|[.,;:!?…»"”)\]]+$/g, '').toLowerCase();

/** Finds every known verb form in a sentence (one-, two- and three-word forms: hablo, he hablado, me ha gustado). */
export function analyseSentence(text: string): SentenceAnalysis {
  const idx = formIndex();
  const tokens = tokenize(text);
  const clean = tokens.map(cleanToken);
  const hits: SentenceAnalysis['hits'] = [];
  for (let i = 0; i < clean.length; i++) {
    if (!WORD.test(clean[i])) continue;
    // Only a gustar-type verb has three-word forms (me ha gustado, le está doliendo): with its pronoun, it is a gap.
    const three = i + 2 < clean.length ? `${clean[i]} ${clean[i + 1]} ${clean[i + 2]}` : '';
    const h3 = three ? idx.get(three) : undefined;
    if (h3) { hits.push({ index: i, span: 3, form: three, analyses: h3 }); i += 2; continue; }
    const two = i + 1 < clean.length ? `${clean[i]} ${clean[i + 1]}` : '';
    // "No tenga miedo" is a command; in "Espero que no tenga problemas" the form is "tenga", the subjunctive.
    const h2 = two && !(clean[i] === 'no' && !noOpensClause(tokens, clean, i)) ? idx.get(two) : undefined;
    if (h2) { hits.push({ index: i, span: 2, form: two, analyses: h2 }); i++; continue; }
    const h1 = idx.get(clean[i]);
    if (h1) hits.push({ index: i, span: 1, form: clean[i], analyses: h1 });
  }
  return { text, tokens, hits };
}

/** Vocabulary bank items whose Spanish appears in the sentence (article-free match on the head words). */
function vocabIn(sentence: SentenceAnalysis, seen: Set<string>): VocabItem[] {
  const words = sentence.tokens.map(cleanToken);
  const joined = ' ' + words.join(' ') + ' ';
  const out: VocabItem[] = [];
  for (const v of VOCAB) {
    if (seen.has(v.id)) continue;
    const head = v.es.replace(/^(el|la|los|las|un|una|unos|unas|a la|a el|al|todo)\s+/i, '').toLowerCase();
    // One item per Spanish word: the bank can hold a word twice (el perro, la naranja and the colour naranja).
    if (head.length < 3 || seen.has('es:' + head)) continue;
    if (joined.includes(' ' + head + ' ')) { out.push(v); seen.add(v.id); seen.add('es:' + head); }
  }
  return out;
}

export function analyseText(text: string): MaterialAnalysis {
  const sentences = splitSentences(text).map(analyseSentence);
  const verbs = new Map<string, { count: number; tenses: Set<Tense> }>();
  const tenses = new Map<Tense, number>();
  const untimed: string[] = [];
  const bare: string[] = [];
  for (const s of sentences) {
    s.hits.forEach((h, j) => {
      if (AMBIGUOUS_FORMS.has(h.form)) return;
      const a = readingsIn(s, j)[0];
      const inf = (a ?? h.analyses[0]).inf;
      const v = verbs.get(inf) ?? { count: 0, tenses: new Set<Tense>() };
      v.count++;
      verbs.set(inf, v);
      if (!a) { if (!untimed.includes(h.form)) untimed.push(h.form); return; } // counts for the verb, but for no tense
      v.tenses.add(a.tense);
      // The gap-fill tenses count only forms that can be gaps: a bare "gustan" cannot.
      if (a.bare) { if (!bare.includes(h.form)) bare.push(h.form); return; }
      tenses.set(a.tense, (tenses.get(a.tense) ?? 0) + 1);
    });
  }
  const seen = new Set<string>();
  const vocab: VocabHit[] = [];
  sentences.forEach((s, i) => { for (const item of vocabIn(s, seen)) vocab.push({ item, sentence: i }); });
  const words = text.split(/\s+/).filter((w) => /[a-záéíóúñü]/i.test(w)).length;
  return {
    words,
    sentences,
    verbs: [...verbs.entries()].map(([inf, v]) => ({ inf, en: VERB_BY_INF[inf]?.en ?? '', count: v.count, tenses: [...v.tenses] })).sort((a, b) => b.count - a.count),
    tenses: TENSES.map((t) => ({ id: t.id, label: t.label, count: tenses.get(t.id) ?? 0 })).filter((t) => t.count > 0).sort((a, b) => b.count - a.count),
    untimed,
    bare,
    vocab,
  };
}

/** What the builder says under "Gap-fill tenses" when no tense was found: verbs whose sentences do not say present or past are not "no verbs". */
export function noTenseNote(a: MaterialAnalysis): string {
  if (!a.verbs.length) return 'No verb forms the app knows were found.';
  if (!a.untimed.length && a.bare.length) {
    const b = a.bare.slice(0, 2).map((f) => `“${f}”`).join(' and ');
    return `Verbs were found, but only forms like ${b} without their pronoun (me, le…). They say what is liked, not who likes it, so the app won’t make gaps from them.`;
  }
  const forms = a.untimed.slice(0, 2).map((f) => `“${f}”`).join(' and ') || '“hablamos”';
  return `Verbs were found, but forms like ${forms} can be present or past and the text doesn’t say which, so the app can’t tell and won’t make gaps from them.`;
}

export interface BuildOptions {
  count: number;
  kinds: MaterialKind[];
  /** Only gap-fill forms in these tenses (empty = any). */
  tenses?: Tense[];
  /** The student's level ceiling: verbs above it are not gap-fill targets. */
  maxLevel?: Cefr | null;
  questions?: string[];
  rng?: Rng;
}

const capFirst = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** Builds a varied set from the analysis: gap-fills first (the lesson's verbs), then sentences to build, dictation and vocabulary, then the teacher's questions. */
export function buildMaterialItems(a: MaterialAnalysis, opts: BuildOptions): MaterialItem[] {
  const rng = opts.rng ?? Math.random;
  const kinds = new Set(opts.kinds);
  const wantTenses = new Set(opts.tenses ?? []);
  const items: MaterialItem[] = [];
  const usedSentences = new Set<number>();

  // Gap-fill candidates: one target per sentence, preferring the chosen tenses, verbs with a known level within the ceiling, and unambiguous forms.
  const cloze: MaterialItem[] = [];
  if (kinds.has('cloze')) {
    const cands: { s: number; score: number; hit: SentenceAnalysis['hits'][number]; a: FormHit }[] = [];
    a.sentences.forEach((s, si) => {
      s.hits.forEach((hit, hi) => {
        if (AMBIGUOUS_FORMS.has(hit.form)) return;
        // The reading its sentence gives ("Anoche cenamos" is the preterite, "Mi abuela tenía" is él / ella), never
        // simply the first: that labelled a past sentence present. None when the sentence cannot say: not a gap.
        const an = readingsIn(s, hi).find((x) => !x.bare && (wantTenses.size === 0 || wantTenses.has(x.tense))) ?? null;
        if (!an) return;
        const verb = VERB_BY_INF[an.inf];
        if (!verb || !withinLevel(verb.level, opts.maxLevel ?? null)) return;
        if (an.tense === 'imperative' && an.person === 0) return;
        let score = 1;
        if (wantTenses.has(an.tense)) score += 2;
        if (/[áéíóú]/.test(hit.form) || hit.span >= 2) score += 1; // clearly verbal
        if (s.tokens.length >= 6 && s.tokens.length <= 16) score += 1;
        if (verb.examples.length) score += 0.5; // the curated verbs have better distractors
        cands.push({ s: si, score, hit, a: an });
      });
    });
    cands.sort((x, y) => y.score - x.score || rng() - 0.5);
    for (const c of cands) {
      if (usedSentences.has(c.s)) continue;
      const verb = VERB_BY_INF[c.a.inf] as Verb;
      const s = a.sentences[c.s];
      const before = s.tokens.slice(0, c.hit.index).join(' ');
      const after = s.tokens.slice(c.hit.index + c.hit.span).join(' ');
      const raw = s.tokens.slice(c.hit.index, c.hit.index + c.hit.span).join(' ');
      const answer = raw.replace(/^[¿¡«"“(\[]+|[.,;:!?…»"”)\]]+$/g, '');
      const lead = raw.match(/^[¿¡«"“(\[]+/)?.[0] ?? '';
      const trail = raw.match(/[.,;:!?…»"”)\]]+$/)?.[0] ?? '';
      const options = shuffle([...new Set([answer, ...formOptions(verb, c.a.tense, c.a.person, 'spain', rng, 4).map((o) => (answer[0] === answer[0].toUpperCase() && answer[0] !== answer[0].toLowerCase() ? capFirst(o) : o)).filter((o) => o.toLowerCase() !== answer.toLowerCase())])].slice(0, 4), rng);
      cloze.push({ kind: 'cloze', before: (before + (lead ? ' ' + lead : '')).trim(), after: (trail + ' ' + after).trim(), answer, options, inf: verb.inf, tense: c.a.tense, person: c.a.person, en: verb.en });
      usedSentences.add(c.s);
      if (cloze.length >= Math.ceil(opts.count * (kinds.size === 1 ? 1 : 0.5))) break;
    }
  }
  items.push(...cloze);

  const others: MaterialItem[] = [];
  const quota = Math.max(1, Math.round((opts.count - cloze.length) / Math.max(1, [...kinds].filter((k) => k !== 'cloze' && k !== 'question').length)));
  // Sentences not used by a gap-fill first, then any sentence: a short text should still give a full set.
  const order = (min: number, max: number) => {
    const fits = (i: number) => a.sentences[i].tokens.length >= min && a.sentences[i].tokens.length <= max;
    const unused = shuffle(a.sentences.map((_, i) => i).filter((i) => !usedSentences.has(i) && fits(i)), rng);
    const used = shuffle(a.sentences.map((_, i) => i).filter((i) => usedSentences.has(i) && fits(i)), rng);
    return [...unused, ...used];
  };
  const taken = new Set<number>();
  if (kinds.has('build')) {
    let n = 0;
    for (const i of order(5, 10)) {
      if (taken.has(i)) continue;
      const s = a.sentences[i];
      others.push({ kind: 'build', sentence: s.text, tiles: shuffle(s.tokens, rng) });
      taken.add(i);
      if (++n >= quota) break;
    }
  }
  if (kinds.has('dictation')) {
    let n = 0;
    for (const i of order(4, 12)) {
      if (taken.has(i)) continue;
      others.push({ kind: 'dictation', sentence: a.sentences[i].text });
      taken.add(i);
      if (++n >= quota) break;
    }
  }
  if (kinds.has('vocab') && a.vocab.length) {
    const pool = shuffle(a.vocab.map((v) => v.item), rng);
    let n = 0;
    for (const v of pool) {
      const distractors = shuffle(VOCAB.filter((x) => x.id !== v.id && x.theme === v.theme).map((x) => x.en), rng).slice(0, 3);
      while (distractors.length < 3) distractors.push(VOCAB[Math.floor(rng() * VOCAB.length)].en);
      others.push({ kind: 'vocab', es: v.es, en: v.en, options: shuffle([v.en, ...new Set(distractors.filter((d) => d !== v.en))].slice(0, 4), rng), id: v.id });
      if (++n >= quota) break;
    }
  }
  items.push(...shuffle(others, rng));
  const trimmed = items.slice(0, opts.count);
  for (const q of opts.questions ?? []) if (q.trim()) trimmed.push({ kind: 'question', prompt: q.trim() });
  return trimmed;
}

/** The student's typed sentence against the original: accents and punctuation forgiven, up to 15% of the letters wrong. */
export function dictationScore(given: string, expected: string): { ok: boolean; similarity: number } {
  const g = stripAccents(normalize(given));
  const e = stripAccents(normalize(expected));
  if (!g) return { ok: false, similarity: 0 };
  const d = levenshtein(g, e);
  const similarity = 1 - d / Math.max(g.length, e.length);
  return { ok: similarity >= 0.85, similarity };
}

/** Human line for an item in result lists and the teacher's answer sheet. */
const foldAnswer = (t: string) => t.trim().toLowerCase().replace(/[.,;:!?¡¿]+/g, '').replace(/\s+/g, ' ');
// Accents off, but ñ kept: "ano" for "año" is another word, not a slip.
const noAccents = (t: string) => foldAnswer(t).replace(/ñ/g, '\u0001').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u0001/g, 'ñ');
/**
 * A typed answer to a gap, against the right answer (alternatives separated by |). The right word with an accent
 * missing or misplaced counts as right, as it does elsewhere in the app, but it is flagged so the student is shown
 * the spelling and the teacher sees the slip.
 */
export function gapVerdict(answer: string, typed: string): { ok: boolean; accents: boolean; expected: string } {
  const wanted = answer.split('|').map((a) => a.trim()).filter(Boolean);
  const exact = wanted.find((w) => foldAnswer(w) === foldAnswer(typed));
  if (exact) return { ok: true, accents: false, expected: exact };
  const near = wanted.find((w) => noAccents(w) === noAccents(typed));
  return near ? { ok: true, accents: true, expected: near } : { ok: false, accents: false, expected: wanted[0] ?? '' };
}

export function promptFor(item: MaterialItem): string {
  switch (item.kind) {
    case 'cloze': return `${item.before} ___ ${item.after}`.replace(/\s+/g, ' ').trim();
    case 'build': return `Build: ${item.sentence}`;
    case 'dictation': return `Dictation: ${item.sentence}`;
    case 'vocab': return `Meaning of “${item.es}”`;
    case 'question': return `Q: ${item.prompt}`;
    case 'gap': return item.sentence;
    case 'choice': return item.prompt;
  }
}

/**
 * A gap-fill read again in its own sentence when the student does it. Sets saved before the sentence was read (the
 * answer's first reading was taken: "Anoche ___ en un restaurante" stored as cenar, present) get the reading the
 * sentence gives now; the stored record is not changed. Null when the sentence cannot say which tense the form is:
 * then no tense is shown and nothing goes to memory review.
 */
export function clozeReading(item: Extract<MaterialItem, { kind: 'cloze' }>): FormHit | null {
  const before = item.before.split(/\s+/).filter(Boolean);
  const after = item.after.split(/\s+/).filter(Boolean);
  const lead = before.length && /^[¿¡«"“(\[]+$/.test(before[before.length - 1]) ? before.pop()! : '';
  const trail = after.length && /^[.,;:!?…»"”)\]]+$/.test(after[0]) ? after.shift()! : '';
  const s = analyseSentence([...before, lead + item.answer + trail, ...after].join(' '));
  const h = s.hits.findIndex((x) => x.index === before.length && x.form === item.answer.toLowerCase());
  if (h < 0) return null;
  // A bare gustar-type form ("Me gustan…", in a set made before those were left out) goes to no card.
  const r = readingsIn(s, h).filter((x) => !x.bare);
  const same = (x: FormHit) => x.inf === item.inf && x.tense === item.tense;
  return r.find((x) => same(x) && x.person === item.person) ?? r.find(same) ?? r.find((x) => x.inf === item.inf) ?? r[0] ?? null;
}
