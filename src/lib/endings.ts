// Verb endings, for marking the end of a form ("Check the endings" learning support). Plain data, no imports.

const W = (s: string) => s.split(' ');

// The endings of each simple tense, for -ar, -er and -ir verbs together (and vos), plus the common irregular ones.
// The future and conditional endings go on the infinitive (hablar|emos), so they are the short ones.
const PRESENT = W('o as a amos áis an es e emos éis en imos ís ás és');
const PRETERITE = W('é aste ó amos asteis aron í iste íste ió yó isteis ísteis ieron yeron eron e o imos ímos');
const IMPERFECT = W('aba abas ábamos abais aban ía ías íamos íais ían');
const FUTURE = W('é ás á emos éis án');
const CONDITIONAL = W('ía ías íamos íais ían');
const SUBJUNCTIVE = W('e es emos éis en a as amos áis an');
const IMPERFECT_SUBJUNCTIVE = W('ara aras áramos arais aran iera ieras iéramos ierais ieran yera yeras yéramos yerais yeran era eras éramos erais eran ase ases ásemos aseis asen iese ieses iésemos ieseis iesen');
const IMPERATIVE = W('a e ad ed id ás és ís en an emos amos');
const PARTICIPLE_GERUND = W('ado ido ído ando iendo yendo');

const BY_TENSE: Record<string, string[]> = {
  present: PRESENT, preterite: PRETERITE, imperfect: IMPERFECT, future: FUTURE, conditional: CONDITIONAL,
  subjunctive: SUBJUNCTIVE, 'negative-imperative': SUBJUNCTIVE, 'imperfect-subjunctive': IMPERFECT_SUBJUNCTIVE, imperative: IMPERATIVE,
  // Compound and progressive tenses: the last word is a participle or a gerund.
  progressive: PARTICIPLE_GERUND, perfect: PARTICIPLE_GERUND, pluperfect: PARTICIPLE_GERUND, 'perfect-subjunctive': PARTICIPLE_GERUND,
  'pluperfect-subjunctive': PARTICIPLE_GERUND, 'conditional-perfect': PARTICIPLE_GERUND, 'future-perfect': PARTICIPLE_GERUND,
};
const SETS: Record<string, Set<string>> = Object.fromEntries(Object.entries(BY_TENSE).map(([k, v]) => [k, new Set(v)]));
/** Any ending of any tense, for when the tense is not known (used to find roughly where a word's ending starts). */
const ANY = new Set(Object.values(BY_TENSE).flat());

/**
 * Where the ending of a verb form starts: the longest ending of that tense that leaves at least one letter before it.
 * "pierdes" (present) → 5 ("es"), "queremos" (present) → 4 ("emos"), "hablaremos" (future) → 7 ("emos": the future
 * adds its ending to the infinitive), "hablado" (perfect) → 4 ("ado"). Returns -1 when no ending fits ("soy", "hecho").
 * Without a tense, any tense's ending counts, which can reach too far into the word ("qu|eremos").
 */
export function endingStart(word: string, tense?: string): number {
  const w = word.toLowerCase();
  const set = (tense && SETS[tense]) || ANY;
  for (let k = 1; k < w.length; k++) if (set.has(w.slice(k))) return k;
  return -1;
}
