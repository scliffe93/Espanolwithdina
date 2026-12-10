import { describe, expect, it } from 'vitest';
import { PICTURE_TOPICS, PICTURE_TOPIC_BY_ID } from '../src/data/wordBank';
import { VOCAB_BY_ID, vocabForm, type VocabItem } from '../src/data/vocab';
import { answerOf, bareWord, buildWordQuiz, mainForm, planKinds, splitArticle, type WordKind, type WordQuestion } from '../src/lib/wordQuiz';
import { checkAnswer } from '../src/lib/answer';
import type { Region } from '../src/types';

const REGIONS: Region[] = ['spain', 'mexico', 'argentina', 'colombia'];
const RECOGNITION: WordKind[] = ['pic-word', 'word-pic', 'listen-pic'];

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

const itemsOf = (topicId: string): VocabItem[] => PICTURE_TOPIC_BY_ID[topicId].ids.map((id) => VOCAB_BY_ID[id]);

function eachSet(fn: (qs: WordQuestion[], ctx: { topic: string; region: Region; lessTyping: boolean; count: number; items: VocabItem[] }) => void) {
  let seed = 1;
  for (const t of PICTURE_TOPICS) {
    const items = itemsOf(t.id);
    for (const region of REGIONS) {
      for (const lessTyping of [false, true]) {
        for (const count of [10, 8]) {
          for (let k = 0; k < 3; k++) {
            const qs = buildWordQuiz(items, { count, lessTyping, region, rand: seeded(seed++) });
            fn(qs, { topic: t.id, region, lessTyping, count, items });
          }
        }
      }
    }
  }
}

describe('picture word bank questions', () => {
  it('plans recognition first and production last', () => {
    expect(planKinds(10)).toEqual(['pic-word', 'word-pic', 'listen-pic', 'pic-word', 'gender', 'match', 'word-pic', 'spell', 'type', 'spell']);
    expect(planKinds(8)).toHaveLength(8);
    expect(planKinds(8, true)).not.toContain('type');
    expect(planKinds(0)).toEqual([]);
  });

  it('gives a full set for every topic and region, recognition first, no typing with less typing', () => {
    eachSet((qs, { topic, lessTyping, count }) => {
      const where = `${topic} ${count} ${lessTyping}`;
      expect(qs, where).toHaveLength(count);
      expect(RECOGNITION, where).toContain(qs[0].kind);
      expect(RECOGNITION, where).toContain(qs[1].kind);
      expect(RECOGNITION, where).toContain(qs[2].kind);
      const firstProduction = qs.findIndex((q) => q.kind === 'spell' || q.kind === 'type');
      if (firstProduction >= 0) expect(firstProduction, where).toBeGreaterThanOrEqual(4);
      if (lessTyping) expect(qs.some((q) => q.kind === 'type'), where).toBe(false);
      expect(qs.filter((q) => q.kind === 'match').length, where).toBeLessThanOrEqual(1);
      // The same word is never asked twice in a row.
      for (let i = 1; i < qs.length; i++) if (qs[i].kind !== 'match' && qs[i - 1].kind !== 'match') expect(qs[i].id, where).not.toBe(qs[i - 1].id);
    });
  });

  it('builds each kind so that it can be answered, in the regional form', () => {
    eachSet((qs, { topic, region, items }) => {
      const ids = new Set(items.map((v) => v.id));
      for (const q of qs) {
        const where = `${topic} ${region} ${q.kind} ${q.id}`;
        expect(ids.has(q.id), where).toBe(true);
        if (q.kind !== 'match') {
          const v = VOCAB_BY_ID[q.id];
          expect(q.word, where).toBe(vocabForm(v, region));
          expect(q.pic, where).toBe(v.pic);
        }
        switch (q.kind) {
          case 'pic-word': {
            expect(q.options, where).toHaveLength(4);
            expect(new Set(q.options).size, where).toBe(4);
            expect(q.options.filter((o) => o === q.word), where).toHaveLength(1);
            const forms = new Set(items.map((v) => vocabForm(v, region)));
            for (const o of q.options) expect(forms.has(o), where).toBe(true);
            break;
          }
          case 'word-pic':
          case 'listen-pic':
            expect(q.options, where).toHaveLength(4);
            expect(new Set(q.options.map((o) => o.id)).size, where).toBe(4);
            expect(new Set(q.options.map((o) => o.pic)).size, where).toBe(4);
            expect(q.options.filter((o) => o.id === q.id), where).toHaveLength(1);
            break;
          case 'gender': {
            const { article, rest } = splitArticle(q.word);
            expect(article, where).toBe(q.answer);
            expect(rest, where).toBe(q.noun);
            expect(q.noun, where).toMatch(/^[^\s/]+$/);
            const g = VOCAB_BY_ID[q.id].gender;
            if (g) expect(g, where).toBe(q.answer === 'el' ? 'm' : 'f');
            break;
          }
          case 'spell':
            expect(q.answer, where).toBe(bareWord(q.word).toLowerCase());
            expect(q.answer, where).toMatch(/^[a-záéíóúüñ]{3,8}$/);
            expect([...q.tiles].sort().join(''), where).toBe([...q.answer].sort().join(''));
            break;
          case 'match':
            expect(q.pairs, where).toHaveLength(4);
            expect(new Set(q.pairs.map((p) => p.id)).size, where).toBe(4);
            expect(new Set(q.pairs.map((p) => p.pic)).size, where).toBe(4);
            expect([...q.order].sort(), where).toEqual(q.pairs.map((p) => p.id).sort());
            for (const p of q.pairs) expect(p.word, where).toBe(vocabForm(VOCAB_BY_ID[p.id], region));
            expect(answerOf(q), where).toBe(q.pairs.map((p) => p.id).join(','));
            break;
          case 'type':
            expect(checkAnswer(mainForm(q.word), q.answers), where).toBe('correct');
            expect(checkAnswer(answerOf(q), q.answers), where).toBe('correct');
            break;
        }
      }
    });
  });

  it('keeps pictures close in meaning apart as options', () => {
    const items = itemsOf('weather');
    for (let s = 1; s < 200; s++) {
      for (const q of buildWordQuiz(items, { count: 10, region: 'spain', rand: seeded(s) })) {
        if (q.kind !== 'word-pic' && q.kind !== 'listen-pic') continue;
        const opts = q.options.map((o) => o.id);
        if (q.id === 'w-sol') expect(opts.some((id) => id === 'w-calor' || id === 'w-verano')).toBe(false);
        if (q.id === 'w-nieve') expect(opts.some((id) => id === 'w-frio' || id === 'w-invierno')).toBe(false);
      }
    }
  });

  it('accepts typed answers with or without the article', () => {
    const items = itemsOf('animals');
    const q = buildWordQuiz(items, { count: 10, region: 'spain', rand: seeded(7) }).find((x) => x.kind === 'type');
    expect(q).toBeDefined();
    if (q?.kind !== 'type') return;
    expect(checkAnswer(q.word, q.answers)).toBe('correct');
    expect(checkAnswer(bareWord(q.word), q.answers)).toBe('correct');
  });

  it('is the same for the same random source, and copes with tiny lists', () => {
    const items = itemsOf('food');
    const a = buildWordQuiz(items, { count: 10, region: 'mexico', rand: seeded(42) });
    const b = buildWordQuiz(items, { count: 10, region: 'mexico', rand: seeded(42) });
    expect(a).toEqual(b);
    expect(buildWordQuiz([], { count: 10, region: 'spain' })).toEqual([]);
    const one = buildWordQuiz([VOCAB_BY_ID['w-perro']], { count: 5, region: 'spain', rand: seeded(3) });
    expect(one.length).toBe(5);
    for (const q of one) expect(['gender', 'spell', 'type']).toContain(q.kind);
    const oneLess = buildWordQuiz([VOCAB_BY_ID['w-perro']], { count: 5, region: 'spain', lessTyping: true, rand: seeded(3) });
    for (const q of oneLess) expect(q.kind).not.toBe('type');
  });

  it('never asks el or la for a word whose article and gender disagree', () => {
    const agua: VocabItem = { id: 'x-agua', es: 'el agua', en: 'water', theme: 'food', level: 'A1', gender: 'f', pic: '💧' };
    const qs = buildWordQuiz([agua, VOCAB_BY_ID['w-perro'], VOCAB_BY_ID['w-gato'], VOCAB_BY_ID['w-vaca'], VOCAB_BY_ID['w-leon']], { count: 30, region: 'spain', rand: seeded(5) });
    expect(qs.some((q) => q.kind === 'gender' && q.id === 'x-agua')).toBe(false);
  });
});
