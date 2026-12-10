import { describe, expect, it } from 'vitest';
import { VERB_BY_INF, conjugate, correctedReviewPrompt, tensePattern, verbKey } from '../src/data/verbs';
import { toItem } from '../src/screens/Review';
import { memoryFor, sessionLabel } from '../src/screens/Verbs';
import { buildSession } from '../src/lib/exercises';
import { defaultState } from '../src/lib/state';
import type { SrsCard } from '../src/types';

// Reported 19 Nov: a tener card for él / ella in the past was labelled present. Three other places named the wrong
// tense next to a past answer: old answer sheets, the "Help me remember" pattern, and a grammar drill's results.

const card = (key: string): SrsCard => ({ key, ease: 2.5, intervalDays: 1, due: 0, reps: 1, lapses: 0, attempts: 1, correct: 1, lastSeen: 0, introducedAt: 0 });

describe('an answer sheet saved before the label was fixed', () => {
  it('names the tense its answer is in', () => {
    expect(correctedReviewPrompt('to have — present perfect: él / ella · tener', 'tuvo')).toBe('to have — preterite: él / ella · tener');
    expect(correctedReviewPrompt('to have — present perfect: él / ella · tener', 'tenía')).toBe('to have — imperfect: él / ella · tener');
    expect(correctedReviewPrompt('to have — present perfect: yo · tener', 'tendré')).toBe('to have — future: yo · tener');
  });
  it('leaves a real present perfect, an unknown answer and any other line as they were saved', () => {
    expect(correctedReviewPrompt('to have — present perfect: él / ella · tener', 'ha tenido')).toBe('to have — present perfect: él / ella · tener');
    expect(correctedReviewPrompt('to have — present perfect: él / ella · tener', 'xyz')).toBe('to have — present perfect: él / ella · tener');
    expect(correctedReviewPrompt('to have — present perfect: él / ella · tener')).toBe('to have — present perfect: él / ella · tener');
    expect(correctedReviewPrompt('to have — preterite: él / ella · tener', 'tuvo')).toBe('to have — preterite: él / ella · tener');
    expect(correctedReviewPrompt('Q: ¿Qué hiciste ayer?', 'Fui al cine')).toBe('Q: ¿Qué hiciste ayer?');
  });
});

describe('"Help me remember" on a past card', () => {
  it('gives the forms of the card’s own tense, not the present’s', () => {
    const it = toItem(card(verbKey('tener', 'preterite', 2)), 'spain')!;
    expect(it.memory!.pattern).toMatch(/^Preterite of tener: tuve, tuviste, ___, tuvimos/);
    expect(it.memory!.pattern).not.toMatch(/tengo|tienes|tiene\b/);
    // The present keeps the verb's own note.
    expect(toItem(card(verbKey('tener', 'present', 2)), 'spain')!.memory!.pattern).toMatch(/tengo/);
  });
  it('gives the boot only where it holds: the present, not the past', () => {
    const pensar = VERB_BY_INF.pensar;
    expect(memoryFor(pensar, 'present', 'piensa', 'k').pattern).toMatch(/boot/);
    expect(memoryFor(pensar, 'preterite', 'pensó', 'k').pattern).not.toMatch(/boot/);
    expect(memoryFor(pensar, 'imperfect', 'pensaba', 'k').pattern).not.toMatch(/boot/);
    expect(tensePattern(pensar, 'subjunctive', conjugate(pensar, 'subjunctive', 2))).toMatch(/boot/);
  });
});

describe('a grammar drill’s results', () => {
  it('are named after the drill, not the gym’s tense', () => {
    const state = defaultState();
    const drill = buildSession({ state, tense: 'present', mode: 'pret-imp', rng: () => 0.3 });
    expect(drill.length).toBeGreaterThan(0);
    expect(sessionLabel(drill, 'present')).toBe('Preterite vs imperfect');
    expect(sessionLabel(buildSession({ state, tense: 'present', mode: 'ser-estar', rng: () => 0.3 }), 'present')).toBe('Ser vs estar');
    expect(sessionLabel(buildSession({ state, tense: 'imperfect', rng: () => 0.3 }), 'imperfect')).toBe('Imperfect');
  });
});
