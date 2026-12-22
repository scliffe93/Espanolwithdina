import type { Region } from '../types';
import { VOCAB_BY_ID, vocabForm, type VocabItem } from '../data/vocab';
import { PICTURE_TOPIC_BY_ID } from '../data/wordBank';
import { mainForm, splitArticle } from './wordQuiz';

// ───────────────────────────────────────────────────────────────
// Mixing two picture topics (level 2 of the picture word bank): one word from each topic makes a sentence, such as
// "Llevo una camiseta roja" (clothes + colours). Learners choose the right sentence for two pictures, build it from
// its words, then write their own. Each pair knows its sentence pattern and the usual slips to offer as wrong answers
// (agreement, the article, word order, ser / estar, a + el).
// Sentences are built from the words' own forms (in the learner's region), so a word added to a topic joins in.
// The Spanish patterns need Dina's proofread.
// ───────────────────────────────────────────────────────────────

export interface MixSentence {
  /** The two words it uses. */
  a: VocabItem;
  b: VocabItem;
  es: string;
  en: string;
  /** Wrong versions with a typical slip, all different from `es` and each other. */
  wrong: string[];
}
export interface MixPair {
  id: string;
  /** The two topics, in the order the sentence uses them. */
  a: string;
  b: string;
  /** Further topics whose words join a side (a topic split in two, such as clothes and accessories). */
  aMore?: string[];
  bMore?: string[];
  title: string;
  es: string;
  /** What the sentences practise, in a few words. */
  skill: string;
  /** The writing task, in Spanish and English. */
  write: { es: string; en: string };
  /** Which pairs of words make sense together (by id); all of them when left out. */
  fits?: (a: VocabItem, b: VocabItem) => boolean;
  /** Only these words of each topic take part (by id); all of them when left out. */
  aIds?: string[];
  bIds?: string[];
  make: (a: Form, b: Form) => { es: string; en: string; wrong: string[] } | null;
}

/** A word as a sentence uses it: its form without the article, gender and number from the article, and the English. */
export interface Form { item: VocabItem; word: string; article: 'el' | 'la' | 'los' | 'las' | null; g: 'm' | 'f' | null; pl: boolean; en: string }

export function formOf(item: VocabItem, region: Region): Form {
  const { article, rest } = splitArticle(mainForm(vocabForm(item, region)));
  const g = article === 'el' || article === 'los' ? 'm' : article === 'la' || article === 'las' ? 'f' : null;
  const en = item.en.replace(/\s*\([^)]*\)/g, '').split(/\s+\/\s+/)[0].replace(/^(the|to)\s+/i, '').trim();
  return { item, word: rest, article, g, pl: article === 'los' || article === 'las', en };
}

const INDEF = { el: 'un', la: 'una', los: 'unos', las: 'unas' } as const;
const SWAP = { el: 'la', la: 'el', los: 'las', las: 'los' } as const;
const indef = (f: Form) => (f.article ? INDEF[f.article] : '');
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const uniq = (correct: string, list: string[]) => [...new Set(list.filter((x) => x && x !== correct))];
/** "an" before a vowel sound, for the English. */
const aOrAn = (w: string) => (/^[aeiou]/i.test(w) ? 'an' : 'a');

/** Colours that never change: una camiseta naranja, unos zapatos rosa. */
const INVARIABLE = new Set(['naranja', 'rosa', 'violeta', 'café']);
/** A colour made to agree with a noun: rojo → roja / rojos / rojas, azul → azules, marrón → marrones. */
export function agreeColour(colour: string, g: 'm' | 'f' | null, pl: boolean): string {
  if (INVARIABLE.has(colour)) return colour;
  if (colour.endsWith('o')) return colour.slice(0, -1) + (g === 'f' ? 'a' : 'o') + (pl ? 's' : '');
  if (!pl) return colour;
  if (/[aeiou]$/.test(colour)) return colour + 's';
  return colour.replace(/ón$/, 'on').replace(/án$/, 'an').replace(/és$/, 'es') + 'es';
}
/** The same colour with the wrong ending (for a wrong answer), or null when it has no other ending. */
function wrongColour(colour: string, g: 'm' | 'f' | null, pl: boolean): string | null {
  if (INVARIABLE.has(colour)) return null;
  if (colour.endsWith('o')) return agreeColour(colour, g === 'f' ? 'm' : 'f', pl);
  return pl ? colour : agreeColour(colour, g, true);
}

const ids = (...list: string[]) => list;
const NATURAL_COLOURS: Record<string, string[]> = {
  'p-manzana': ['w-rojo', 'w-verde', 'w-amarillo'], 'w-platano': ['w-amarillo'], 'w-naranja': ['w-color-naranja'], 'w-fresa': ['w-rojo'],
  'w-limon': ['w-amarillo', 'w-verde'], 'w-pera': ['w-verde', 'w-amarillo'], 'w-cereza': ['w-rojo'], 'w-tomate': ['w-rojo', 'w-verde'],
  'w-zanahoria': ['w-color-naranja'], patata: ['w-marron'], 'w-cebolla': ['w-blanco', 'w-morado'], 'w-aguacate': ['w-verde'],
};
/** Weather (and seasons) as the start of a sentence, and the clothes that make sense with it. */
const WEATHER: Record<string, { es: string; en: string; wear: string[] }> = {
  'w-frio': { es: 'Cuando hace frío', en: 'When it’s cold', wear: ids('w-abrigo', 'w-bufanda', 'w-guantes', 'w-gorro', 'w-jersey', 'w-chaqueta', 'w-botas') },
  'w-nieve': { es: 'Cuando nieva', en: 'When it snows', wear: ids('w-abrigo', 'w-bufanda', 'w-guantes', 'w-gorro', 'w-chaqueta', 'w-botas') },
  'w-invierno': { es: 'En invierno', en: 'In winter', wear: ids('w-abrigo', 'w-bufanda', 'w-guantes', 'w-gorro', 'w-jersey', 'w-chaqueta', 'w-botas') },
  'w-lluvia': { es: 'Cuando llueve', en: 'When it rains', wear: ids('w-impermeable', 'w-chaqueta', 'w-botas') },
  'w-calor': { es: 'Cuando hace calor', en: 'When it’s hot', wear: ids('w-pantalones-cortos', 'w-sandalias', 'w-chanclas', 'w-banador', 'w-bikini', 'camiseta', 'w-gorra', 'w-sombrero') },
  'w-sol': { es: 'Cuando hace sol', en: 'When it’s sunny', wear: ids('w-pantalones-cortos', 'w-sandalias', 'w-gorra', 'w-sombrero', 'w-gafas-sol', 'camiseta') },
  'w-verano': { es: 'En verano', en: 'In summer', wear: ids('w-pantalones-cortos', 'w-sandalias', 'w-chanclas', 'w-banador', 'w-bikini', 'camiseta', 'w-gorra') },
};
/** Where food is really kept at home (the English preposition, and the foods that go there). Nothing on a chair. */
const AT_HOME: Record<string, { en: string; foods: string[] }> = {
  'p-nevera': { en: 'in', foods: ids('p-leche', 'p-queso', 'p-pollo', 'p-pescado', 'w-carne', 'zumo') },
  'w-mesa': { en: 'on', foods: ids('p-pan', 'w-cafe', 'w-te', 'zumo', 'p-sal', 'p-leche') },
  cocina: { en: 'in', foods: ids('p-arroz', 'p-sal', 'p-pan', 'w-cafe', 'w-te', 'w-chocolate') },
};
/** Where people really go, and how they get there. */
const TRIPS: Record<string, string[]> = {
  coche: ids('w-supermercado', 'w-hospital', 'w-escuela', 'w-cine', 'w-restaurante', 'w-hotel', 'w-iglesia', 'w-tienda'),
  autobus: ids('w-escuela', 'w-hospital', 'w-cine', 'museo', 'w-supermercado', 'w-biblioteca', 'parque', 'w-banco', 'w-hotel'),
  taxi: ids('w-hotel', 'w-hospital', 'w-restaurante', 'w-cine', 'museo'),
  'w-tren': ids('w-hotel', 'museo'),
  'w-metro': ids('museo', 'w-cine', 'w-hospital', 'w-escuela', 'w-banco', 'w-biblioteca', 'w-hotel', 'w-restaurante', 'parque', 'w-tienda'),
  'w-bicicleta': ids('parque', 'w-panaderia', 'w-escuela', 'w-biblioteca', 'w-tienda', 'w-supermercado', 'farmacia', 'w-cine'),
  'w-moto': ids('w-supermercado', 'w-escuela', 'w-cine', 'w-restaurante', 'w-banco', 'w-tienda', 'farmacia'),
};
/** Pets for everyone; farm animals only for the grandparents (who might well live on a farm). */
const PETS = ids('w-perro', 'w-gato', 'w-pajaro', 'w-pez', 'w-conejo', 'w-tortuga');
const FARM = ids('w-caballo', 'w-gallina', 'w-vaca', 'w-cerdo', 'w-oveja');
/** Gold and silver are for jewellery, shoes and bags, not for jeans. */
const SHINY = ids('w-dorado', 'w-plateado');
const SHINY_THINGS = ids('w-collar', 'w-pulsera', 'w-pendientes', 'w-cinturon', 'w-tacones', 'w-sandalias', 'w-bolso', 'w-zapato', 'w-vestido');

/** The ready-made pairs, most useful first. */
export const MIX_PAIRS: MixPair[] = [
  {
    id: 'colours-clothes', a: 'clothes', b: 'colours', title: 'Colours and clothes', es: 'Los colores y la ropa',
    skill: 'The colour comes after the word and matches it: una camiseta roja, unos zapatos rojos.',
    write: { es: '¿Qué llevas hoy? ¿Y tu persona favorita?', en: 'What are you wearing today? And your favourite person?' },
    aMore: ['outerwear', 'footwear', 'accessories'],
    aIds: ['clothes', 'outerwear', 'footwear', 'accessories'].flatMap((t) => PICTURE_TOPIC_BY_ID[t]?.ids ?? []).filter((id) => !['w-llevar', 'w-ponerse', 'w-quitarse', 'w-probarse', 'w-reloj', 'w-anillo', 'w-paraguas', 'w-calzoncillos', 'w-mochila', 'w-monedero'].includes(id)),
    bIds: PICTURE_TOPIC_BY_ID.colours?.ids.filter((id) => id !== 'w-arcoiris'),
    fits: (c, col) => !SHINY.includes(col.id) || SHINY_THINGS.includes(c.id),
    make: (c, col) => {
      if (!c.article) return null;
      const colour = agreeColour(col.word, c.g, c.pl), bad = wrongColour(col.word, c.g, c.pl);
      const es = `Llevo ${indef(c)} ${c.word} ${colour}.`;
      return {
        es, en: `I’m wearing ${c.pl ? '' : `${aOrAn(col.en)} `}${col.en} ${c.en}.`,
        wrong: uniq(es, [bad ? `Llevo ${indef(c)} ${c.word} ${bad}.` : '', `Llevo ${indef(c)} ${colour} ${c.word}.`, `Llevo ${INDEF[SWAP[c.article]]} ${c.word} ${colour}.`]),
      };
    },
  },
  {
    id: 'food-home', a: 'food', b: 'home', title: 'Food at home', es: 'La comida en casa',
    skill: 'Where something is uses estar: la leche está en la nevera.',
    write: { es: '¿Qué hay en tu nevera? ¿Y en la mesa del desayuno?', en: 'What’s in your fridge? And on the breakfast table?' },
    bIds: Object.keys(AT_HOME),
    fits: (food, place) => !!AT_HOME[place.id]?.foods.includes(food.id),
    make: (food, place) => {
      if (!food.article || !place.article) return null;
      const where = `en ${place.article} ${place.word}`;
      const enWhere = `${AT_HOME[place.item.id]?.en ?? 'in'} the ${place.en}`;
      const verb = food.pl ? 'están' : 'está', ser = food.pl ? 'son' : 'es';
      const es = `${cap(food.article)} ${food.word} ${verb} ${where}.`;
      return {
        es, en: `The ${food.en} ${food.pl ? 'are' : 'is'} ${enWhere}.`,
        wrong: uniq(es, [`${cap(food.article)} ${food.word} ${ser} ${where}.`, `${cap(SWAP[food.article])} ${food.word} ${verb} ${where}.`, `${cap(food.article)} ${food.word} ${verb} en ${SWAP[place.article]} ${place.word}.`]),
      };
    },
  },
  {
    id: 'weather-clothes', a: 'weather', b: 'clothes', title: 'Weather and clothes', es: 'El tiempo y la ropa',
    bMore: ['outerwear', 'footwear', 'accessories'],
    skill: 'Hace frío, llueve, nieva: what you wear for the weather.',
    write: { es: '¿Qué te pones cuando hace frío? ¿Y cuando hace calor?', en: 'What do you put on when it’s cold? And when it’s hot?' },
    aIds: Object.keys(WEATHER),
    fits: (w, c) => !!WEATHER[w.id]?.wear.includes(c.id),
    make: (w, c) => {
      const when = WEATHER[w.item.id];
      if (!when || !c.article) return null;
      // How people say it: "me pongo el abrigo" (I put my coat on), with el / la, not "llevo un abrigo".
      const es = `${when.es}, me pongo ${c.article} ${c.word}.`;
      return {
        es, en: `${when.en}, I put my ${c.en} on.`,
        wrong: uniq(es, [`${when.es}, me pongo ${SWAP[c.article]} ${c.word}.`, `${when.es}, te pongo ${c.article} ${c.word}.`, `${when.es}, pongo ${c.article} ${c.word}.`, `${when.es.replace('hace', 'es')}, me pongo ${c.article} ${c.word}.`]).slice(0, 3),
      };
    },
  },
  {
    id: 'fruit-colours', a: 'fruit-veg', b: 'colours', title: 'Fruit, vegetables and colours', es: 'Frutas, verduras y colores',
    skill: 'Ser + colour, and the colour matches: la fresa es roja, el tomate es rojo.',
    write: { es: '¿Cuál es tu fruta favorita? ¿De qué color es?', en: 'What is your favourite fruit? What colour is it?' },
    aIds: Object.keys(NATURAL_COLOURS),
    fits: (f, col) => !!NATURAL_COLOURS[f.id]?.includes(col.id),
    make: (f, col) => {
      if (!f.article) return null;
      const colour = agreeColour(col.word, f.g, f.pl), bad = wrongColour(col.word, f.g, f.pl);
      const verb = f.pl ? 'son' : 'es';
      const es = `${cap(f.article)} ${f.word} ${verb} ${colour}.`;
      return {
        es, en: `The ${f.en} ${f.pl ? 'are' : 'is'} ${col.en}.`,
        wrong: uniq(es, [bad ? `${cap(f.article)} ${f.word} ${verb} ${bad}.` : '', `${cap(SWAP[f.article])} ${f.word} ${verb} ${colour}.`, `${cap(f.article)} ${f.word} ${f.pl ? 'es' : 'son'} ${colour}.`]),
      };
    },
  },
  {
    id: 'family-animals', a: 'family', b: 'animals', title: 'Family and pets', es: 'La familia y los animales',
    skill: 'Mi + family, tener + un / una: mi abuela tiene un gato.',
    write: { es: '¿Tienes animales? ¿Y tu familia?', en: 'Do you have any animals? And your family?' },
    aIds: ['w-familia', 'w-padre', 'w-madre', 'w-abuelo', 'w-abuela'],
    bIds: [...PETS, ...FARM],
    fits: (who, pet) => PETS.includes(pet.id) || ['w-abuelo', 'w-abuela'].includes(who.id),
    make: (who, pet) => {
      if (!pet.article || who.pl) return null;
      const es = `Mi ${who.word} tiene ${indef(pet)} ${pet.word}.`;
      return {
        es, en: `My ${who.en} has ${aOrAn(pet.en)} ${pet.en}.`,
        wrong: uniq(es, [`Mi ${who.word} tiene ${INDEF[SWAP[pet.article]]} ${pet.word}.`, `Mi ${who.word} tienes ${indef(pet)} ${pet.word}.`, `Mi ${who.word} tengo ${indef(pet)} ${pet.word}.`]),
      };
    },
  },
  {
    id: 'town-transport', a: 'town', b: 'transport', title: 'Getting around town', es: 'Por la ciudad',
    skill: 'Ir a + place (a + el = al) and en + transport: voy al cine en autobús.',
    write: { es: '¿Adónde vas esta semana? ¿Cómo vas?', en: 'Where are you going this week? How do you get there?' },
    bIds: Object.keys(TRIPS),
    fits: (place, how) => !!TRIPS[how.id]?.includes(place.id),
    make: (place, how) => {
      if (!place.article || place.pl) return null;
      const to = place.article === 'el' ? `al ${place.word}` : `a la ${place.word}`;
      const es = `Voy ${to} en ${how.word}.`;
      return {
        es, en: `I go to the ${place.en} by ${how.en}.`,
        wrong: uniq(es, [`Voy a ${place.article} ${place.word} en ${how.word}.`, place.article === 'el' ? `Voy a la ${place.word} en ${how.word}.` : `Voy al ${place.word} en ${how.word}.`, `Voy en ${to.replace(/^al /, 'el ').replace(/^a la /, 'la ')} a ${how.word}.`]),
      };
    },
  },
];
export const MIX_PAIR_BY_ID: Record<string, MixPair> = Object.assign(Object.create(null), Object.fromEntries(MIX_PAIRS.map((p) => [p.id, p])));

/** The words of one side of a pair that take part (in the topic's order, each with a picture). */
export function mixWords(pair: MixPair, side: 'a' | 'b'): VocabItem[] {
  const topics = [pair[side], ...((side === 'a' ? pair.aMore : pair.bMore) ?? [])];
  const only = side === 'a' ? pair.aIds : pair.bIds;
  const all = [...new Set(topics.flatMap((t) => PICTURE_TOPIC_BY_ID[t]?.ids ?? []))];
  return all.filter((id) => !only || only.includes(id)).map((id) => VOCAB_BY_ID[id]).filter((v): v is VocabItem => !!v?.pic);
}

/** Every sentence the pair can make, in the learner's region. */
export function allSentences(pair: MixPair, region: Region): MixSentence[] {
  const out: MixSentence[] = [];
  for (const a of mixWords(pair, 'a')) for (const b of mixWords(pair, 'b')) {
    if (pair.fits && !pair.fits(a, b)) continue;
    const s = pair.make(formOf(a, region), formOf(b, region));
    if (s && s.wrong.length >= 2) out.push({ a, b, ...s, en: s.en.replace(/\s+/g, ' ') });
  }
  return out;
}

/** `count` sentences with no word used twice where possible, in a random order. */
export function pickSentences(pair: MixPair, region: Region, count: number, rand: () => number = Math.random): MixSentence[] {
  const all = allSentences(pair, region).map((s) => ({ s, k: rand() })).sort((x, y) => x.k - y.k).map((x) => x.s);
  const out: MixSentence[] = [], usedA = new Set<string>(), usedB = new Set<string>();
  for (const s of all) { if (out.length >= count) break; if (usedA.has(s.a.id) || usedB.has(s.b.id)) continue; out.push(s); usedA.add(s.a.id); usedB.add(s.b.id); }
  for (const s of all) { if (out.length >= count) break; if (!out.includes(s)) out.push(s); }
  return out;
}

/** The words of a sentence as tiles for building it (punctuation stays on its word). */
export const tilesOf = (es: string): string[] => es.split(/\s+/).filter(Boolean);

/** How a piece of writing uses the two topics: sentences, and which words of each topic it uses. */
export function writingCheck(pair: MixPair, region: Region, text: string): { sentences: number; words: number; fromA: VocabItem[]; fromB: VocabItem[] } {
  const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const t = ` ${plain(text).replace(/[^a-zñ\s]/g, ' ').replace(/\s+/g, ' ')} `;
  const uses = (v: VocabItem) => { const w = plain(formOf(v, region).word); return w.length > 1 && (t.includes(` ${w} `) || t.includes(` ${w.replace(/o$/, 'a')} `) || t.includes(` ${w}s `) || t.includes(` ${w}es `) || t.includes(` ${w.replace(/o$/, 'as')} `)); };
  return {
    sentences: text.split(/[.!?]+/).filter((s) => s.trim().split(/\s+/).length >= 2).length,
    words: text.trim() ? text.trim().split(/\s+/).length : 0,
    fromA: mixWords(pair, 'a').filter(uses),
    fromB: mixWords(pair, 'b').filter(uses),
  };
}
