// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { blankProfile } from '../src/data/profileOptions';
import { defaultState, emptyDay } from '../src/lib/state';
import { sampleTutor } from '../src/lib/platform/backend';
import type { StudentAi } from '../src/lib/studentAi';
import type { AppState, ErrorCategory, LearnerProfile, MistakeRecord } from '../src/types';
import type { DraftItem } from '../supabase/functions/_shared/worksheet';

// AI practice: what is gathered from the student's own mistakes to be sent for one set (each set is a paid call, so
// nothing is sent when there is nothing to build from), which of the exercises that come back can be run, and how
// an answer is judged. Then the page itself, drawn with a stand-in for the helper: nothing may be asked by opening
// the page, twice at once, with nothing to send, or again by itself after a failure, and nothing is recorded.

// Who is signed in, what the app holds for them and what the helper says, as the hooks the page reads would give them.
const world = vi.hoisted(() => ({ ai: null as unknown, me: null as { id: string; role: string } | null, state: null as unknown, written: vi.fn() }));
vi.mock('../src/lib/platform/context', () => ({ usePlatform: () => ({ me: world.me, backend: { kind: 'cloud' } }), usePlatformQuery: () => ({ data: null, loading: false, error: null, reload: () => undefined }) }));
vi.mock('../src/lib/store', () => ({ useStore: () => ({ state: world.state, update: world.written, replace: world.written }) }));
vi.mock('../src/lib/studentAi', async (original) => ({ ...(await original<typeof import('../src/lib/studentAi')>()), useStudentAi: () => world.ai }));
import { AiPracticePage, MAX_MISTAKES, judge, playable, practiceInput, type PracticeItem } from '../src/screens/student/AiPractice';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 1, 10);
const slip = (at: number, expected: string, given: string, category: ErrorCategory = 'person-agreement'): MistakeRecord => ({ at, key: `verb:${expected}`, expected, given, category, context: 'Verb gym' });
/** A learner's state with these mistakes, each filed under its own day as the app files them. */
function stateWith(mistakes: MistakeRecord[], profile: AppState['profile'] = null): AppState {
  const s = { ...defaultState(), profile };
  for (const m of mistakes) {
    const key = new Date(m.at).toISOString().slice(0, 10);
    const day = s.days[key] ?? emptyDay(key);
    s.days = { ...s.days, [key]: { ...day, mistakes: [...day.mistakes, m] } };
  }
  return s;
}

describe('what is sent for a set of AI practice', () => {
  it('sends nothing when there are no mistakes to build from', () => {
    expect(practiceInput(defaultState())).toBeNull();
    expect(practiceInput(stateWith([], blankProfile()))).toBeNull();
    // A day with activity but no mistakes, and a record with no right answer on it, are nothing to build from either.
    expect(practiceInput({ ...defaultState(), days: { '2026-12-01': emptyDay('2026-12-01') } })).toBeNull();
    expect(practiceInput(stateWith([slip(T0, '  ', 'es')]))).toBeNull();
  });

  it('puts the newest mistake first, whichever day it is filed under', () => {
    // The older day is added last, so the order cannot come from the order of the days.
    const s = stateWith([slip(T0 + 2 * DAY, 'fui', 'fue'), slip(T0 + 2 * DAY + 60_000, 'tengo', 'tiene'), slip(T0, 'soy', 'es'), slip(T0 + DAY, 'vamos', 'van')]);
    expect(practiceInput(s)!.mistakes.map((m) => m.expected)).toEqual(['tengo', 'fui', 'vamos', 'soy']);
  });

  it('keeps the later of two mistakes made in the same instant', () => {
    const s = stateWith([slip(T0, 'soy', 'es'), slip(T0, 'eres', 'es')]);
    expect(practiceInput(s)!.mistakes.map((m) => m.expected)).toEqual(['eres', 'soy']);
  });

  it('sends each slip once, at the place of its most recent time', () => {
    const s = stateWith([slip(T0, 'soy', 'es'), slip(T0 + DAY, 'fui', 'fue'), slip(T0 + 2 * DAY, 'Soy', ' ES '), slip(T0 + 3 * DAY, 'soy', 'está')]);
    const sent = practiceInput(s)!.mistakes;
    // "Soy ← ES" is the same slip as "soy ← es"; "soy ← está" is another one.
    expect(sent.map((m) => `${m.expected}←${m.given}`)).toEqual(['soy←está', 'Soy←ES', 'fui←fue']);
  });

  it('sends twelve at most, and they are the twelve newest', () => {
    const many = Array.from({ length: 30 }, (_, i) => slip(T0 + i * 3_600_000, `forma${i}`, `mal${i}`));
    const sent = practiceInput(stateWith(many))!.mistakes;
    expect(MAX_MISTAKES).toBe(12);
    expect(sent).toHaveLength(12);
    expect(sent[0].expected).toBe('forma29');
    expect(sent[11].expected).toBe('forma18');
    // Repeats do not use up the twelve places.
    const repeats = [...many, ...Array.from({ length: 20 }, (_, i) => slip(T0 + (40 + i) * 3_600_000, 'soy', 'es'))];
    const again = practiceInput(stateWith(repeats))!.mistakes;
    expect(again).toHaveLength(12);
    expect(again.filter((m) => m.expected === 'soy')).toHaveLength(1);
    expect(again[11].expected).toBe('forma19');
  });

  it('sends the right answer, what was written and the kind of slip, and nothing else from the record', () => {
    const sent = practiceInput(stateWith([slip(T0, 'soy', 'es', 'person-agreement'), slip(T0 + 1, 'está', '', 'other')]))!;
    expect(sent.kind).toBe('practice');
    // "other" is the app having no guess, so no kind is sent; a blank answer is still a slip.
    expect(sent.mistakes).toEqual([{ expected: 'está', given: '' }, { expected: 'soy', given: 'es', category: 'person-agreement' }]);
    // Long text is cut to what the server keeps.
    const long = practiceInput(stateWith([slip(T0, 'a'.repeat(400), 'b'.repeat(400))]))!.mistakes[0];
    expect(long.expected).toHaveLength(120);
    expect(long.given).toHaveLength(120);
  });

  it('adds what the learner is into and their level when the profile holds them, and leaves them out when it does not', () => {
    const mistakes = [slip(T0, 'soy', 'es')];
    const bare = practiceInput(stateWith(mistakes))!;
    expect('interests' in bare).toBe(false);
    expect('level' in bare).toBe(false);

    // A profile with nothing ticked has a level but no interests.
    const blank = practiceInput(stateWith(mistakes, blankProfile()))!;
    expect('interests' in blank).toBe(false);
    expect(blank.level).toBe('A1');

    const p: LearnerProfile = { ...blankProfile(), interests: ['football', 'classic-cars', 'golf'], likes: 'Golf, old Jaguars;\n cooking for   friends', levels: { vocabulary: 'A2', grammar: 'B1', reading: 'B1', listening: 'A2', speaking: 'A2', verbs: 'B1' } };
    const full = practiceInput(stateWith(mistakes, p))!;
    // One line of words: the ticked interests by their names, then their own words, nothing twice.
    expect(full.interests).toBe('Football, Classic cars, Golf, old Jaguars, cooking for friends');
    expect(full.interests).not.toMatch(/\n/);
    // One level for the learner: the middle of their six.
    expect(full.level).toBe('B1');
    expect((practiceInput(stateWith(mistakes, { ...p, likes: 'x'.repeat(500) }))!.interests ?? '').length).toBeLessThanOrEqual(300);
  });
});

describe('the exercises that come back', () => {
  it('keeps a gap with its blank and a choice with its answer, and leaves out what cannot be judged', () => {
    const kept = playable([
      { kind: 'gap', prompt: ' Ayer yo ___ (ir) al mercado. ', options: [], answer: ' fui ' },
      { kind: 'choice', prompt: 'Ella ___ profesora.', options: ['es', ' está ', 'es', ''], answer: 'es' },
      { kind: 'question', prompt: 'Describe tu barrio.', options: [], answer: '' },
      { kind: 'gap', prompt: 'Yo ___ de Leeds.', options: [], answer: '' },
      { kind: 'gap', prompt: 'Sin hueco.', options: [], answer: 'soy' },
      { kind: 'choice', prompt: 'Nosotros ___ en casa.', options: ['estamos', 'somos'], answer: 'están' },
      { kind: 'choice', prompt: 'Tú ___ alto.', options: ['eres'], answer: 'eres' },
    ]);
    expect(kept).toEqual([
      { kind: 'gap', prompt: 'Ayer yo ___ (ir) al mercado.', answer: 'fui' },
      { kind: 'choice', prompt: 'Ella ___ profesora.', options: ['es', 'está'], answer: 'es' },
    ]);
    expect(playable([])).toEqual([]);
    expect(playable(undefined as never)).toEqual([]);
  });

  it('can run every sample exercise the demo makes from what is sent', () => {
    const input = practiceInput(stateWith([slip(T0, 'soy', 'es'), slip(T0 + 1, 'fui', 'fue'), slip(T0 + 2, 'tengo', ''), slip(T0 + 3, 'vamos', 'van')]))!;
    const result = sampleTutor(input);
    expect(result.kind).toBe('practice');
    const items = playable(result.kind === 'practice' ? result.items : []);
    expect(items).toHaveLength(4);
    expect(items.map((it) => it.kind)).toEqual(['gap', 'choice', 'gap', 'choice']);
    // Each can be got right with the form the student missed.
    expect(items.every((it, i) => judge(it, input.mistakes[i].expected).ok)).toBe(true);
  });
});

describe('judging an answer', () => {
  const gap: PracticeItem = { kind: 'gap', prompt: 'Ella ___ en Madrid.', answer: 'está | vive' };
  const choice: PracticeItem = { kind: 'choice', prompt: 'Ella ___ profesora.', options: ['es', 'está'], answer: 'es' };

  it('takes any of a gap’s answers, whatever the capitals and the spaces round it', () => {
    expect(judge(gap, ' Está ')).toEqual({ ok: true, accents: false, expected: 'está', given: 'Está' });
    expect(judge(gap, 'vive')).toMatchObject({ ok: true, accents: false, expected: 'vive' });
  });

  it('counts the right word with a missing accent as right, and shows the spelling', () => {
    expect(judge(gap, 'esta')).toEqual({ ok: true, accents: true, expected: 'está', given: 'esta' });
  });

  it('marks a wrong answer wrong and gives the right one', () => {
    expect(judge(gap, 'es')).toEqual({ ok: false, accents: false, expected: 'está', given: 'es' });
    // ñ is a letter of its own, not an accent.
    expect(judge({ kind: 'gap', prompt: 'Tengo veinte ___.', answer: 'años' }, 'anos').ok).toBe(false);
  });

  it('takes a choice only when it is the answer', () => {
    expect(judge(choice, 'es')).toEqual({ ok: true, accents: false, expected: 'es', given: 'es' });
    expect(judge(choice, 'está')).toEqual({ ok: false, accents: false, expected: 'es', given: 'está' });
  });
});

describe('the AI practice page', () => {
  let root: Root;
  let host: HTMLElement;
  /** Every call made to the stand-in helper, each left waiting until the test answers or fails it. */
  let calls: { input: unknown; answer: (items: DraftItem[]) => void; fail: (message: string) => void }[];
  const ask = vi.fn((input: unknown) => new Promise((resolve, reject) => { calls.push({ input, answer: (items) => resolve({ kind: 'practice', items }), fail: (message) => reject(new Error(message)) }); }));
  const helper = (over: Partial<StudentAi> = {}): StudentAi => ({ available: true, sample: false, used: 3, limit: 300, ask: ask as unknown as StudentAi['ask'], ...over });
  const SET: DraftItem[] = [
    { kind: 'gap', prompt: 'Ayer yo ___ (ir) al mercado.', options: [], answer: 'fui' },
    { kind: 'choice', prompt: 'Ella ___ profesora.', options: ['es', 'está'], answer: 'es' },
  ];
  const mistakes = [slip(T0, 'soy', 'es'), slip(T0 + DAY, 'fui', 'fue')];
  let students = 0;

  const one = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const every = (id: string) => [...document.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
  const button = (id: string) => one(id) as HTMLButtonElement;
  const pages = () => [...document.querySelectorAll('[data-testid="student-nav"] [role="radio"]')].map((b) => b.textContent);
  const draw = () => act(async () => { root.render(createElement(AiPracticePage)); });
  const press = (el: HTMLElement | null | undefined) => act(async () => { el!.click(); });
  const type = (text: string) => act(async () => {
    // The way a browser sets the value, so React hears about it.
    const box = one('ai-practice-typed') as HTMLInputElement;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, text);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
  /** Presses the button and lets the helper answer with these exercises. */
  const make = async (items: DraftItem[] = SET) => { await press(one('ai-practice-make')); await act(async () => { calls[calls.length - 1].answer(items); }); };

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    document.body.innerHTML = '<div id="host"></div>';
    host = document.getElementById('host')!;
    root = createRoot(host);
    calls = [];
    ask.mockClear();
    world.written.mockClear();
    // A set is kept for the student it was made for, so each test has a student of its own.
    world.me = { id: `student-${++students}`, role: 'student' };
    world.state = stateWith(mistakes);
    world.ai = helper();
  });
  afterEach(async () => { await act(async () => { root.unmount(); }); vi.useRealTimers(); });

  it('says it is not switched on, with a way back, and asks nothing', async () => {
    vi.useFakeTimers();
    world.ai = helper({ available: false, used: 0, limit: 0 });
    await draw();
    // Whether the helper is on can arrive a moment after the page, so the message waits a moment too.
    expect(one('ai-practice-off')).toBeNull();
    expect(one('ai-practice-page')).toBeNull();
    await act(async () => { vi.advanceTimersByTime(1600); });
    expect(one('ai-practice-off')!.textContent).toMatch(/not switched on for you/);
    expect(one('ai-practice-off')!.querySelector('button')!.textContent).toMatch(/Back to overview/);
    expect(one('ai-practice-page')).toBeNull();
    expect(one('ai-practice-make')).toBeNull();
    expect(one('ai-note')).toBeNull();
    // The navigation is as it was before there was an AI helper.
    expect(pages()).toEqual(['Overview', 'Lessons', 'Homework', 'Learning', 'Feedback', 'Invoices']);
    expect(ask).not.toHaveBeenCalled();
  });

  it('says so when this month’s help is used up', async () => {
    vi.useFakeTimers();
    world.ai = helper({ available: false, used: 300, limit: 300 });
    await draw();
    await act(async () => { vi.advanceTimersByTime(1600); });
    expect(one('ai-practice-off')!.textContent).toMatch(/used all of this month/);
    expect(one('ai-practice-make')).toBeNull();
    expect(ask).not.toHaveBeenCalled();
  });

  it('is listed in the navigation for a student the helper is on for, and asks nothing by being opened', async () => {
    await draw();
    expect(pages()).toEqual(['Overview', 'Lessons', 'Homework', 'Learning', 'AI practice', 'Feedback', 'Invoices']);
    expect(document.querySelector('[data-testid="student-nav"] [aria-checked="true"]')!.textContent).toBe('AI practice');
    expect(one('ai-practice-page')!.textContent).toMatch(/made by AI from the mistakes you made recently/);
    expect(one('ai-note')!.textContent).toMatch(/Written by AI, not checked by Dina/);
    expect(button('ai-practice-make').textContent).toMatch(/Make my practice/);
    expect(button('ai-practice-make').disabled).toBe(false);
    expect(one('ai-practice-item')).toBeNull();
    expect(ask).not.toHaveBeenCalled();
  });

  it('asks for one set on a press, sending the gathered mistakes, and only one at a time', async () => {
    await draw();
    await press(one('ai-practice-make'));
    expect(ask).toHaveBeenCalledTimes(1);
    expect(calls[0].input).toEqual(practiceInput(stateWith(mistakes)));
    expect(calls[0].input).toEqual({ kind: 'practice', mistakes: [{ expected: 'fui', given: 'fue', category: 'person-agreement' }, { expected: 'soy', given: 'es', category: 'person-agreement' }] });
    // While it is being made the button is off and says so.
    expect(button('ai-practice-make').disabled).toBe(true);
    expect(button('ai-practice-make').textContent).toMatch(/Making your practice/);
    expect(document.querySelector('[role="status"]')!.textContent).toMatch(/Making your practice/);
    await press(one('ai-practice-make'));
    await draw();
    await press(one('ai-practice-make'));
    expect(ask).toHaveBeenCalledTimes(1);
    await act(async () => { calls[0].answer(SET); });
    expect(every('ai-practice-item')).toHaveLength(1);
    expect(one('ai-practice-make')).toBeNull();
    expect(document.querySelector('[role="status"]')!.textContent).toBe('');
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('runs the set one exercise at a time, shows the result, and makes another set only on a press', async () => {
    await draw();
    await make();
    // A gap: a box to type in, and Check waits for something to be typed.
    expect(one('ai-practice-item')!.textContent).toMatch(/1\/2/);
    expect(one('ai-practice-item')!.textContent).toMatch(/Ayer yo/);
    expect(one('ai-practice-item')!.querySelector('[data-testid="ai-note"]')).not.toBeNull();
    expect(every('ai-practice-option')).toHaveLength(0);
    expect(one('ai-practice-next')).toBeNull();
    expect(button('ai-practice-check').disabled).toBe(true);
    await type('  ');
    expect(button('ai-practice-check').disabled).toBe(true);
    await type('fui');
    await press(one('ai-practice-check'));
    expect(one('ai-practice-feedback')!.textContent).toBe('Right.');
    expect(one('ai-practice-feedback')!.getAttribute('aria-live')).toBe('polite');
    expect((one('ai-practice-typed') as HTMLInputElement).disabled).toBe(true);
    expect(button('ai-practice-check').disabled).toBe(true);
    expect(document.activeElement).toBe(one('ai-practice-next'));
    await press(one('ai-practice-next'));
    // A choice: its options as buttons, no box.
    expect(every('ai-practice-item')).toHaveLength(1);
    expect(one('ai-practice-item')!.textContent).toMatch(/2\/2/);
    expect(one('ai-practice-typed')).toBeNull();
    expect(every('ai-practice-option').map((o) => o.textContent)).toEqual(['es', 'está']);
    expect(one('ai-practice-feedback')!.textContent).toBe('');
    await press(every('ai-practice-option')[1]);
    expect(one('ai-practice-feedback')!.textContent).toBe('Not quite. The answer is: es');
    expect(every('ai-practice-option').every((o) => (o as HTMLButtonElement).disabled)).toBe(true);
    // A second answer to the same exercise does not count.
    await press(every('ai-practice-option')[0]);
    expect(one('ai-practice-feedback')!.textContent).toBe('Not quite. The answer is: es');
    expect(one('ai-practice-next')!.textContent).toMatch(/See my result/);
    await press(one('ai-practice-next'));
    expect(one('ai-practice-item')).toBeNull();
    expect(one('ai-practice-score')!.textContent).toBe('1 of 2 right');
    expect(one('ai-practice-done')!.textContent).toMatch(/Ella ___ profesora\. está → es/);
    expect(one('ai-practice-done')!.querySelector('[data-testid="ai-note"]')).not.toBeNull();
    // All of that was one paid call, and none of it was recorded or handed in.
    expect(ask).toHaveBeenCalledTimes(1);
    expect(world.written).not.toHaveBeenCalled();
    // The same set again costs nothing.
    await press(one('ai-practice-redo'));
    expect(one('ai-practice-item')!.textContent).toMatch(/1\/2/);
    expect((one('ai-practice-typed') as HTMLInputElement).value).toBe('');
    expect(ask).toHaveBeenCalledTimes(1);
    await type('fue');
    await press(one('ai-practice-check'));
    await press(one('ai-practice-next'));
    await press(every('ai-practice-option')[0]);
    await press(one('ai-practice-next'));
    expect(one('ai-practice-score')!.textContent).toBe('1 of 2 right');
    // A new set is a new call, made by its own button and by nothing else.
    expect(button('ai-practice-again').textContent).toMatch(/Make another set/);
    await press(one('ai-practice-again'));
    expect(ask).toHaveBeenCalledTimes(2);
    expect(button('ai-practice-again').disabled).toBe(true);
    await press(one('ai-practice-again'));
    expect(ask).toHaveBeenCalledTimes(2);
    await act(async () => { calls[1].answer([SET[1]]); });
    expect(one('ai-practice-done')).toBeNull();
    expect(one('ai-practice-item')!.textContent).toMatch(/1\/1/);
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('counts the right word with a missing accent as right, and shows the spelling', async () => {
    await draw();
    await make([{ kind: 'gap', prompt: 'Ella ___ en casa.', options: [], answer: 'está' }]);
    await type('esta');
    await press(one('ai-practice-check'));
    expect(one('ai-practice-feedback')!.textContent).toBe('Right. Mind the accent: está');
    expect(one('ai-practice-accent')!.textContent).toBe('está');
    await press(one('ai-practice-next'));
    expect(one('ai-practice-score')!.textContent).toBe('1 of 1 right');
  });

  it('asks nothing when there are no mistakes yet, and points to the verb gym', async () => {
    world.state = stateWith([]);
    await draw();
    expect(button('ai-practice-make').disabled).toBe(true);
    expect(one('ai-practice-empty')!.textContent).toMatch(/Nothing to build from yet/);
    expect(one('ai-practice-empty')!.textContent).toMatch(/verb gym/);
    await press(one('ai-practice-make'));
    expect(ask).not.toHaveBeenCalled();
    await press(one('ai-practice-gym'));
    expect(window.location.hash).toBe('#/verbs');
    expect(ask).not.toHaveBeenCalled();
  });

  it('shows the helper’s own message after a failure, and does not try again by itself', async () => {
    vi.useFakeTimers();
    await draw();
    await press(one('ai-practice-make'));
    await act(async () => { calls[0].fail('You have reached this month’s limit for the AI helper.'); });
    expect(one('ai-practice-error')!.getAttribute('role')).toBe('alert');
    expect(one('ai-practice-error')!.textContent).toBe('You have reached this month’s limit for the AI helper.');
    expect(one('ai-practice-item')).toBeNull();
    await act(async () => { vi.advanceTimersByTime(120_000); });
    await draw();
    expect(ask).toHaveBeenCalledTimes(1);
    // The button is back, and pressing it is the only way to another try.
    expect(button('ai-practice-make').disabled).toBe(false);
    await press(one('ai-practice-make'));
    expect(ask).toHaveBeenCalledTimes(2);
    expect(one('ai-practice-error')).toBeNull();
  });

  it('says so when nothing that came back can be run, without asking again', async () => {
    await draw();
    await make([{ kind: 'question', prompt: 'Describe tu barrio.', options: [], answer: '' }]);
    expect(one('ai-practice-error')!.textContent).toMatch(/did not send any exercises/);
    expect(one('ai-practice-item')).toBeNull();
    expect(button('ai-practice-make').disabled).toBe(false);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('keeps a set that was being made while the student was on another page', async () => {
    await draw();
    await press(one('ai-practice-make'));
    await act(async () => { root.unmount(); });
    // Back on the page before it has arrived: still being made, and not to be asked for twice.
    root = createRoot(host);
    await draw();
    expect(button('ai-practice-make').disabled).toBe(true);
    await press(one('ai-practice-make'));
    await act(async () => { root.unmount(); });
    await act(async () => { calls[0].answer(SET); });
    root = createRoot(host);
    await draw();
    expect(one('ai-practice-item')!.textContent).toMatch(/Ayer yo/);
    expect(ask).toHaveBeenCalledTimes(1);
    // It is that student's own: someone else on the same device starts with nothing.
    world.me = { id: 'someone-else', role: 'student' };
    await draw();
    expect(one('ai-practice-item')).toBeNull();
    expect(button('ai-practice-make').disabled).toBe(false);
  });

  it('keeps the set on the screen when making it was the last use of the month, and offers no new one', async () => {
    await draw();
    await press(one('ai-practice-make'));
    world.ai = helper({ available: false, used: 300, limit: 300 });
    await act(async () => { calls[0].answer([SET[1]]); });
    expect(one('ai-practice-page')).not.toBeNull();
    await press(every('ai-practice-option')[0]);
    await press(one('ai-practice-next'));
    expect(one('ai-practice-score')!.textContent).toBe('1 of 1 right');
    expect(one('ai-practice-again')).toBeNull();
    expect(one('ai-practice-done')!.textContent).toMatch(/used all of this month/);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('says it is a sample in the demo', async () => {
    world.ai = helper({ sample: true });
    await draw();
    expect(one('ai-note')!.textContent).toMatch(/Sample only/);
    expect(one('ai-practice-page')!.textContent).not.toMatch(/of 300 used/);
    await make();
    expect(one('ai-practice-item')!.querySelector('[data-testid="ai-note"]')!.textContent).toMatch(/Sample only/);
  });
});
