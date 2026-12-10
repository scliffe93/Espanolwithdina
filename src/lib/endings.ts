// Verb endings, for marking the end of a form ("Check the endings" learning support). Plain data, no imports.

const E = (stem: string, ends: string) => ends.split(' ').map((e) => stem + e);

/** Every regular ending (and the common irregular preterite ones), for -ar, -er and -ir verbs, in every tense. */
const ENDINGS = new Set<string>([
  // present (and vos)
  ...'o as a amos áis an es e emos éis en imos ís ás és'.split(' '),
  // preterite, regular and the irregular -e/-o/-eron set
  ...'é aste ó asteis aron í iste ió isteis ieron eron'.split(' '),
  // imperfect
  ...'aba abas ábamos abais aban ía ías íamos íais ían'.split(' '),
  // future and conditional (the part after the stem, and after an irregular stem)
  ...E('ar', 'é ás á emos éis án ía ías íamos íais ían'), ...E('er', 'é ás á emos éis án ía ías íamos íais ían'), ...E('ir', 'é ás á emos éis án ía ías íamos íais ían'),
  ...'á án'.split(' '),
  // subjunctives
  ...E('', 'ara aras áramos arais aran iera ieras iéramos ierais ieran era eras éramos erais eran ase ases ásemos aseis asen iese ieses iésemos ieseis iesen'),
  // participles, gerunds, vosotros commands
  ...'ado ido ando iendo yendo endo ad ed id'.split(' '),
]);

/**
 * Where the ending of a verb form starts: the longest known ending that leaves at least one letter before it.
 * "pierdes" → 5 ("es"), "hablaremos" → 4 ("aremos"). Returns -1 when no ending fits ("soy", "voy").
 */
export function endingStart(word: string): number {
  const w = word.toLowerCase();
  for (let k = 1; k < w.length; k++) if (ENDINGS.has(w.slice(k))) return k;
  return -1;
}
