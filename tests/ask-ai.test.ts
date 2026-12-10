// @vitest-environment jsdom
import { StrictMode, act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StudentAi } from '../src/lib/studentAi';

// "Ask AI" on a student's pages. First, what is sent along with a question: the page's text is tidied and cut
// before it leaves the device, and only the last few questions and answers go with it. Then the panel itself, drawn
// with a stand-in for the helper, because every real answer is paid for: nothing may be asked by opening it, twice
// at once, without a question, or again by itself after a failure.

// Who is signed in and what the helper says, as the two hooks the component reads would give them.
const world = vi.hoisted(() => ({ ai: null as unknown, me: null as { id: string } | null }));
vi.mock('../src/lib/platform/context', () => ({ usePlatform: () => ({ me: world.me }) }));
vi.mock('../src/lib/studentAi', async (original) => ({ ...(await original<typeof import('../src/lib/studentAi')>()), useStudentAi: () => world.ai }));
import { AskAi, CONTEXT_MAX, HISTORY_PAIRS, pageContext, recentPairs } from '../src/components/AskAi';

describe('what the page shows, as it is sent with a question', () => {
  it('turns each run of blank space into one space, and trims the ends', () => {
    expect(pageContext('  Fill   the \t gap:\u00a0\u00a0Yo ___ de Londres.  ')).toBe('Fill the gap: Yo ___ de Londres.');
  });

  it('keeps the lines of the page apart, with one line break for any run that had one', () => {
    expect(pageContext('Homework from Dina\n\n\n  Los pronombres \r\n\t 1 of 5')).toBe('Homework from Dina\nLos pronombres\n1 of 5');
  });

  it('is empty when there is no page text', () => {
    expect(pageContext(undefined)).toBe('');
    expect(pageContext(null)).toBe('');
    expect(pageContext(' \n\t ')).toBe('');
  });

  it('cuts long pages to 1500 characters, counted after the tidy-up', () => {
    expect(CONTEXT_MAX).toBe(1500);
    const long = pageContext('palabra    '.repeat(600));
    expect(long.length).toBeLessThanOrEqual(1500);
    expect(long.startsWith('palabra palabra palabra')).toBe(true);
    expect(pageContext('x'.repeat(1500))).toHaveLength(1500);
    expect(pageContext('x'.repeat(1501))).toHaveLength(1500);
    expect(pageContext('abcdefghij', 4)).toBe('abcd');
  });

  it('does not end on a blank or on half of an emoji', () => {
    expect(pageContext('uno dos tres', 4)).toBe('uno');
    expect(pageContext('uno\ndos', 4)).toBe('uno');
    expect(pageContext('ab😀cd', 3)).toBe('ab');
    expect(pageContext('ab😀cd', 4)).toBe('ab😀');
  });

  it('gives nothing for a limit of nothing', () => {
    expect(pageContext('hola', 0)).toBe('');
  });
});

describe('the conversation so far, as the AI is told it', () => {
  const turns = [1, 2, 3, 4, 5, 6].map((n) => ({ q: `q${n}`, a: `a${n}` }));

  it('is the last four questions and answers, oldest first', () => {
    expect(HISTORY_PAIRS).toBe(4);
    expect(recentPairs(turns)).toEqual([{ q: 'q3', a: 'a3' }, { q: 'q4', a: 'a4' }, { q: 'q5', a: 'a5' }, { q: 'q6', a: 'a6' }]);
  });

  it('is everything when there have been fewer, and nothing at the start', () => {
    expect(recentPairs(turns.slice(0, 2))).toEqual([{ q: 'q1', a: 'a1' }, { q: 'q2', a: 'a2' }]);
    expect(recentPairs([])).toEqual([]);
    expect(recentPairs(turns, 0)).toEqual([]);
  });

  it('carries only the question and the answer', () => {
    const withMore = { q: 'q', a: 'a', id: 7 };
    const extra: { q: string; a: string }[] = [withMore];
    expect(recentPairs(extra)).toEqual([{ q: 'q', a: 'a' }]);
    expect(Object.keys(recentPairs(extra)[0])).toEqual(['q', 'a']);
  });
});

describe('the Ask AI button and panel', () => {
  let root: Root;
  let host: HTMLElement;
  /** Every call made to the stand-in helper, each left waiting until the test answers or fails it. */
  let calls: { input: unknown; answer: (text: string) => void; fail: (message: string) => void }[];
  const ask = vi.fn((input: unknown) => new Promise((resolve, reject) => { calls.push({ input, answer: (text) => resolve({ kind: 'ask', answer: text }), fail: (message) => reject(new Error(message)) }); }));
  const helper = (over: Partial<StudentAi> = {}): StudentAi => ({ available: true, sample: false, used: 12, limit: 300, ask: ask as unknown as StudentAi['ask'], ...over });

  const one = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const every = (id: string) => [...document.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
  const box = () => one('ask-ai-input') as HTMLTextAreaElement;
  const sendButton = () => one('ask-ai-send') as HTMLButtonElement;
  const draw = (page = 'verbs') => act(async () => { root.render(createElement(AskAi, { page })); });
  const press = (id: string) => act(async () => { one(id)!.click(); });
  const type = (text: string) => act(async () => {
    // The way a browser sets the value, so React hears about it.
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box(), text);
    box().dispatchEvent(new Event('input', { bubbles: true }));
  });
  const key = (name: string, on: EventTarget = box(), shiftKey = false) => act(async () => { on.dispatchEvent(new KeyboardEvent('keydown', { key: name, shiftKey, bubbles: true, cancelable: true })); });
  const showOnPage = (text: string) => Object.defineProperty(document.getElementById('main')!, 'innerText', { value: text, configurable: true });

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    document.body.innerHTML = '<main id="main"></main><div id="host"></div>';
    host = document.getElementById('host')!;
    root = createRoot(host);
    calls = [];
    ask.mockClear();
    world.me = { id: 'sam' };
    world.ai = helper();
  });
  afterEach(async () => { await act(async () => { root.unmount(); }); });

  it('draws nothing at all for someone the helper is not on for', async () => {
    world.ai = helper({ available: false, used: 0, limit: 0 });
    await draw();
    expect(host.innerHTML).toBe('');
    expect(ask).not.toHaveBeenCalled();
  });

  it('shows the button, and asks nothing by being drawn or opened', async () => {
    await draw();
    expect(one('ask-ai-open')!.getAttribute('aria-label')).toBe('Ask AI');
    expect(one('ask-ai-panel')).toBeNull();
    await press('ask-ai-open');
    expect(one('ask-ai-panel')!.getAttribute('role')).toBe('dialog');
    expect(one('ask-ai-used')!.textContent).toBe('12 of 300 used this month');
    expect(document.activeElement).toBe(box());
    expect(box().maxLength).toBe(600);
    expect(one('ai-note')).toBeNull(); // nothing written by the AI yet
    expect(ask).not.toHaveBeenCalled();
  });

  it('says it is a sample in the demo, instead of a count', async () => {
    world.ai = helper({ sample: true });
    await draw();
    await press('ask-ai-open');
    expect(one('ask-ai-used')!.textContent).toMatch(/demo sample/i);
    expect(one('ask-ai-used')!.textContent).not.toMatch(/of 300/);
  });

  it('sends nothing without a question', async () => {
    await draw();
    await press('ask-ai-open');
    expect(sendButton().disabled).toBe(true);
    await key('Enter');
    await type('   \n  ');
    expect(sendButton().disabled).toBe(true);
    await key('Enter');
    expect(ask).not.toHaveBeenCalled();
  });

  it('makes one call for one press, with the page and what it shows, and no second call while it waits', async () => {
    showOnPage('  Fill the gap \n\n   Yo ___ de Londres.  ');
    await draw('homework');
    await press('ask-ai-open');
    await type('  Why is it soy here?  ');
    expect(sendButton().disabled).toBe(false);
    await press('ask-ai-send');
    expect(ask).toHaveBeenCalledTimes(1);
    expect(calls[0].input).toEqual({ kind: 'ask', question: 'Why is it soy here?', page: 'homework', context: 'Fill the gap\nYo ___ de Londres.', history: [] });

    // Waiting: it says so, Send is off, and neither Enter nor a second press starts another paid call.
    expect(one('ask-ai-busy')!.getAttribute('role')).toBe('status');
    expect(one('ask-ai-question')!.textContent).toBe('Why is it soy here?');
    expect(box().value).toBe('');
    await type('And estoy?');
    expect(sendButton().disabled).toBe(true);
    await key('Enter');
    await press('ask-ai-send');
    expect(ask).toHaveBeenCalledTimes(1);

    await act(async () => { calls[0].answer('Because it says where you are from.\n\nSoy de Londres.'); });
    expect(one('ask-ai-busy')).toBeNull();
    const answer = one('ask-ai-answer')!;
    expect(answer.textContent).toBe('Because it says where you are from.\n\nSoy de Londres.');
    expect(answer.className).toContain('whitespace-pre-wrap'); // line breaks are kept
    expect(one('ask-ai-panel')!.querySelectorAll('[data-testid="ai-note"]')).toHaveLength(1);
    expect(one('ask-ai-log')!.getAttribute('aria-live')).toBe('polite');
    expect(box().value).toBe('And estoy?'); // what was typed while waiting is still there
    expect(ask).toHaveBeenCalledTimes(1);

    // The next question: Enter sends it, with the first question and answer as the conversation so far.
    await key('Enter');
    expect(ask).toHaveBeenCalledTimes(2);
    expect(calls[1].input).toMatchObject({ question: 'And estoy?', history: [{ q: 'Why is it soy here?', a: 'Because it says where you are from.\n\nSoy de Londres.' }] });
    await act(async () => { calls[1].answer('Estoy is for where you are now.'); });
    expect(every('ask-ai-answer').map((a) => a.textContent)).toEqual(['Because it says where you are from.\n\nSoy de Londres.', 'Estoy is for where you are now.']); // newest at the bottom
    expect(one('ask-ai-panel')!.querySelectorAll('[data-testid="ai-note"]')).toHaveLength(1);
  });

  it('Shift+Enter makes a new line and sends nothing', async () => {
    await draw();
    await press('ask-ai-open');
    await type('First line');
    let stopped = true;
    await act(async () => { stopped = !box().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true })); });
    expect(stopped).toBe(false); // left to the box, which adds the line
    expect(ask).not.toHaveBeenCalled();
  });

  it('shows a failure and never asks again by itself', async () => {
    await draw();
    await press('ask-ai-open');
    await type('What is the subjunctive?');
    await press('ask-ai-send');
    await act(async () => { calls[0].fail('The AI helper is busy. Try again in a moment.'); });
    const error = one('ask-ai-error')!;
    expect(error.getAttribute('role')).toBe('alert');
    expect(error.textContent).toBe('The AI helper is busy. Try again in a moment.');
    expect(one('ask-ai-busy')).toBeNull();
    expect(every('ask-ai-answer')).toHaveLength(0);
    expect(box().value).toBe('What is the subjunctive?'); // back in the box, ready to send again
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(ask).toHaveBeenCalledTimes(1);

    // The student presses again: that is a second call, and the old error goes.
    await press('ask-ai-send');
    expect(ask).toHaveBeenCalledTimes(2);
    expect(one('ask-ai-error')).toBeNull();
    await act(async () => { calls[1].answer('A mood for wishes and doubts.'); });
    expect(one('ask-ai-answer')!.textContent).toBe('A mood for wishes and doubts.');
    expect(calls[1].input).toMatchObject({ history: [] }); // the failed try left nothing behind
  });

  it('asks once for one press when React runs everything twice, as the app does in development', async () => {
    await act(async () => { root.render(createElement(StrictMode, null, createElement(AskAi, { page: 'verbs' }))); });
    await press('ask-ai-open');
    expect(ask).not.toHaveBeenCalled();
    await type('Hola?');
    await press('ask-ai-send');
    expect(ask).toHaveBeenCalledTimes(1);
    await act(async () => { calls[0].answer('It means hello.'); });
    expect(every('ask-ai-answer')).toHaveLength(1);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('counts a held-down Enter as one press: a failure that puts the question back is not asked again', async () => {
    await draw();
    await press('ask-ai-open');
    await type('Why is it soy?');
    await key('Enter');
    expect(ask).toHaveBeenCalledTimes(1);
    await act(async () => { calls[0].fail('The AI helper is busy. Try again in a moment.'); });
    expect(box().value).toBe('Why is it soy?');
    // The key is still down: the keyboard repeats it by itself, many times a second.
    let stopped = false;
    await act(async () => { stopped = !box().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true })); });
    expect(stopped).toBe(true); // and it adds no stray line to the question
    expect(ask).toHaveBeenCalledTimes(1);
    await key('Enter'); // a press of the student's own does ask again
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('keeps what is typed away from the page’s own keys, and still lets Escape through', async () => {
    await draw();
    await press('ask-ai-open');
    // Some games answer on a letter, a number or an arrow pressed anywhere in the window.
    const heard: string[] = [];
    const game = (e: KeyboardEvent) => { heard.push(e.key); };
    window.addEventListener('keydown', game);
    try {
      for (const k of ['s', 'e', '1', 'ArrowLeft', 'Enter']) await key(k);
      expect(heard).toEqual([]);
      expect(ask).not.toHaveBeenCalled(); // the box was empty, so Enter asked nothing
      await key('Escape');
      expect(heard).toEqual(['Escape']);
      expect(one('ask-ai-panel')).toBeNull();
    } finally { window.removeEventListener('keydown', game); }
  });

  it('closes with its button and with Escape, keeps the conversation, and gives the cursor back', async () => {
    await draw();
    await press('ask-ai-open');
    await type('Hola?');
    await press('ask-ai-send');
    await act(async () => { calls[0].answer('It means hello.'); });
    await press('ask-ai-close');
    expect(one('ask-ai-panel')).toBeNull();
    expect(document.activeElement).toBe(one('ask-ai-open'));
    await press('ask-ai-open');
    expect(one('ask-ai-answer')!.textContent).toBe('It means hello.');
    await key('Escape', window);
    expect(one('ask-ai-panel')).toBeNull();
    expect(one('ask-ai-open')).not.toBeNull();
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('leaves Escape to a sheet that is open on top of it', async () => {
    await draw();
    await press('ask-ai-open');
    const sheet = document.body.appendChild(Object.assign(document.createElement('div'), { innerHTML: '<div role="dialog" aria-modal="true"></div>' }));
    await key('Escape', window);
    expect(one('ask-ai-panel')).not.toBeNull();
    sheet.remove();
    await key('Escape', window);
    expect(one('ask-ai-panel')).toBeNull();
  });

  it('starts empty for another person on the same device', async () => {
    await draw();
    await press('ask-ai-open');
    await type('Hola?');
    await press('ask-ai-send');
    await act(async () => { calls[0].answer('It means hello.'); });
    world.me = { id: 'anneka' };
    await draw();
    expect(one('ask-ai-panel')).toBeNull();
    await press('ask-ai-open');
    expect(every('ask-ai-answer')).toHaveLength(0);
    expect(every('ask-ai-question')).toHaveLength(0);
  });

  it('keeps the answer that used up the month readable until it is closed, then is gone', async () => {
    world.ai = helper({ used: 299 });
    await draw();
    await press('ask-ai-open');
    await type('One last thing?');
    await press('ask-ai-send');
    world.ai = helper({ available: false, used: 300 });
    await draw();
    await act(async () => { calls[0].answer('Here it is.'); });
    expect(one('ask-ai-answer')!.textContent).toBe('Here it is.');
    expect(one('ask-ai-open')).toBeNull();
    expect(one('ask-ai-input')).toBeNull();
    expect(one('ask-ai-send')).toBeNull();
    expect(one('ask-ai-spent')).not.toBeNull();
    expect(one('ask-ai-used')!.textContent).toBe('300 of 300 used this month');
    await press('ask-ai-close');
    expect(host.innerHTML).toBe('');
    expect(ask).toHaveBeenCalledTimes(1);
  });
});
