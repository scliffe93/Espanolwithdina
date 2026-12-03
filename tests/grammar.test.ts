import { describe, expect, it } from 'vitest';
import { GRAMMAR_DRILLS, GRAMMAR_MODES, type GrammarMode } from '../src/data/grammar';
import { PACK_ITEMS, VOCAB_PACKS } from '../src/data/vocabPacks';
import { VOCAB, VOCAB_BY_ID } from '../src/data/vocab';
import { ASSESSMENT } from '../src/data/assessment';
import { buildSession } from '../src/lib/exercises';
import { defaultState } from '../src/lib/state';
import { generatePlan } from '../src/lib/platform/plan';
import { describeActivity, homeworkRoute, HOMEWORK_TEMPLATES } from '../src/lib/platform/homework';
import { CEFR_LEVELS } from '../src/types';
import { REFLEXIVE, REFLEXIVE_FORMS } from '../src/data/grammar';
import { VERB_BY_INF } from '../src/data/verbs';

describe('grammar drills', () => {
  it('every item is well formed: answer among unique options, English, reason and level', () => {
    for (const [mode, items] of Object.entries(GRAMMAR_DRILLS)) {
      expect(items.length, mode).toBeGreaterThanOrEqual(16);
      for (const it of items) {
        expect(it.options, `${mode}: ${it.before} ___ ${it.after}`).toContain(it.answer);
        expect(new Set(it.options).size).toBe(it.options.length);
        expect(it.en.length).toBeGreaterThan(5);
        expect(it.why.length).toBeGreaterThan(5);
        expect(CEFR_LEVELS).toContain(it.level);
        expect(it.before.length + it.after.length).toBeGreaterThan(3);
      }
    }
    expect(GRAMMAR_MODES.map((m) => m.id)).toEqual(['ser-estar', 'reflexive', 'por-para', 'reflexive-or-not', 'pret-imp', 'subjunctive', 'conditional']);
  });
  it('builds sessions for each drill within the level ceiling', () => {
    const state = defaultState();
    for (const mode of ['reflexive', 'reflexive-or-not', 'por-para', 'pret-imp', 'subjunctive', 'conditional'] as GrammarMode[]) {
      const ex = buildSession({ state, tense: 'present', mode, length: 12, rng: () => 0.5 });
      expect(ex.length).toBeGreaterThan(0);
      expect(ex.every((e) => e.kind === 'grammar' && e.mode === mode)).toBe(true);
    }
    const a1 = buildSession({ state, tense: 'present', mode: 'conditional', maxLevel: 'A1', rng: () => 0.5 });
    expect(a1).toEqual([]); // nothing at A1 in the if-sentences drill
    const b2 = buildSession({ state, tense: 'present', mode: 'conditional', maxLevel: 'B2', length: 30, rng: () => 0.5 });
    expect(b2.every((e) => e.kind === 'grammar' && e.item.level !== 'C1')).toBe(true);
    expect(buildSession({ state, tense: 'present', mode: 'ser-estar', rng: () => 0.5 }).some((e) => e.kind === 'serEstar')).toBe(true);
  });
  it('is reachable from homework templates, routes and the plan generator', () => {
    const tpl = HOMEWORK_TEMPLATES.filter((t) => t.kind === 'grammar');
    expect(tpl.length).toBe(7);
    const a = tpl.find((t) => t.build({}).mode === 'por-para')!.build({});
    expect(a.mode).toBe('por-para');
    expect(homeworkRoute({ id: 'x', teacherId: 't', studentId: 's', activity: a, instructions: '', assignedAt: '', dueAt: '', status: 'assigned' })).toBe('verbs?mode=por-para&hw=x');
    expect(describeActivity(a)).toBe('Por vs para drill');
    const plan = generatePlan({ lessonDate: '2026-11-09', covered: { tenses: ['preterite'], verbs: ['ir'], themes: [] }, wentWell: 'ok', toFix: ['prepositions', 'tense-choice'], goals: [], minutesPerDay: 15, planWeek: '2026-11-09' }, null);
    expect(plan.some((p) => p.activity.kind === 'grammar' && p.activity.mode === 'por-para')).toBe(true);
    expect(plan.some((p) => p.activity.kind === 'grammar' && p.activity.mode === 'pret-imp')).toBe(true);
  });
});

describe('word packs', () => {
  it('fifteen packs of ten words from A1 to C2, all registered in the bank', () => {
    expect(VOCAB_PACKS.length).toBe(15);
    for (const level of CEFR_LEVELS) expect(VOCAB_PACKS.some((p) => p.level === level), level).toBe(true);
    for (const p of VOCAB_PACKS) {
      expect(p.ids.length).toBe(10);
      for (const id of p.ids) {
        expect(VOCAB_BY_ID[id], `${p.id}: ${id}`).toBeDefined();
        expect(VOCAB_BY_ID[id].level).toBe(p.level);
        expect(VOCAB_BY_ID[id].es.length).toBeGreaterThan(1);
        expect(VOCAB_BY_ID[id].en.length).toBeGreaterThan(1);
      }
    }
    expect(new Set(PACK_ITEMS.map((i) => i.id)).size).toBe(PACK_ITEMS.length);
    expect(VOCAB.length).toBeGreaterThan(230);
  });
  it('can be assigned as homework and joins the plan when vocabulary needs work', () => {
    const tpl = HOMEWORK_TEMPLATES.find((t) => t.label.includes('word pack'))!;
    const a = tpl.build({ pack: 'b1-tramites' });
    expect(a.pack).toBe('b1-tramites');
    expect(describeActivity(a)).toBe('Word pack: Paperwork and renting (B1)');
    expect(homeworkRoute({ id: 'h', teacherId: 't', studentId: 's', activity: a, instructions: '', assignedAt: '', dueAt: '', status: 'assigned' })).toBe('review?pack=b1-tramites&hw=h');
    const s = defaultState();
    s.profile = { ...(s.profile ?? ({} as never)), city: 'madrid', region: 'spain', interests: [], dailyMinutes: 15, levels: { vocabulary: 'B1', grammar: 'A2', reading: 'A2', listening: 'A2', speaking: 'A1', verbs: 'A2' } } as never;
    const plan = generatePlan({ lessonDate: '2026-11-09', covered: { tenses: ['present'], verbs: ['ir'], themes: [] }, wentWell: 'ok', toFix: ['vocabulary'], goals: [], minutesPerDay: 15, planWeek: '2026-11-09' }, s);
    const packItem = plan.find((p) => p.activity.pack);
    expect(packItem?.activity.pack?.startsWith('b1-')).toBe(true);
  });
});

describe('placement up to C2', () => {
  it('has C1 and C2 questions in every assessed skill', () => {
    for (const skill of ['vocabulary', 'grammar', 'verbs', 'reading', 'listening']) {
      expect(ASSESSMENT.some((q) => q.skill === skill && (q.level === 'C1' || q.level === 'C2')), skill).toBe(true);
    }
    for (const q of ASSESSMENT) expect(q.options[q.answer], q.id).toBeDefined();
  });
});

describe('reflexive verbs, the first drill', () => {
  it('only reflexive forms: every option has the pronoun, and the answer matches the person in the hint', () => {
    expect(REFLEXIVE_FORMS.length).toBeGreaterThanOrEqual(25);
    const pron: Record<string, string> = { yo: 'me', 'tú': 'te', 'él or ella': 'se', nosotros: 'nos', ellos: 'se' };
    for (const it of REFLEXIVE_FORMS) {
      for (const o of it.options) expect(/^(me|te|se|nos|os) \S+$/i.test(o), o).toBe(true);
      expect(new Set(it.options).size).toBe(3);
      const who = it.hint!.split(', ')[1];
      expect(it.answer.toLowerCase().startsWith(pron[who] + ' '), `${it.answer} for ${who}`).toBe(true);
      expect(VERB_BY_INF[it.verbs![0]]).toBeDefined();
    }
  });
});

describe('reflexive or not, the second drill', () => {
  it('is built on verbs from the app’s verb bank, one each, with the pronoun in the answer or the choice', () => {
    expect(REFLEXIVE.length).toBeGreaterThanOrEqual(30);
    for (const it of REFLEXIVE) {
      expect(it.verbs?.length, it.before).toBe(1);
      expect(VERB_BY_INF[it.verbs![0]], it.verbs![0]).toBeDefined();
      // every item turns on a reflexive pronoun: in the answer, in a wrong option, or already in the sentence
      expect(/\b(me|te|se|nos|os)\b/i.test([it.before, it.answer, ...it.options].join(' ')) || /se$/.test(it.answer), it.before).toBe(true);
    }
    // both kinds: right form, and reflexive or not
    expect(REFLEXIVE.some((it) => it.options.length === 2)).toBe(true);
    expect(REFLEXIVE.some((it) => it.options.length === 3)).toBe(true);
    for (const lv of ['A1', 'A2', 'B1']) expect(REFLEXIVE.some((it) => it.level === lv), lv).toBe(true);
  });
  it('a student on gradual release practises the reflexive verbs open to them', () => {
    const state = defaultState();
    const allowed = new Set(['lavar', 'llamar', 'poner', 'quedar', 'ir', 'ser', 'estar', 'tener']);
    const ex = buildSession({ state, tense: 'present', mode: 'reflexive-or-not', allowed, length: 12, rng: () => 0.5 });
    expect(ex.length).toBeGreaterThanOrEqual(6);
    for (const e of ex) if (e.kind === 'grammar') expect(e.item.verbs!.every((v) => allowed.has(v)), e.item.before).toBe(true);
    // with almost nothing open, a few others join so the drill still runs
    const few = buildSession({ state, tense: 'present', mode: 'reflexive-or-not', allowed: new Set(['lavar']), rng: () => 0.5 });
    expect(few.length).toBe(6);
    expect(few.filter((e) => e.kind === 'grammar' && e.item.verbs![0] === 'lavar').length).toBe(2);
    // without release, everything within the level ceiling
    const a1 = buildSession({ state, tense: 'present', mode: 'reflexive-or-not', maxLevel: 'A1', length: 40, rng: () => 0.5 });
    expect(a1.every((e) => e.kind === 'grammar' && e.item.level === 'A1')).toBe(true);
  });
});

describe('drill options', () => {
  it('come in a new order, so the right answer is not always first', () => {
    const state = defaultState();
    let seed = 3; const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const ex = buildSession({ state, tense: 'present', mode: 'reflexive', length: 30, rng });
    const firsts = ex.filter((e) => e.kind === 'grammar' && e.item.options[0] === e.item.answer).length;
    expect(ex.length).toBeGreaterThan(20);
    expect(firsts).toBeLessThan(ex.length * 0.8);
    for (const e of ex) if (e.kind === 'grammar') expect(e.item.options).toContain(e.item.answer);
  });
});
