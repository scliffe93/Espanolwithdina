import { describe, expect, it } from 'vitest';
import { DemoBackend, keptMinLevel, type DemoStorage } from '../src/lib/platform/backend';
import { buildWorkspace, DEMO_PEOPLE } from '../src/lib/platform/demoSeed';
import { allowedVerbs, firstTenseFrom, floorOf, levelIdx, levelRangeText, overallLevel, withinLevel, workingLevel } from '../src/lib/platform/level';
import { DEMO_STUDENT_IDS, DEMO_TEACHER_ID, type PlatformData, type StudentSettings } from '../src/lib/platform/types';
import { levelRangeProblem } from '../supabase/functions/_shared/adapt';
import { buildSession, pickVerbs } from '../src/lib/exercises';
import { defaultState } from '../src/lib/state';
import { BLOCK_BY_ID, STARTER_BLOCKS, VERB_BLOCKS, WORD_BLOCKS, firstVerbBlock, nextBlock, starterBlocks } from '../src/data/blocks';
import { VERB_BY_INF } from '../src/data/verbs';
import { GRAMMAR_DRILLS } from '../src/data/grammar';
import { generatePlan } from '../src/lib/platform/plan';
import { releaseVerbsTo } from '../src/lib/platform/lessonExtras';
import { gridVerbs } from '../src/screens/VerbGrid';
import { CEFR_LEVELS, type Cefr } from '../src/types';

// Level access as a range: the teacher sets "from" (minLevel) as well as "up to" (maxLevel).

function memoryStorage(data: PlatformData): DemoStorage & { saved: PlatformData } {
  const s = { saved: data, loadData: async () => s.saved, saveData: async (d: PlatformData) => { s.saved = d; }, loadStudentState: async () => null };
  return s;
}
const dina = DEMO_PEOPLE.find((p) => p.id === DEMO_TEACHER_ID)!;
const sam = DEMO_PEOPLE.find((p) => p.id === DEMO_STUDENT_IDS.sam)!;
const between = (l: Cefr, min: Cefr, max: Cefr) => levelIdx(l) >= levelIdx(min) && levelIdx(l) <= levelIdx(max);

describe('level range helpers', () => {
  it('withinLevel takes an optional lowest level, and behaves as before without one', () => {
    for (const l of CEFR_LEVELS) for (const max of [null, ...CEFR_LEVELS]) {
      expect(withinLevel(l, max, null)).toBe(withinLevel(l, max));
      expect(withinLevel(l, max, undefined)).toBe(!max || levelIdx(l) <= levelIdx(max));
    }
    expect(withinLevel('A2', 'C1', 'B1')).toBe(false);
    expect(withinLevel('B1', 'C1', 'B1')).toBe(true);
    expect(withinLevel('C1', 'C1', 'B1')).toBe(true);
    expect(withinLevel('C2', 'C1', 'B1')).toBe(false);
    expect(withinLevel('C2', null, 'B2')).toBe(true);
  });
  it('says a range in plain words; A1 is a real lowest level', () => {
    expect(levelRangeText('B1', 'C1')).toBe('B1 to C1');
    expect(levelRangeText('B2', 'B2')).toBe('B2');
    expect(levelRangeText('B2', null)).toBe('B2 and above');
    expect(levelRangeText(null, 'A2')).toBe('up to A2');
    expect(levelRangeText('A1', 'A2')).toBe('A1 to A2');
    expect(levelRangeText(null, null)).toBe('every level');
    expect(floorOf({ minLevel: 'A1' })).toBe('A1');
    expect(floorOf({})).toBeNull();
    expect(floorOf({ minLevel: 'B1' })).toBe('B1');
    expect(floorOf(null)).toBeNull();
  });
  it('checks a range the same way on the server and in the app', () => {
    expect(levelRangeProblem(null, null)).toBeNull();
    expect(levelRangeProblem(undefined, 'A2')).toBeNull();
    expect(levelRangeProblem('B1', 'C1')).toBeNull();
    expect(levelRangeProblem('B2', 'B2')).toBeNull();
    expect(levelRangeProblem('B2', null)).toBeNull();
    expect(levelRangeProblem('C1', 'B1')).toMatch(/cannot be above/);
    expect(levelRangeProblem('D1', null)).toMatch(/A1 to C2/);
    expect(levelRangeProblem(null, 'Z9')).toMatch(/A1 to C2/);
  });
});

describe('the level a student works at', () => {
  const own = { vocabulary: 'A2', grammar: 'A2', reading: 'B1', listening: 'A2', speaking: 'A1', verbs: 'A2' } as Record<string, Cefr>;
  it('is unchanged without a lowest level: ceiling, else the confirmed level, else their own', () => {
    const cases: (Partial<StudentSettings> | null)[] = [null, { maxLevel: null }, { maxLevel: 'B1' }, { maxLevel: null, verified: { level: 'B2', at: '' } }, { maxLevel: 'A2', verified: { level: 'B2', at: '' } }];
    for (const s of cases) {
      const old = s?.maxLevel ?? s?.verified?.level ?? overallLevel(own);
      expect(workingLevel(s as StudentSettings, own).level).toBe(old);
      expect(workingLevel(s as StudentSettings, own).from).toBe(s?.maxLevel ? 'teacher' : s?.verified?.level ? 'confirmed' : 'own');
    }
  });
  it('keeps the confirmed (else own) level inside the range: a new student starts at the lowest level', () => {
    expect(workingLevel({ maxLevel: 'C1', minLevel: 'B1' }, own)).toEqual({ level: 'B1', from: 'teacher' });
    expect(workingLevel({ maxLevel: null, minLevel: 'B2' }, own)).toEqual({ level: 'B2', from: 'teacher' });
    expect(workingLevel({ maxLevel: 'C1', minLevel: 'B1' }, null)).toEqual({ level: 'B1', from: 'teacher' });
    // "From A1 up to B1" for a beginner: they start at A1, not at the ceiling (A1 is a real lowest level).
    expect(workingLevel({ maxLevel: 'B1', minLevel: 'A1' }, { verbs: 'A1' })).toEqual({ level: 'A1', from: 'own' });
    expect(workingLevel({ maxLevel: 'B1', minLevel: 'A1' }, own)).toEqual({ level: 'A2', from: 'own' });
    // A lowest level below a student's own level does not lower them.
    expect(workingLevel({ maxLevel: null, minLevel: 'A2' }, { verbs: 'B2', reading: 'B2', grammar: 'B2' })).toEqual({ level: 'B2', from: 'own' });
    expect(workingLevel({ maxLevel: 'C1', minLevel: 'B1', verified: { level: 'B2' } }, own)).toEqual({ level: 'B2', from: 'confirmed' });
    expect(workingLevel({ maxLevel: 'C1', minLevel: 'B1', verified: { level: 'A2' } }, own)).toEqual({ level: 'B1', from: 'teacher' });
    expect(workingLevel({ maxLevel: 'B2', minLevel: 'B1', verified: { level: 'C2' } }, own)).toEqual({ level: 'B2', from: 'teacher' });
    // Their own level counts within the range, and the ceiling still holds.
    expect(workingLevel({ maxLevel: null, minLevel: 'B1' }, { verbs: 'C2', reading: 'C2' }).level).toBe('C2');
    expect(workingLevel({ maxLevel: 'C1', minLevel: 'B1' }, { verbs: 'C2', reading: 'C2' })).toEqual({ level: 'C1', from: 'teacher' });
  });
  it('opens the verb gym on the first tense of the lowest level', () => {
    expect(firstTenseFrom('A2')).toBe('perfect');
    expect(firstTenseFrom('B1')).toBe('conditional');
    expect(firstTenseFrom('B2')).toBe('imperfect-subjunctive');
    expect(firstTenseFrom('C1')).toBe('imperfect-subjunctive');
    expect(firstTenseFrom('A1')).toBe('present');
  });
});

describe('practice within a range', () => {
  it('the app picks verbs only between the lowest level and the ceiling', () => {
    const state = defaultState();
    const picked = pickVerbs(state, 'present', 40, Date.now(), 'C1', null, 'B1');
    expect(picked.length).toBe(40);
    expect(picked.every((inf) => between(VERB_BY_INF[inf].level, 'B1', 'C1'))).toBe(true);
    const session = buildSession({ state, tense: 'present', maxLevel: 'C1', minLevel: 'B1', rng: () => 0.42 });
    const verbs = session.filter((ex) => 'verb' in ex && ex.kind !== 'extend').map((ex) => (ex as { verb: string }).verb);
    expect(verbs.length).toBeGreaterThan(5);
    for (const v of verbs) expect(between(VERB_BY_INF[v].level, 'B1', 'C1')).toBe(true);
    // The grid drill too.
    const grid = gridVerbs(state, 'preterite', 4, undefined, 'B2', null, 'spain', 'B2');
    expect(grid).toHaveLength(4);
    for (const v of grid) expect(VERB_BY_INF[v].level).toBe('B2');
  });
  it('verbs the student chooses stay open below the lowest level', () => {
    const session = buildSession({ state: defaultState(), tense: 'present', focus: ['ser'], maxLevel: 'C1', minLevel: 'B1', rng: () => 0.42 });
    expect(VERB_BY_INF.ser.level).toBe('A1');
    expect(session.some((ex) => 'verb' in ex && ex.verb === 'ser')).toBe(true);
  });
  it('a grammar drill puts the items at the lowest level first and still fills the set', () => {
    const items = (mode: 'por-para' | 'subjunctive', minLevel: Cefr | null) => buildSession({ state: defaultState(), tense: 'present', mode, minLevel, rng: () => 0.3 }).map((ex) => (ex as { item: { level: Cefr } }).item.level);
    const pp = items('por-para', 'B1');
    expect(pp).toHaveLength(12); // a full set, though only one por/para item is B1
    expect(pp[0]).toBe('B1');
    const sj = items('subjunctive', 'B2');
    expect(sj.slice(0, GRAMMAR_DRILLS.subjunctive.filter((x) => x.level === 'B2').length).every((l) => l === 'B2')).toBe(true);
    // No lowest level (or A1): exactly as before.
    expect(items('por-para', null)).toEqual(items('por-para', 'A1'));
  });
});

describe('gradual release from the lowest level', () => {
  it('starter and next blocks begin at the lowest level', () => {
    expect(starterBlocks()).toEqual(STARTER_BLOCKS);
    expect(STARTER_BLOCKS).toEqual([VERB_BLOCKS[0].id, WORD_BLOCKS[0].id]);
    const b1 = starterBlocks('B1').map((id) => BLOCK_BY_ID[id]);
    expect(b1.map((b) => [b.kind, b.level])).toEqual([['verbs', 'B1'], ['words', 'B1']]);
    expect(nextBlock([], 'verbs', 'B2')!.level).toBe('B2');
    expect(nextBlock([], 'words', 'C1')!.level).toBe('C1');
    expect(nextBlock([], 'verbs', null)!.id).toBe(VERB_BLOCKS[0].id);
    expect(firstVerbBlock('B1').level).toBe('B1');
    // Nothing released yet: the student practises the first block at their lowest level.
    const open = allowedVerbs({ stepped: true, unlocked: [], minLevel: 'B1' })!;
    expect([...open].every((v) => VERB_BY_INF[v].level === 'B1')).toBe(true);
    expect(allowedVerbs({ stepped: true, unlocked: [] })).toEqual(new Set(VERB_BLOCKS[0].items));
  });
  it('a single verb released to a student with nothing released keeps the first block at their lowest level', async () => {
    let st: any = { id: 'student-z', studentId: 'z', maxLevel: null, minLevel: 'B1', stepped: true, updatedAt: '' };
    const backend = { studentSettings: async () => st, saveStudentSettings: async (i: any) => (st = { ...st, ...i }) };
    expect(await releaseVerbsTo(backend, ['z'], [{ es: VERB_BLOCKS[0].items[0], en: '' }])).toBe(1);
    expect(st.unlocked).toEqual([firstVerbBlock('B1').id]);
  });
});

describe('the week plan', () => {
  it('adds a word pack at or above the lowest level', () => {
    const s = defaultState();
    s.profile = { ...(s.profile ?? ({} as never)), city: 'madrid', region: 'spain', interests: [], dailyMinutes: 15, levels: { vocabulary: 'A1', grammar: 'A1', reading: 'A1', listening: 'A1', speaking: 'A1', verbs: 'A1' } } as never;
    const debrief = { lessonDate: '2026-11-09', covered: { tenses: ['present' as const], verbs: ['ir'], themes: [] }, wentWell: 'ok', toFix: ['vocabulary' as const], goals: [], minutesPerDay: 15, planWeek: '2026-11-09' };
    expect(generatePlan(debrief, s).find((p) => p.activity.pack)?.activity.pack?.startsWith('a1-')).toBe(true);
    expect(generatePlan(debrief, s, { minLevel: 'B2' }).find((p) => p.activity.pack)?.activity.pack?.startsWith('b2-')).toBe(true);
  });
});

describe('saving a range in the demo backend', () => {
  it('stores "from" with "up to", keeps it when a save leaves it out, and clears it with null', async () => {
    const storage = memoryStorage(buildWorkspace(Date.UTC(2026, 10, 18, 9)));
    const teacher = new DemoBackend(dina, storage.saved, storage);
    const saved = await teacher.saveStudentSettings({ studentId: sam.id, maxLevel: 'C1', minLevel: 'B1' });
    expect(saved).toMatchObject({ maxLevel: 'C1', minLevel: 'B1' });
    // Other saves (topics, sentence length, release, moving up) do not mention it: it stays.
    const kept = await teacher.saveStudentSettings({ studentId: sam.id, maxLevel: 'C1', sentence: 3 });
    expect(kept).toMatchObject({ maxLevel: 'C1', minLevel: 'B1', sentence: 3 });
    // The student reads it.
    expect((await new DemoBackend(sam, storage.saved, storage).studentSettings(sam.id))?.minLevel).toBe('B1');
    // A1 is a real lowest level, and is stored.
    expect((await teacher.saveStudentSettings({ studentId: sam.id, maxLevel: 'C1', minLevel: 'A1' })).minLevel).toBe('A1');
    await teacher.saveStudentSettings({ studentId: sam.id, maxLevel: null, minLevel: 'B2' });
    const cleared = await teacher.saveStudentSettings({ studentId: sam.id, maxLevel: null, minLevel: null });
    expect(cleared.minLevel).toBeUndefined();
    expect(storage.saved.students).toHaveLength(1);
  });
  it('refuses "from" above "up to", and levels that do not exist', async () => {
    const storage = memoryStorage(buildWorkspace(Date.UTC(2026, 10, 18, 9)));
    const teacher = new DemoBackend(dina, storage.saved, storage);
    await expect(teacher.saveStudentSettings({ studentId: sam.id, maxLevel: 'B1', minLevel: 'C1' })).rejects.toThrow(/cannot be above/);
    await expect(teacher.saveStudentSettings({ studentId: sam.id, maxLevel: 'X1' as Cefr })).rejects.toThrow(/A1 to C2/);
    // A kept "from" is checked against a new ceiling too.
    await teacher.saveStudentSettings({ studentId: sam.id, maxLevel: null, minLevel: 'B2' });
    await expect(teacher.saveStudentSettings({ studentId: sam.id, maxLevel: 'A2' })).rejects.toThrow(/cannot be above/);
    expect((await teacher.studentSettings(sam.id))?.minLevel).toBe('B2');
  });
  it('keptMinLevel reads the saved row only when the save leaves the lowest level out', async () => {
    let reads = 0;
    const current = async () => { reads++; return { minLevel: 'B1' } as StudentSettings; };
    expect(await keptMinLevel({ studentId: 's', maxLevel: null, minLevel: 'B2' }, current)).toEqual({ minLevel: 'B2' });
    expect(reads).toBe(0);
    expect(await keptMinLevel({ studentId: 's', maxLevel: null }, current)).toEqual({ minLevel: 'B1' });
    expect(reads).toBe(1);
  });
});
