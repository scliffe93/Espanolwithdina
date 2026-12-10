import { describe, expect, it } from 'vitest';
import { TENSES, VERB_BY_INF, conjugate, verbKey } from '../src/data/verbs';
import { toItem } from '../src/screens/Review';
import type { SrsCard } from '../src/types';

const card = (key: string): SrsCard => ({ key, ease: 2.5, intervalDays: 1, due: 0, reps: 1, lapses: 0, attempts: 1, correct: 1, lastSeen: 0, introducedAt: 0 });

// Reported 19 Nov: a memory-review card for a past form said "present" ("to have — present perfect", answer tuvo).
describe('a verb card in memory review', () => {
  it('names the tense its answer is in: tener for él / ella in every tense', () => {
    const tener = VERB_BY_INF.tener;
    for (const t of TENSES) {
      const it = toItem(card(verbKey('tener', t.id, 2)), 'spain');
      expect(it, t.id).not.toBeNull();
      expect(it!.prompt).toBe('él / ella · tener');
      expect(it!.sub, t.id).toBe(`to have — ${t.label.toLowerCase()}`);
      expect(it!.answers, t.id).toEqual([conjugate(tener, t.id, 2)]);
    }
    expect(toItem(card(verbKey('tener', 'preterite', 2)), 'spain')).toMatchObject({ sub: 'to have — preterite', display: 'tuvo' });
    expect(toItem(card(verbKey('tener', 'imperfect', 2)), 'spain')).toMatchObject({ sub: 'to have — imperfect', display: 'tenía' });
  });
  it('never says "present" when the answer is a past form', () => {
    for (const tense of ['preterite', 'imperfect', 'pluperfect'] as const) {
      for (const inf of ['tener', 'hablar', 'ser', 'ir', 'hacer']) {
        expect(toItem(card(verbKey(inf, tense, 2)), 'spain')!.sub, `${inf} ${tense}`).not.toMatch(/present/);
      }
    }
  });
});
