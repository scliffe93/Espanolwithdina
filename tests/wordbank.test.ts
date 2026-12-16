import { describe, expect, it } from 'vitest';
import { PICS, PICTURE_TOPICS, PICTURE_TOPIC_BY_ID, WORD_ITEMS } from '../src/data/wordBank';
import { VOCAB, VOCAB_BY_ID, vocabForm, type VocabItem } from '../src/data/vocab';
import { answerOf, bareWord, buildWordQuiz, mainForm, splitArticle, type WordKind, type WordQuestion } from '../src/lib/wordQuiz';
import { checkAnswer } from '../src/lib/answer';
import type { Region } from '../src/types';

// The picture word bank (data/wordBank.ts) and its practice questions (lib/wordQuiz.ts).
// More detailed checks of the question builder are in wordquiz.test.ts.

/** The bank as vocab.ts builds it: storyline words, word packs and the word bank. The city stories and the interest
 * topics add their own words when they load; they are only imported in the last data test. */
const BASE: VocabItem[] = [...VOCAB];

const REGIONS: Region[] = ['spain', 'mexico', 'argentina', 'colombia'];
const LATAM: Region[] = ['mexico', 'argentina', 'colombia'];
const ARTICLE = /^(el|la|los|las)\s+/i;
const RECOGNITION: WordKind[] = ['pic-word', 'word-pic', 'listen-pic'];
const PRODUCTION: WordKind[] = ['spell', 'type'];
const newIds = new Set(WORD_ITEMS.map((v) => v.id));
const itemsOf = (topicId: string): VocabItem[] => PICTURE_TOPIC_BY_ID[topicId].ids.map((id) => VOCAB_BY_ID[id]);
const genderOf = (article: string | undefined) => (article === 'el' || article === 'los' ? 'm' : article === 'la' || article === 'las' ? 'f' : undefined);
const regionForms = (v: VocabItem) => [v.es, v.mx, v.ar, v.co].filter((f): f is string => !!f);

/** A small seeded random source, so every run checks the same sets. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Every Spanish word a question shows or says. */
function spanishShown(q: WordQuestion): string[] {
  switch (q.kind) {
    case 'pic-word': return [q.word, ...q.options];
    case 'match': return q.pairs.map((p) => p.word);
    default: return [q.word];
  }
}

describe('picture word bank: data', () => {
  it('has about twelve topics of 10 to 20 words (a fuller topic is split in two), each word known and pictured', () => {
    expect(PICTURE_TOPICS.length).toBeGreaterThanOrEqual(10);
    expect(new Set(PICTURE_TOPICS.map((t) => t.id)).size).toBe(PICTURE_TOPICS.length);
    for (const t of PICTURE_TOPICS) {
      expect(PICTURE_TOPIC_BY_ID[t.id]).toBe(t);
      expect(t.title && t.es && t.pic, t.id).toBeTruthy();
      expect(['A1', 'A2'], t.id).toContain(t.level);
      expect(t.ids.length, t.id).toBeGreaterThanOrEqual(10);
      expect(t.ids.length, t.id).toBeLessThanOrEqual(20);
      expect(new Set(t.ids).size, `${t.id} repeats a word`).toBe(t.ids.length);
      for (const id of t.ids) {
        const v = VOCAB_BY_ID[id];
        expect(v, `${t.id}: ${id} is not in the bank`).toBeDefined();
        expect(v.pic, `${t.id}: ${id} has no picture`).toBeTruthy();
        expect(['A1', 'A2'], `${t.id}: ${id}`).toContain(v.level);
        // A topic word is either a new word or an existing one given a picture.
        expect(newIds.has(id) || id in PICS, `${t.id}: ${id}`).toBe(true);
      }
    }
  });

  it('keeps pictures, meanings and words apart inside a topic, in every region', () => {
    for (const t of PICTURE_TOPICS) {
      const items = itemsOf(t.id);
      expect(new Set(items.map((v) => v.pic)).size, `${t.id} pictures`).toBe(items.length);
      expect(new Set(items.map((v) => v.en)).size, `${t.id} meanings`).toBe(items.length);
      for (const r of REGIONS) {
        const bare = items.map((v) => vocabForm(v, r).replace(ARTICLE, '').toLowerCase());
        expect(new Set(bare).size, `${t.id} words in ${r}`).toBe(items.length);
      }
    }
  });

  it('gives new words a "w-" id, a picture and a topic, and registers each once', () => {
    expect(WORD_ITEMS.length).toBeGreaterThan(0);
    expect(newIds.size).toBe(WORD_ITEMS.length);
    const used = new Set(PICTURE_TOPICS.flatMap((t) => t.ids));
    for (const v of WORD_ITEMS) {
      expect(v.id.startsWith('w-'), v.id).toBe(true);
      expect(VOCAB_BY_ID[v.id], v.id).toBe(v);
      expect(VOCAB.filter((x) => x.id === v.id), v.id).toHaveLength(1);
      expect(used.has(v.id), `${v.id} is in no topic`).toBe(true);
      expect(v.pic, v.id).toBeTruthy();
      expect(['A1', 'A2'], v.id).toContain(v.level);
      for (const f of regionForms(v)) expect(f, v.id).not.toMatch(/\s{2}|^\s|\s$/);
    }
    // No other word in the bank starts with "w-": the prefix marks the word bank's own words.
    for (const v of BASE) if (!newIds.has(v.id)) expect(v.id.startsWith('w-'), v.id).toBe(false);
  });

  it('gives each noun an article that agrees with its gender (el/los masculine, la/las feminine)', () => {
    for (const t of PICTURE_TOPICS) {
      for (const v of itemsOf(t.id)) {
        // Older words may list a second word after "/" (el bus / la buseta); the first one carries the gender.
        const firsts = regionForms(v).map((f) => (newIds.has(v.id) ? f : f.split(/\s+\/\s+/)[0]));
        const parts = newIds.has(v.id) ? firsts.flatMap((f) => f.split(/\s+\/\s+/)) : firsts;
        const articles = parts.map((f) => f.match(ARTICLE)?.[1].toLowerCase());
        if (v.gender) {
          for (let k = 0; k < parts.length; k++) {
            expect(articles[k], `${t.id}: ${v.id} "${parts[k]}" needs its article`).toBeDefined();
            expect(genderOf(articles[k]), `${t.id}: ${v.id} "${parts[k]}"`).toBe(v.gender);
          }
        } else if (newIds.has(v.id) && articles.some(Boolean)) {
          // A new noun is left without a gender only where the regions disagree (el plátano, la banana).
          expect(new Set(articles.map(genderOf)).size, `${v.id}: give it a gender`).toBeGreaterThan(1);
        }
      }
    }
    // Colours are given in the masculine form with no article (rainbow aside: el arcoíris).
    for (const v of itemsOf('colours')) {
      if (v.id === 'w-arcoiris') continue;
      for (const f of regionForms(v)) expect(f, v.id).not.toMatch(ARTICLE);
      expect(v.gender, v.id).toBeUndefined();
    }
  });

  it('has no two words with the same Spain form, and adds none the bank already had', () => {
    // Storyline words the word packs repeated before the word bank was added (not the word bank's doing).
    const KNOWN = new Set(['la escalera', 'la cita', 'la receta', 'la reunión']);
    const seen = new Map<string, string[]>();
    for (const v of BASE) {
      const k = v.es.trim().toLowerCase();
      seen.set(k, [...(seen.get(k) ?? []), v.id]);
    }
    const twice = [...seen].filter(([, ids]) => ids.length > 1);
    for (const [form, ids] of twice) expect(KNOWN.has(form), `"${form}" is in the bank twice (${ids.join(', ')})`).toBe(true);
    for (const v of WORD_ITEMS) expect(seen.get(v.es.toLowerCase()), `${v.id}: "${v.es}"`).toEqual([v.id]);
  });

  it('pictures only words that already exist, and the pictures reach them', () => {
    expect(Object.keys(PICS).length).toBeGreaterThan(0);
    for (const [id, pic] of Object.entries(PICS)) {
      expect(newIds.has(id), id).toBe(false);
      expect(VOCAB_BY_ID[id], `${id} is not in the bank`).toBeDefined();
      expect(VOCAB_BY_ID[id].pic, id).toBe(pic);
    }
  });

  it('with the city stories and interest topics loaded, new words repeat only the known ones', async () => {
    await import('../src/data/story');
    await import('../src/data/topics');
    expect(VOCAB.length).toBeGreaterThan(BASE.length);
    // These new words are also an interest-topic word or a Seville word (a separate card for the same word).
    // Interest-topic words already repeat storyline words the same way (el gol, el estadio, la camiseta).
    const KNOWN = new Set(['w-perro:tp-dogs-1', 'w-bicicleta:tp-cycling-1', 'w-calor:sev-calor', 'w-zapatillas:tp-running-2', 'w-botas:tp-hiking-4', 'w-gorra:tp-golf-10', 'w-mochila:tp-hiking-3']);
    for (const v of WORD_ITEMS) {
      for (const o of VOCAB) {
        if (o.id === v.id || o.es.toLowerCase() !== v.es.toLowerCase()) continue;
        expect(KNOWN.has(`${v.id}:${o.id}`), `"${v.es}" is both ${v.id} and ${o.id}`).toBe(true);
      }
    }
    // Loading them leaves the word bank's words and pictures as they were.
    for (const t of PICTURE_TOPICS) for (const id of t.ids) expect(VOCAB_BY_ID[id]?.pic, id).toBeTruthy();
  });
});

describe('picture word bank: practice questions', () => {
  /** Every topic × region × less typing × 10 and 8 questions, three random sources each. */
  function eachSet(fn: (qs: WordQuestion[], ctx: { topic: string; region: Region; lessTyping: boolean; count: number; items: VocabItem[] }) => void) {
    let seed = 100;
    for (const t of PICTURE_TOPICS) {
      const items = itemsOf(t.id);
      for (const region of REGIONS) for (const lessTyping of [false, true]) for (const count of [10, 8]) {
        for (let k = 0; k < 3; k++) fn(buildWordQuiz(items, { count, lessTyping, region, rand: seeded(seed++) }), { topic: t.id, region, lessTyping, count, items });
      }
    }
  }

  it('gives the number of questions asked for', () => {
    const items = itemsOf('animals');
    for (const count of [1, 3, 5, 8, 10, 12, 20]) {
      expect(buildWordQuiz(items, { count, region: 'spain', rand: seeded(count) }), `${count}`).toHaveLength(count);
      expect(buildWordQuiz(items, { count, region: 'spain', lessTyping: true, rand: seeded(count) }), `${count} less typing`).toHaveLength(count);
    }
    expect(buildWordQuiz(items, { count: 0, region: 'spain' })).toEqual([]);
    expect(buildWordQuiz([], { count: 10, region: 'spain' })).toEqual([]);
    eachSet((qs, { topic, count }) => expect(qs, topic).toHaveLength(count));
  });

  it('mixes the kinds, with recognition before production', () => {
    eachSet((qs, { topic, region, lessTyping, count }) => {
      const where = `${topic} ${region} ${count} ${lessTyping}`;
      const kinds = qs.map((q) => q.kind);
      expect(new Set(kinds).size, `${where}: ${kinds.join(', ')}`).toBeGreaterThanOrEqual(4);
      expect(RECOGNITION, where).toContain(kinds[0]);
      const firstProduction = kinds.findIndex((k) => PRODUCTION.includes(k));
      expect(firstProduction, `${where}: no spelling or typing`).toBeGreaterThan(0);
      expect(kinds.slice(0, firstProduction).some((k) => RECOGNITION.includes(k)), where).toBe(true);
      // Production comes in the last part of the set, never in its first three questions.
      expect(firstProduction, where).toBeGreaterThanOrEqual(3);
    });
  });

  it('gives each choice question four different options, one of them right', () => {
    eachSet((qs, { topic, region, items }) => {
      const forms = new Set(items.map((v) => vocabForm(v, region)));
      for (const q of qs) {
        const where = `${topic} ${region} ${q.kind} ${q.id}`;
        if (q.kind === 'pic-word') {
          expect(q.options, where).toHaveLength(4);
          expect(new Set(q.options).size, where).toBe(4);
          expect(q.options.filter((o) => o === q.word), where).toHaveLength(1);
          for (const o of q.options) expect(forms.has(o), `${where}: "${o}"`).toBe(true);
        } else if (q.kind === 'word-pic' || q.kind === 'listen-pic') {
          expect(q.options, where).toHaveLength(4);
          expect(new Set(q.options.map((o) => o.id)).size, where).toBe(4);
          expect(new Set(q.options.map((o) => o.pic)).size, where).toBe(4);
          expect(q.options.filter((o) => o.id === q.id), where).toHaveLength(1);
          for (const o of q.options) {
            expect(VOCAB_BY_ID[o.id]?.pic, where).toBe(o.pic);
            expect(VOCAB_BY_ID[o.id]?.en, where).toBe(o.en);
            expect(items.some((v) => v.id === o.id), where).toBe(true);
          }
        } else if (q.kind === 'match') {
          expect(q.pairs, where).toHaveLength(4);
          expect(new Set(q.pairs.map((p) => p.id)).size, where).toBe(4);
          expect(new Set(q.pairs.map((p) => p.pic)).size, where).toBe(4);
          expect(new Set(q.pairs.map((p) => p.word)).size, where).toBe(4);
          expect([...q.order].sort(), where).toEqual(q.pairs.map((p) => p.id).sort());
        }
      }
    });
  });

  it('asks "el or la?" only for single nouns with el or la, and the answer is their article', () => {
    let asked = 0;
    eachSet((qs, { topic, region }) => {
      for (const q of qs) {
        if (q.kind !== 'gender') continue;
        asked++;
        const v = VOCAB_BY_ID[q.id];
        const form = vocabForm(v, region);
        const where = `${topic} ${region} ${q.id} "${form}"`;
        expect(form, where).toMatch(/^(el|la) [^\s/]+$/);
        expect(q.word, where).toBe(form);
        expect(`${q.answer} ${q.noun}`, where).toBe(form);
        expect(splitArticle(form).article, where).toBe(q.answer);
        if (v.gender) expect(v.gender, where).toBe(q.answer === 'el' ? 'm' : 'f');
      }
    });
    expect(asked).toBeGreaterThan(100);
    // No el / la question for colours, plurals or phrases.
    const noArticle = [...itemsOf('colours').filter((v) => v.id !== 'w-arcoiris'), VOCAB_BY_ID['w-pantalones'], VOCAB_BY_ID['w-guantes'], VOCAB_BY_ID.izquierda, VOCAB_BY_ID.derecha];
    for (let s = 1; s <= 30; s++) {
      const qs = buildWordQuiz(noArticle, { count: 12, region: 'spain', rand: seeded(s) });
      expect(qs.filter((q) => q.kind === 'gender')).toEqual([]);
    }
  });

  it('never asks to type with less typing, and does without it', () => {
    eachSet((qs, { topic, region, lessTyping, count }) => {
      const typed = qs.filter((q) => q.kind === 'type').length;
      if (lessTyping) expect(typed, `${topic} ${region} ${count}`).toBe(0);
      else if (count === 10) expect(typed, `${topic} ${region}`).toBeGreaterThan(0);
    });
  });

  it('spells with one tile per letter, and accepts typing with or without the article', () => {
    eachSet((qs, { topic, region }) => {
      for (const q of qs) {
        const where = `${topic} ${region} ${q.kind} ${q.id}`;
        if (q.kind === 'spell') {
          expect(q.answer, where).toBe(bareWord(q.word).toLowerCase());
          expect(q.tiles, where).toHaveLength([...q.answer].length);
          expect([...q.tiles].sort(), where).toEqual([...q.answer].sort());
        }
        if (q.kind === 'type') {
          // Each way of saying it (el gimnasio / el gym), with or without its article; and the test hook's answer.
          for (const alt of q.word.split(/\s+\/\s+/)) {
            expect(checkAnswer(alt, q.answers), `${where} "${alt}"`).toBe('correct');
            expect(checkAnswer(bareWord(alt), q.answers), `${where} "${bareWord(alt)}"`).toBe('correct');
          }
          expect(checkAnswer(answerOf(q), q.answers), `${where} "${answerOf(q)}"`).toBe('correct');
          expect(answerOf(q), where).toBe(bareWord(mainForm(q.word)));
        }
      }
    });
  });

  it('gives a typed word with two ways of saying it the first one as its answer', () => {
    // Mexico: "el gimnasio / el gym". The answer (and the hint) is "gimnasio", not the whole line.
    const gym = VOCAB_BY_ID.gimnasio;
    let found = 0;
    for (let s = 1; s <= 60; s++) {
      for (const q of buildWordQuiz([gym, ...itemsOf('sport').filter((v) => v.id !== 'gimnasio')], { count: 10, region: 'mexico', rand: seeded(s) })) {
        if (q.kind !== 'type' || q.id !== 'gimnasio') continue;
        found++;
        expect(q.word).toBe('el gimnasio / el gym');
        expect(answerOf(q)).toBe('gimnasio');
        for (const a of ['el gimnasio', 'gimnasio', 'el gym', 'gym']) expect(checkAnswer(a, q.answers), a).toBe('correct');
        expect(checkAnswer('gimnasio / el gym', q.answers)).toBe('wrong');
      }
    }
    expect(found).toBeGreaterThan(0);
  });

  it('uses the regional word in Mexico, Argentina and Colombia', () => {
    for (const region of LATAM) {
      for (const t of PICTURE_TOPICS) {
        const items = itemsOf(t.id);
        const variants = items.filter((v) => vocabForm(v, region) !== v.es);
        if (!variants.length) continue;
        const regional = new Set(items.map((v) => vocabForm(v, region)));
        const shown = new Set<string>();
        for (let s = 1; s <= 40; s++) {
          for (const lessTyping of [false, true]) {
            for (const q of buildWordQuiz(items, { count: 10, lessTyping, region, rand: seeded(s * 7 + region.length) })) {
              for (const w of spanishShown(q)) shown.add(w);
              if (q.kind !== 'match') expect(q.word, `${t.id} ${region} ${q.id}`).toBe(vocabForm(VOCAB_BY_ID[q.id], region));
              if (q.kind === 'spell') expect(q.answer, `${t.id} ${region}`).toBe(bareWord(vocabForm(VOCAB_BY_ID[q.id], region)).toLowerCase());
            }
          }
        }
        for (const v of variants) {
          // The Spain word never comes up there (unless it is also that region's word for something else)...
          if (!regional.has(v.es)) expect(shown.has(v.es), `${t.id} ${region}: "${v.es}" shown`).toBe(false);
          // ...and the regional word does.
          expect(shown.has(vocabForm(v, region)), `${t.id} ${region}: "${vocabForm(v, region)}" never shown`).toBe(true);
        }
      }
    }
  });

  it('teaches the everyday regional words named for the word bank', () => {
    const shownIn = (topic: string, region: Region) => {
      const out = new Set<string>();
      for (let s = 1; s <= 40; s++) for (const q of buildWordQuiz(itemsOf(topic), { count: 10, region, rand: seeded(s) })) for (const w of spanishShown(q)) out.add(w);
      return out;
    };
    const expectShown = (topic: string, region: Region, words: string[]) => {
      const shown = shownIn(topic, region);
      for (const w of words) expect(shown.has(w), `${topic} ${region}: "${w}"`).toBe(true);
    };
    expectShown('food', 'spain', ['el zumo']);
    expectShown('food', 'mexico', ['el jugo']);
    expectShown('fruit-veg', 'spain', ['el melocotón', 'la fresa', 'la patata']);
    expectShown('fruit-veg', 'mexico', ['el durazno', 'la papa']);
    expectShown('fruit-veg', 'argentina', ['el durazno', 'la frutilla', 'la papa']);
    expectShown('fruit-veg', 'colombia', ['el durazno', 'la papa']);
    expectShown('transport', 'mexico', ['el carro', 'el camión']);
    expectShown('transport', 'argentina', ['el auto', 'el colectivo']);
    expectShown('transport', 'colombia', ['el carro']);
    expectShown('outerwear', 'spain', ['la chaqueta']);
    expectShown('outerwear', 'mexico', ['la chamarra']);
    expectShown('outerwear', 'argentina', ['la campera']);
    expectShown('clothes', 'spain', ['el jersey', 'los vaqueros']);
    expectShown('clothes', 'mexico', ['el suéter', 'los jeans']);
    expectShown('footwear', 'mexico', ['los tenis', 'las pantuflas']);
    expectShown('accessories', 'mexico', ['los aretes']);
    expectShown('accessories', 'spain', ['las gafas']);
    expectShown('accessories', 'mexico', ['los lentes']);
    expectShown('accessories', 'argentina', ['los anteojos']);
  });
});
