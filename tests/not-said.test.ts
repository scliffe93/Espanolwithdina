import { describe, expect, it } from 'vitest';
import { TENSES, VERBS, VERB_BY_INF, conjugate, hasTense, setActiveVariety, verbKey } from '../src/data/verbs';
import { notSaid, notSaidRecord } from '../src/data/verbUsage';
import { buildSession, formOptions, personsWithForm, pickVerbs } from '../src/lib/exercises';
import { defaultState, migrate } from '../src/lib/state';
import { toItem } from '../src/screens/Review';
import { gridVerbs } from '../src/screens/VerbGrid';
import { personFor } from '../src/screens/games/level';
import { formIndex } from '../src/lib/material';
import { followUpFor, type AdaptHomework } from '../supabase/functions/_shared/adapt';
import { lessonBrief } from '../supabase/functions/_shared/brief';
import type { AppState, MistakeRecord } from '../src/types';

// Estar has no present progressive: estar + the gerund of estar is not said. The app never builds, asks, shows or
// keeps it (src/data/verbUsage.ts).
// The word on its own: prestando, contestando and manifestando are real forms of other verbs.
const ESTANDO = /(^|[^a-záéíóúñü])estando(?![a-záéíóúñü])/i;
const estar = VERB_BY_INF.estar;

describe('estar has no present progressive', () => {
  it('has no form in that tense, in any person or variety, and keeps every other tense', () => {
    for (const variety of ['spain', 'mexico', 'argentina'] as const) {
      for (let p = 0; p < 6; p++) expect(conjugate(estar, 'progressive', p, variety)).toBe('');
    }
    expect(hasTense(estar, 'progressive')).toBe(false);
    expect(notSaid('estar', 'progressive')).toBe(true);
    for (const t of TENSES.filter((x) => x.id !== 'progressive')) expect(hasTense(estar, t.id)).toBe(true);
    expect(conjugate(estar, 'present', 0)).toBe('estoy');
    expect(conjugate(estar, 'perfect', 0)).toBe('he estado');
    // Other verbs keep the progressive, with estar as the helper.
    expect(conjugate(VERB_BY_INF.hablar, 'progressive', 0)).toBe('estoy hablando');
    expect(hasTense(VERB_BY_INF.ser, 'progressive')).toBe(true);
  });

  it('no form of any verb, tense, person or variety contains it, and no answer choice offers it', () => {
    const found: string[] = [];
    for (const variety of ['spain', 'mexico', 'argentina'] as const) {
      setActiveVariety(variety);
      for (const v of VERBS) for (const t of TENSES) for (let p = 0; p < 6; p++) {
        const f = conjugate(v, t.id, p, variety);
        if (ESTANDO.test(f)) found.push(`${v.inf} ${t.id} ${p}: ${f}`);
        if (!f) continue;
        for (const o of formOptions(v, t.id, p, variety)) if (ESTANDO.test(o)) found.push(`option ${v.inf} ${t.id} ${p}: ${o}`);
      }
    }
    setActiveVariety('spain');
    expect(found).toEqual([]);
  });

  it('is never in a verb gym session, even when the teacher chose estar', () => {
    const state = defaultState();
    const found: string[] = [];
    for (const focus of [undefined, ['estar'], ['estar', 'hablar'], ['ser', 'estar', 'tener']]) {
      for (let n = 0; n < 60; n++) {
        const s = buildSession({ state, tense: 'progressive', focus });
        expect(s.length).toBeGreaterThanOrEqual(12);
        const text = JSON.stringify(s);
        if (ESTANDO.test(text)) found.push(`${focus}: ${text.slice(0, 200)}`);
        for (const ex of s) if ('verb' in ex && ex.verb === 'estar') found.push(`${focus}: ${ex.kind} on estar`);
      }
    }
    expect(found).toEqual([]);
  });

  it('is never picked for a progressive drill, so a session still has five verbs', () => {
    const picked = pickVerbs(defaultState(), 'progressive', 5);
    expect(picked).not.toContain('estar');
    expect(picked).toHaveLength(5);
    expect(pickVerbs(defaultState(), 'present', 5)).toContain('estar');
  });

  it('is never in the grid drill or the verb games', () => {
    expect(gridVerbs(defaultState(), 'progressive', 4, ['estar', 'hablar'], null, null, 'spain')).not.toContain('estar');
    expect(personsWithForm(estar, 'progressive', 'spain')).toEqual([]);
    expect(personFor(estar, 'progressive', 'spain')).toBeNull();
  });

  it('is not read as a verb form in a teacher\'s text', () => {
    const idx = formIndex();
    for (const f of ['estoy estando', 'estás estando', 'está estando', 'estamos estando', 'estáis estando', 'están estando']) expect(idx.get(f)).toBeUndefined();
    expect(idx.get('estoy hablando')?.some((h) => h.inf === 'hablar' && h.tense === 'progressive')).toBe(true);
  });
});

describe('old progress for it', () => {
  const mistake = (key: string, expected: string): MistakeRecord => ({ at: 1, key, expected, given: 'x', category: 'other', context: 'Verb gym' });
  const card = (key: string) => ({ key, ease: 2.5, interval: 1, due: 0, attempts: 3, correct: 1, lastSeen: 0 });
  const saved = (): Partial<AppState> => {
    const s = defaultState();
    return {
      ...s,
      srs: {
        [verbKey('estar', 'progressive', 0)]: card(verbKey('estar', 'progressive', 0)) as never,
        [verbKey('estar', 'progressive', 5)]: card(verbKey('estar', 'progressive', 5)) as never,
        [verbKey('estar', 'present', 0)]: card(verbKey('estar', 'present', 0)) as never,
        [verbKey('hablar', 'progressive', 0)]: card(verbKey('hablar', 'progressive', 0)) as never,
      },
      days: {
        '2026-12-01': { ...(s.days['2026-12-01'] ?? {}), date: '2026-12-01', mistakes: [
          mistake(verbKey('estar', 'progressive', 2), 'está estando'),
          mistake('match', 'yo → estoy estando · tú → estás estando'),
          mistake(verbKey('estar', 'present', 0), 'estoy'),
          mistake(verbKey('hablar', 'progressive', 0), 'estoy hablando'),
          mistake('material', 'Estábamos contestando'),
        ] } as never,
      },
    };
  };

  it('drops the cards and mistakes on load and keeps everything else', () => {
    const s = migrate(saved());
    expect(Object.keys(s.srs).sort()).toEqual([verbKey('estar', 'present', 0), verbKey('hablar', 'progressive', 0)].sort());
    expect(s.days['2026-12-01'].mistakes.map((m) => m.expected)).toEqual(['estoy', 'estoy hablando', 'Estábamos contestando']);
    // Loading again changes nothing more.
    expect(migrate(s)).toEqual(s);
  });

  it('leaves a save without any of it as it was', () => {
    const s = defaultState();
    const again = migrate(s);
    expect(again.srs).toBe(s.srs);
    expect(again.days).toBe(s.days);
  });

  it('matches only the form itself', () => {
    expect(notSaidRecord(verbKey('estar', 'progressive', 3))).toBe(true);
    expect(notSaidRecord(verbKey('estar', 'preterite', 3))).toBe(false);
    expect(notSaidRecord(verbKey('ser', 'progressive', 3))).toBe(false);
    expect(notSaidRecord('x', 'Están estando')).toBe(true);
    expect(notSaidRecord('x', 'Estando en casa, oí un ruido')).toBe(false);
    expect(notSaidRecord('x', 'Está contestando')).toBe(false);
    expect(notSaidRecord('x', 'manifestando')).toBe(false);
  });

  it('a review card for it, from any copy not yet loaded, is never asked', () => {
    expect(toItem(card(verbKey('estar', 'progressive', 0)) as never, 'spain')).toBeNull();
  });

  it('is not quoted in the teacher\'s lesson brief', () => {
    const now = Date.parse('2026-12-10T12:00:00Z');
    const days = { '2026-12-09': { date: '2026-12-09', exercisesAttempted: 10, exercisesCorrect: 6, mistakes: [
      { at: now - 3600e3, key: verbKey('estar', 'progressive', 0), category: 'person-agreement', expected: 'estoy estando' },
      { at: now - 3600e3, key: 'old', category: 'person-agreement', expected: 'están estando' },
      { at: now - 3600e3, key: verbKey('hablar', 'progressive', 0), category: 'person-agreement', expected: 'estoy hablando' },
    ] } };
    const b = lessonBrief(days, [], now - 7 * 86_400_000, now);
    expect(JSON.stringify(b)).not.toMatch(ESTANDO);
    expect(b.mistakes[0]?.examples).toEqual(['estoy hablando']);
  });
});

describe('the next-tense homework', () => {
  const base: AdaptHomework = { id: 'h1', teacherId: 't', studentId: 's', status: 'submitted', assignedAt: '2026-11-09T10:00:00Z', dueAt: '2026-11-10T20:00:00Z', activity: { kind: 'verbs', title: 'Verb gym: estar, hablar (present)', verbs: ['estar', 'hablar'], tense: 'present' }, instructions: '', plan: { week: '2026-11-09', day: 2 }, result: { score: 0.95 } };

  it('leaves estar out of the progressive', () => {
    const f = followUpFor(base, '2026-11-10T18:00:00Z', 'x')!;
    expect(f.activity.tense).toBe('progressive');
    expect(f.activity.verbs).toEqual(['hablar']);
  });

  it('moves a drill of estar alone on to the present perfect', () => {
    const f = followUpFor({ ...base, activity: { ...base.activity, title: 'Verb gym: estar (present)', verbs: ['estar'] } }, '2026-11-10T18:00:00Z', 'x')!;
    expect(f.activity.tense).toBe('perfect');
    expect(f.activity.verbs).toEqual(['estar']);
    expect(f.activity.title).toBe('Stretch: Verb gym: estar (perfect)');
  });

  it('is unchanged for other verbs and for a drill where the app chooses', () => {
    const f = followUpFor({ ...base, activity: { kind: 'verbs', title: 'Verb gym (present)', tense: 'present' } }, '2026-11-10T18:00:00Z', 'x')!;
    expect(f.activity.tense).toBe('progressive');
    expect(f.activity.verbs).toBeUndefined();
  });
});

describe('saber has no present progressive either', () => {
  it('has no form, is never picked, and old progress for it goes', () => {
    const saber = VERB_BY_INF.saber;
    for (let p = 0; p < 6; p++) expect(conjugate(saber, 'progressive', p)).toBe('');
    expect(hasTense(saber, 'progressive')).toBe(false);
    expect(hasTense(saber, 'present')).toBe(true);
    expect(pickVerbs(defaultState(), 'progressive', 40)).not.toContain('saber');
    expect(notSaidRecord(verbKey('saber', 'progressive', 1))).toBe(true);
    expect(notSaidRecord('x', 'Estamos sabiendo')).toBe(true);
    for (let n = 0; n < 40; n++) {
      const s = buildSession({ state: defaultState(), tense: 'progressive', focus: ['saber', 'estar'] });
      expect(JSON.stringify(s)).not.toMatch(/sabiendo/);
    }
  });
});

describe('weather verbs have only "it"', () => {
  it('llover and nevar: only the third person singular, in every tense but the commands', () => {
    for (const inf of ['llover', 'nevar']) {
      const v = VERB_BY_INF[inf];
      for (const t of TENSES) for (let p = 0; p < 6; p++) {
        const f = conjugate(v, t.id, p);
        if (p === 2 && t.id !== 'imperative' && t.id !== 'negative-imperative') expect(f, `${inf} ${t.id} ${p}`).not.toBe('');
        else expect(f, `${inf} ${t.id} ${p}`).toBe('');
      }
      expect(personsWithForm(v, 'present', 'spain')).toEqual([2]);
    }
    expect(conjugate(VERB_BY_INF.llover, 'present', 2)).toBe('llueve');
    expect(conjugate(VERB_BY_INF.nevar, 'preterite', 2)).toBe('nevó');
    expect(conjugate(VERB_BY_INF.llover, 'progressive', 2)).toBe('está lloviendo');
  });

  it('are asked with no subject, as "it"', async () => {
    const { pronounFor } = await import('../src/lib/exercises');
    const { personEnglish } = await import('../src/data/verbs');
    expect(pronounFor(VERB_BY_INF.llover, 2)).toBe('');
    expect(personEnglish(VERB_BY_INF.nevar, 2)).toBe('it');
    expect(personEnglish(VERB_BY_INF.hablar, 2)).toBe('he / she / you (formal)');
    const card = toItem({ key: verbKey('llover', 'present', 2), ease: 2.5, interval: 1, due: 0, attempts: 2, correct: 1, lastSeen: 0 } as never, 'spain')!;
    expect(card.prompt).toBe('llover');
    expect(card.answers).toEqual(['llueve']);
  });

  it('never ask "yo llueve" in a session, a grid or a game, and old cards for other persons go', () => {
    for (let n = 0; n < 60; n++) {
      for (const tense of ['present', 'preterite', 'future', 'imperative'] as const) {
        const s = buildSession({ state: defaultState(), tense, focus: ['llover', 'nevar'] });
        for (const ex of s) if ('verb' in ex && (ex.verb === 'llover' || ex.verb === 'nevar')) {
          if ('person' in ex) expect(ex.person).toBe(2);
          if ('pronoun' in ex) expect(ex.pronoun).toBe('');
          expect(ex.kind).not.toBe('match');
        }
      }
    }
    expect(gridVerbs(defaultState(), 'present', 4, ['llover', 'hablar'], null, null, 'spain')).not.toContain('llover');
    expect(personFor(VERB_BY_INF.llover, 'present', 'spain')).toBe(2);
    expect(personFor(VERB_BY_INF.llover, 'imperative', 'spain')).toBeNull();
    expect(notSaidRecord(verbKey('llover', 'present', 0))).toBe(true);
    expect(notSaidRecord(verbKey('llover', 'present', 2))).toBe(false);
    expect(notSaidRecord(verbKey('nevar', 'imperative', 1))).toBe(true);
  });
});

describe('the server keeps the same rules', () => {
  it('stretch homework and the lesson brief mirror src/data/verbUsage.ts', async () => {
    const { VERB_USAGE } = await import('../src/data/verbUsage');
    const { NOT_SAID, ONLY_PERSONS, NO_PROGRESSIVE_GERUNDS } = await import('../supabase/functions/_shared/adapt');
    const { notSaidKey, NOT_SAID_FORM } = await import('../supabase/functions/_shared/brief');
    const client = Object.fromEntries(Object.entries(VERB_USAGE).filter(([, u]) => u.noTenses?.length).map(([inf, u]) => [inf, [...u.noTenses!].sort()]));
    const server = Object.fromEntries(Object.entries(NOT_SAID).map(([inf, t]) => [inf, [...(t ?? [])].sort()]));
    expect(server).toEqual(client);
    expect(ONLY_PERSONS).toEqual(Object.fromEntries(Object.entries(VERB_USAGE).filter(([, u]) => u.persons).map(([inf, u]) => [inf, [...u.persons!]])));
    expect([...NO_PROGRESSIVE_GERUNDS].sort()).toEqual(Object.values(VERB_USAGE).map((u) => u.gerund).filter(Boolean).sort());
    // Every card key the app drops, the brief drops too, and no other.
    for (const v of VERBS) for (const t of TENSES) for (let p = 0; p < 6; p++) {
      const key = verbKey(v.inf, t.id, p);
      expect(notSaidKey(key), key).toBe(notSaidRecord(key));
    }
    for (const u of Object.values(VERB_USAGE)) if (u.gerund) expect(NOT_SAID_FORM.test(`estoy ${u.gerund}`)).toBe(true);
    for (const [inf, u] of Object.entries(VERB_USAGE)) if (u.gerund) expect(u.gerund).toBe(VERB_BY_INF[inf].gerund);
  });
});
