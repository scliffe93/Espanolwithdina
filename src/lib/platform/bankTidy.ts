import { VOCAB } from '../../data/vocab';
import { VERB_BY_INF } from '../../data/verbs';

// ───────────────────────────────────────────────────────────────
// Tidying the words a teacher writes in a lesson before they reach the student's word bank.
// Learnt from Dina's real whiteboards: she could not type accents or ñ ("huesped", "tamanio", "actualizacion"), she
// wrote notes to us in brackets ("(couldn't do the accent over the letter e", "please check this"), and wrote
// reflexive verbs ("quedarse") that belong in the verb bank. The fixes are rules and a word list, never a guess:
// a word that cannot be put right with confidence is kept as written and flagged for her to check.
// ───────────────────────────────────────────────────────────────

/** Lower case, without accents, ñ as n: the form to compare by. */
export const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Common words learners and teachers write without their accent or ñ. Words that are also correct without the
 *  accent (si / sí, el / él, tu / tú, esta / está, papa / papá…) are left out on purpose: they are never changed. */
const COMMON = `también más aquí allí ahí allá acá qué cómo dónde cuándo cuánto quién cuál café bebé sofá menú
inglés francés alemán japonés irlandés escocés galés portugués holandés danés finlandés autobús mamá país
mañana año años niño niña niños niñas baño señor señora señorita español española españoles España compañero compañera
pequeño pequeña sueño otoño montaña cumpleaños cuñado cuñada dueño dueña diseño tamaño huésped huéspedes extraño
araña uña uñas cariño engaño leña piña caña sueños daño enseñar enseñanza señal mañanas castaño
árbol fácil difícil útil inútil lápiz móvil teléfono música médico médica rápido rápida último última próximo próxima
sábado miércoles número página película plátano pájaro fútbol kilómetro jóvenes exámenes imágenes orígenes
también todavía energía policía día días tía tío sandía lavandería panadería cafetería librería farmacéutico
país países maíz raíz baúl reúne Raúl María Sofía Lucía Andrés Martín Ramón José Jesús Inés Víctor Ángel Bogotá Perú México Panamá Canadá Japón Irán Turquía Alemania
autobús camión avión estación habitación canción lección información educación vacación vacaciones televisión
según después detrás atrás además adiós jamás quizás través análisis crisis énfasis
fácilmente rápidamente últimamente
riquísimo riquísima buenísimo buenísima muchísimo muchísima guapísimo guapísima
cómodo cómoda simpático simpática práctico práctica económico económica típico típica clásico clásica histórico histórica
físico química matemáticas gramática práctica técnica plástico teléfonos móviles lápices
mágico pública público católico eléctrico América Sudamérica Norteamérica África Asia Europa Oceanía
hábito régimen héroe océano cámara cómic décimo esdrújula sílaba tilde acentúa continúa`;
const COMMON_WORDS = COMMON.split(/\s+/).filter(Boolean);
/** Words that are right both with and without an accent or ñ: never changed. */
const BOTH = new Set(['si', 'el', 'tu', 'mi', 'que', 'como', 'esta', 'este', 'estas', 'estos', 'mas', 'solo', 'te', 'de', 'se', 'aun', 'cuando', 'donde', 'quien', 'cual', 'cuanto', 'porque', 'papa', 'mama', 'ingles', 'sabana', 'secretaria', 'practica', 'publico', 'medico', 'numero', 'ultimo', 'paso', 'hablo', 'llego', 'esta', 'continua', 'cortes', 'pena', 'cana', 'una']);

let known: Map<string, string> | null = null;
/** Each word the app knows, by its folded form; a fold shared by two different spellings is left out. */
function knownWords(): Map<string, string> {
  if (known) return known;
  const all = new Map<string, string | null>();
  const add = (w: string) => {
    const word = w.trim(); if (!word || /\s/.test(word)) return;
    const k = fold(word); if (BOTH.has(k)) return;
    const had = all.get(k); if (had === undefined) all.set(k, word); else if (had !== null && had.toLowerCase() !== word.toLowerCase()) all.set(k, null);
  };
  for (const v of VOCAB) for (const part of v.es.split(/\s*\/\s*|,\s*/)) for (const w of part.replace(/^(el|la|los|las|un|una)\s+/i, '').split(/\s+/)) add(w.replace(/[¿?¡!.,;:…()]/g, ''));
  for (const inf of Object.keys(VERB_BY_INF)) add(inf);
  for (const w of COMMON_WORDS) add(w);
  known = new Map([...all].filter((e): e is [string, string] => e[1] !== null));
  return known;
}

/** Keeps the capital letter of what was written. */
const likeCase = (written: string, right: string) => (written[0] && written[0] === written[0].toUpperCase() && written[0] !== written[0].toLowerCase() ? right[0].toUpperCase() + right.slice(1) : right);

/** One word with its accent or ñ put back, when that is certain; otherwise as written. */
export function fixWord(w: string): string {
  if (!w || /[áéíóúüñ]/i.test(w) || !/^[a-zA-Z]+$/.test(w)) return w;
  const k = w.toLowerCase();
  if (BOTH.has(k)) return w;
  const dict = knownWords();
  const hit = dict.get(k) ?? dict.get(k.replace(/ni(?=[aeiou])/g, 'n')) ?? dict.get(k.replace(/nn/g, 'n')); // tamanio, tamanno → tamaño
  if (hit) return hit.toLowerCase() === k ? w : likeCase(w, hit);
  // Rules that always hold: -ción / -sión, and -ísimo.
  if (/[^aeiou]?cion$/.test(k) && k.length > 5) return likeCase(w, k.replace(/cion$/, 'ción'));
  if (/sion$/.test(k) && k.length > 5) return likeCase(w, k.replace(/sion$/, 'sión'));
  if (/isim[oa]s?$/.test(k) && k.length > 7) return likeCase(w, k.replace(/isim([oa]s?)$/, 'ísim$1'));
  return w;
}

/** Notes to us in brackets ("couldn't do the accent", "please check this"), with or without the closing bracket. */
const ASIDE = /\s*\((?=[^)]*\b(?:couldn'?t|could not|can'?t|cannot|please|check|accent|spelling|spell|not sure|unsure|typo|wright|keyboard|letter)\b)[^)]*\)?/gi;
const ASKS_CHECK = /\b(?:please check|check this|not sure|unsure|is this right|spelling)\b/i;

export interface Tidied { es: string; en: string; /** Changed from what was written. */ fixed: boolean; /** The teacher asked for it to be checked, or a word could not be put right: worth a look. */ check: boolean; note?: string }

/** A word and its meaning as written in a lesson, tidied for the student's word bank. */
export function tidyBankItem(x: { es: string; en: string }): Tidied {
  const notes = [...x.en.matchAll(ASIDE), ...x.es.matchAll(ASIDE)].map((m) => m[0].trim().replace(/^\(|\)$/g, '').trim());
  const en = x.en.replace(ASIDE, '').replace(/\s+/g, ' ').trim();
  const raw = x.es.replace(ASIDE, '').replace(/\s+/g, ' ').trim();
  const es = raw.replace(/[A-Za-záéíóúüñÁÉÍÓÚÜÑ]+/g, (w) => fixWord(w));
  const fixed = es !== raw || en !== x.en.trim() || raw !== x.es.trim();
  const asked = notes.some((n) => ASKS_CHECK.test(n) || /accent|spell|letter/i.test(n));
  // Asked to check, and nothing was put right in the word itself: still worth a look.
  return { es, en, fixed, check: asked && es === raw, ...(notes.length ? { note: notes.join('; ') } : {}) };
}

/** The verb a banked word is, if it is one the app knows: the infinitive, or a reflexive one (quedarse → quedar). */
export function verbOf(es: string): string | null {
  const k = es.trim().toLowerCase();
  if (VERB_BY_INF[k]) return k;
  const base = k.match(/^([a-zñ]+[aei]r)se$/)?.[1];
  return base && VERB_BY_INF[base] ? base : null;
}
