// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StudentAi } from '../src/lib/studentAi';
import { tutorRequest } from '../supabase/functions/_shared/tutor';

// "Get AI comments first" on a piece of the student's writing. First the small rules: what is sent, when there is
// enough to send, and when a text counts as changed. Then the button itself, drawn with a stand-in for the helper,
// because every real set of comments is paid for: nothing may be asked by being drawn, by typing, twice at once,
// without a text, or again by itself after a failure.

const world = vi.hoisted(() => ({ ai: null as unknown }));
vi.mock('../src/lib/studentAi', async (original) => ({ ...(await original<typeof import('../src/lib/studentAi')>()), useStudentAi: () => world.ai }));
import { WRITING_MAX, WRITING_MIN_WORDS, WritingFeedback, asRead, commentsFrom, enoughToComment, isCutShort, textToSend } from '../src/components/WritingFeedback';

describe('the text as it is sent', () => {
  it('is trimmed, and keeps its line breaks', () => {
    expect(textToSend('  \n Hola, me llamo Sam.\n\nVivo en Leeds. \n ')).toBe('Hola, me llamo Sam.\n\nVivo en Leeds.');
  });

  it('is cut to the 3,000 characters the server reads', () => {
    expect(WRITING_MAX).toBe(3000);
    expect(textToSend('x'.repeat(3000))).toHaveLength(3000);
    expect(textToSend('x'.repeat(3400))).toHaveLength(3000);
    expect(isCutShort('x'.repeat(3000))).toBe(false);
    expect(isCutShort(`  ${'x'.repeat(3000)}  `)).toBe(false); // blank space at the ends does not count
    expect(isCutShort('x'.repeat(3001))).toBe(true);
  });

  it('does not end on half of an emoji', () => {
    const cut = textToSend(`${'x'.repeat(2999)}😀 y más`);
    expect(cut).toBe('x'.repeat(2999));
  });

  it('is empty for nothing', () => {
    expect(textToSend('')).toBe('');
    expect(textToSend(' \n\t ')).toBe('');
  });
});

describe('when there is enough to ask about', () => {
  it('takes three words', () => {
    expect(WRITING_MIN_WORDS).toBe(3);
    expect(enoughToComment('')).toBe(false);
    expect(enoughToComment('Hola')).toBe(false);
    expect(enoughToComment('  Hola   Dina  ')).toBe(false);
    expect(enoughToComment('Hola Dina, gracias')).toBe(true);
    expect(enoughToComment('Hola\nDina\ngracias')).toBe(true);
  });

  it('agrees with the server, so nothing is sent that it would turn away', () => {
    const texts = ['', '   ', 'Hola', 'Hola Dina', 'Hola Dina gracias', 'uno\tdos\ntres', 'uno\rdos\rtres', 'uno\u000bdos tres', 'uno dos tres', '¿Qué tal?', 'Yo es de Leeds y vivo aquí.', `${'x'.repeat(3000)} dos tres`, `uno dos ${'x'.repeat(2992)} tres`, `uno ${'x'.repeat(2995)} tres`];
    for (const text of texts) expect(enoughToComment(text), JSON.stringify(text.slice(0, 30))).toBe(tutorRequest({ kind: 'writing', text }) !== null);
  });

  it('sends the same text the server would read', () => {
    for (const text of ['  Hola Dina, gracias.  ', 'uno\rdos\rtres cuatro cinco', `uno dos tres ${'x'.repeat(4000)}`]) {
      const read = tutorRequest({ kind: 'writing', text })!.request.content.map((c) => c.text).find((t) => t.startsWith('What they wrote:\n'))!;
      expect(read).toBe(`What they wrote:\n${textToSend(text)}`);
    }
  });
});

describe('when the text counts as changed', () => {
  it('is the same piece whatever the spacing', () => {
    expect(asRead('Hola Dina, gracias.')).toBe(asRead('  Hola   Dina,\n\ngracias. \n'));
  });

  it('is another piece when a word, an accent or a comma changes', () => {
    expect(asRead('Hola Dina, gracias.')).not.toBe(asRead('Hola Dina, muchas gracias.'));
    expect(asRead('Vivo aqui')).not.toBe(asRead('Vivo aquí'));
    expect(asRead('Hola Dina gracias')).not.toBe(asRead('Hola, Dina gracias'));
  });
});

describe('what came back, as the screen shows it', () => {
  it('keeps the praise, the summary and the corrections, tidied', () => {
    expect(commentsFrom({ kind: 'writing', praise: ' Clear. ', summary: 'Watch ser.', corrections: [{ original: 'Yo es', better: 'Yo soy', why: 'With yo it is soy.' }] }))
      .toEqual({ praise: 'Clear.', summary: 'Watch ser.', corrections: [{ original: 'Yo es', better: 'Yo soy', why: 'With yo it is soy.' }] });
  });

  it('carries nothing else: no count and no mark', () => {
    const got = commentsFrom({ kind: 'writing', praise: 'Clear.', summary: '', corrections: [], used: 7, limit: 300, score: 8, mark: 'B' })!;
    expect(Object.keys(got).sort()).toEqual(['corrections', 'praise', 'summary']);
    const kept = commentsFrom({ praise: '', summary: '', corrections: [{ original: 'a', better: 'b', why: '', score: 2 }] })!;
    expect(Object.keys(kept.corrections[0]).sort()).toEqual(['better', 'original', 'why']);
  });

  it('drops a correction with no words of theirs or no better version', () => {
    expect(commentsFrom({ praise: 'Ok.', corrections: [{ original: '', better: 'soy', why: 'x' }, { original: 'es', better: ' ', why: 'x' }, null, 'es', { original: 'es', better: 'soy' }] })!.corrections).toEqual([{ original: 'es', better: 'soy', why: '' }]);
  });

  it('is nothing when there is nothing to show', () => {
    expect(commentsFrom(null)).toBeNull();
    expect(commentsFrom('Clear.')).toBeNull();
    expect(commentsFrom({ kind: 'writing', praise: ' ', summary: '', corrections: [] })).toBeNull();
    expect(commentsFrom({ kind: 'ask', answer: 'Hola' })).toBeNull();
  });
});

describe('the “Get AI comments first” button', () => {
  let root: Root;
  let host: HTMLElement;
  /** Every call made to the stand-in helper, each left waiting until the test answers or fails it. */
  let calls: { input: unknown; answer: (r?: Record<string, unknown>) => void; fail: (message: string) => void }[];
  const COMMENTS = { kind: 'writing', praise: 'Your sentences are clear.', summary: 'Look again at ser with yo.', corrections: [{ original: 'Yo es', better: 'Yo soy', why: 'With yo, ser is soy.' }, { original: 'vivo aqui', better: 'vivo aquí', why: 'Aquí takes an accent.' }], used: 13, limit: 300 };
  const ask = vi.fn((input: unknown) => new Promise((resolve, reject) => { calls.push({ input, answer: (r = COMMENTS) => resolve(r), fail: (message) => reject(new Error(message)) }); }));
  const helper = (over: Partial<StudentAi> = {}): StudentAi => ({ available: true, sample: false, used: 12, limit: 300, ask: ask as unknown as StudentAi['ask'], ...over });

  const one = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const every = (id: string) => [...document.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
  const button = () => one('writing-ai') as HTMLButtonElement;
  const TEXT = 'Yo es de Leeds y vivo aqui.';
  const draw = (text: string, more: { prompt?: string; level?: string } = {}) => act(async () => { root.render(createElement(WritingFeedback, { text, ...more })); });
  const press = () => act(async () => { button().click(); });
  const wait = () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    document.body.innerHTML = '<textarea id="text"></textarea><div id="host"></div>';
    host = document.getElementById('host')!;
    root = createRoot(host);
    calls = [];
    ask.mockClear();
    world.ai = helper();
  });
  afterEach(async () => { await act(async () => { root.unmount(); }); });

  it('draws nothing at all for someone the helper is not on for', async () => {
    world.ai = helper({ available: false, used: 0, limit: 0 });
    await draw(TEXT, { prompt: 'Preséntate.' });
    expect(host.innerHTML).toBe('');
    await draw(`${TEXT} Tengo dos hermanos.`);
    expect(host.innerHTML).toBe('');
    expect(ask).not.toHaveBeenCalled();
  });

  it('waits for three words, with the reason beside the button, and asks nothing by being drawn or typed into', async () => {
    await draw('');
    expect(button().textContent).toContain('Get AI comments first');
    expect(button().disabled).toBe(true);
    expect(one('writing-ai-reason')!.textContent).toBe('Write at least three words first.');
    expect(button().getAttribute('aria-describedby')).toBe(one('writing-ai-reason')!.id);
    await press();
    await draw('Yo es');
    expect(button().disabled).toBe(true);
    await draw('Yo es de');
    expect(button().disabled).toBe(false);
    expect(one('writing-ai-reason')).toBeNull();
    await draw(TEXT);
    await wait();
    expect(one('writing-ai-result')).toBeNull();
    expect(one('ai-note')).toBeNull(); // nothing written by the AI yet
    expect(ask).not.toHaveBeenCalled();
  });

  it('makes one call for one press, with the text, the task and the level, and no second call while it waits', async () => {
    await draw(`  ${TEXT}\n`, { prompt: ' Preséntate en tres frases. ', level: 'A2' });
    await press();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(calls[0].input).toEqual({ kind: 'writing', text: TEXT, prompt: 'Preséntate en tres frases.', level: 'A2' });

    // Waiting: it says so, the button is off, and a second press starts nothing.
    expect(button().disabled).toBe(true);
    expect(button().textContent).toContain('Reading your text');
    expect(one('writing-ai-busy')!.parentElement!.getAttribute('aria-live')).toBe('polite');
    await press();
    await act(async () => { button().dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    expect(ask).toHaveBeenCalledTimes(1);

    await act(async () => { calls[0].answer(); });
    expect(one('writing-ai-busy')).toBeNull();
    const result = one('writing-ai-result')!;
    expect(result.closest('[aria-live="polite"]')).not.toBeNull();
    expect(one('writing-ai-praise')!.textContent).toBe('Your sentences are clear.');
    expect(one('writing-ai-summary')!.textContent).toBe('Look again at ser with yo.');
    const rows = every('writing-ai-correction');
    expect(rows).toHaveLength(2);
    expect(rows[0].parentElement!.tagName).toBe('UL');
    expect(rows[0].textContent).toContain('Yo es');
    expect(rows[0].textContent).toContain('Yo soy');
    expect(rows[0].textContent).toContain('With yo, ser is soy.');
    expect(rows[1].textContent).toContain('vivo aquí');
    // Under what the AI wrote: that it is the AI's, and that the marking is Dina's.
    expect(result.querySelectorAll('[data-testid="ai-note"]')).toHaveLength(1);
    expect(result.querySelector('[data-testid="ai-note"]')!.textContent).toMatch(/Written by AI/);
    expect(result.textContent).toMatch(/Dina still marks your work, and her marking is what counts\./);
    // No score or mark of any kind, and not the count of uses that came with the answer.
    expect(result.textContent).not.toMatch(/\d/);
    expect(host.textContent).not.toMatch(/score|grade|out of|\/\s*10|%/i);
    expect(one('writing-ai-changed')).toBeNull();
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('leaves out the task and the level when the page has none', async () => {
    await draw(TEXT, { prompt: '  ' });
    await press();
    expect(calls[0].input).toEqual({ kind: 'writing', text: TEXT });
    expect(Object.keys(calls[0].input as object).sort()).toEqual(['kind', 'text']);
  });

  it('does not sell the same comments twice: with the text as it was, the button is off', async () => {
    await draw(TEXT);
    await press();
    await act(async () => { calls[0].answer(); });
    expect(button().disabled).toBe(true);
    expect(one('writing-ai-reason')!.textContent).toBe('Change your text to ask again.');
    await press();
    await draw(`${TEXT}  \n`); // only blank space added: still the same piece
    expect(button().disabled).toBe(true);
    expect(one('writing-ai-changed')).toBeNull();
    await press();
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('keeps the comments when the text changes, says so above them, and asks again only on a new press', async () => {
    await draw(TEXT);
    await press();
    await act(async () => { calls[0].answer(); });
    await draw('Yo soy de Leeds y vivo aquí.');
    await wait();
    expect(ask).toHaveBeenCalledTimes(1); // typing never asks again by itself
    const result = one('writing-ai-result')!;
    const note = one('writing-ai-changed')!;
    expect(note.textContent).toMatch(/changed your text since/);
    expect(result.contains(note)).toBe(true);
    expect(note.compareDocumentPosition(one('writing-ai-praise')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy(); // above the comments
    expect(every('writing-ai-correction')).toHaveLength(2); // the old comments are still there
    expect(button().disabled).toBe(false);
    expect(button().textContent).toContain('Get AI comments again');

    // The text put back as it was: the comments fit it again.
    await draw(TEXT);
    expect(one('writing-ai-changed')).toBeNull();
    expect(button().disabled).toBe(true);

    await draw('Yo soy de Leeds y vivo aquí.');
    await press();
    expect(ask).toHaveBeenCalledTimes(2);
    expect(calls[1].input).toEqual({ kind: 'writing', text: 'Yo soy de Leeds y vivo aquí.' });
    expect(every('writing-ai-correction')).toHaveLength(2); // still readable while the new ones are on their way
    await act(async () => { calls[1].answer({ kind: 'writing', praise: 'Much better.', summary: '', corrections: [] }); });
    expect(one('writing-ai-praise')!.textContent).toBe('Much better.');
    expect(one('writing-ai-summary')).toBeNull();
    expect(every('writing-ai-correction')).toHaveLength(0);
    expect(one('writing-ai-result')!.textContent).toContain('It picked out nothing to correct.');
    expect(one('writing-ai-changed')).toBeNull();
    expect(every('ai-note')).toHaveLength(1);
  });

  it('marks comments as out of date when the text was changed while they were being written', async () => {
    await draw(TEXT);
    await press();
    await draw(`${TEXT} Tengo dos hermanos.`);
    await act(async () => { calls[0].answer(); });
    expect(one('writing-ai-changed')).not.toBeNull();
    expect(button().disabled).toBe(false);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('shows a failure and never asks again by itself', async () => {
    await draw(TEXT);
    await press();
    await act(async () => { calls[0].fail('You have used this month’s AI help.'); });
    const error = one('writing-ai-error')!;
    expect(error.getAttribute('role')).toBe('alert');
    expect(error.textContent).toBe('You have used this month’s AI help.');
    expect(one('writing-ai-busy')).toBeNull();
    expect(one('writing-ai-result')).toBeNull();
    await wait();
    expect(ask).toHaveBeenCalledTimes(1);

    // The student presses again: that is a second call, and the old error goes.
    expect(button().disabled).toBe(false);
    expect(button().textContent).toContain('Get AI comments first');
    await press();
    expect(ask).toHaveBeenCalledTimes(2);
    expect(one('writing-ai-error')).toBeNull();
    await act(async () => { calls[1].answer(); });
    expect(every('writing-ai-correction')).toHaveLength(2);
  });

  it('keeps earlier comments on screen when asking again fails', async () => {
    await draw(TEXT);
    await press();
    await act(async () => { calls[0].answer(); });
    await draw(`${TEXT} Tengo dos hermanos.`);
    await press();
    await act(async () => { calls[1].fail('The AI helper is busy. Try again in a moment.'); });
    expect(one('writing-ai-error')!.textContent).toBe('The AI helper is busy. Try again in a moment.');
    expect(every('writing-ai-correction')).toHaveLength(2);
    expect(one('writing-ai-changed')).not.toBeNull();
    await wait();
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('treats an answer with nothing in it as a failure, without asking again', async () => {
    await draw(TEXT);
    await press();
    await act(async () => { calls[0].answer({ kind: 'writing', praise: '', summary: '', corrections: [] }); });
    expect(one('writing-ai-error')!.getAttribute('role')).toBe('alert');
    expect(one('writing-ai-result')).toBeNull();
    await wait();
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('puts the keyboard on the comments when they arrive, and back on the button after a failure', async () => {
    await draw(TEXT);
    button().focus();
    await press();
    await act(async () => { calls[0].fail('The AI helper is busy. Try again in a moment.'); });
    expect(document.activeElement).toBe(button());
    await press();
    await act(async () => { calls[1].answer(); });
    expect(document.activeElement).toBe(one('writing-ai-result'));
  });

  it('leaves the keyboard alone when the student has gone back to their text', async () => {
    await draw(TEXT);
    button().focus();
    await press();
    const text = document.getElementById('text')!;
    text.focus();
    await act(async () => { calls[0].answer(); });
    expect(document.activeElement).toBe(text);
  });

  it('says it is a sample in the demo', async () => {
    world.ai = helper({ sample: true });
    await draw(TEXT);
    expect(host.textContent).not.toMatch(/Anthropic/); // nothing is sent anywhere in the demo
    await press();
    await act(async () => { calls[0].answer(); });
    expect(one('ai-note')!.textContent).toMatch(/Sample only/);
  });

  it('says before the press that the text goes to the AI, and tells the student when a long text is cut', async () => {
    await draw(TEXT);
    expect(host.textContent).toMatch(/Your text is sent to Anthropic’s Claude/);
    expect(one('writing-ai-long')).toBeNull();
    await draw(`${TEXT} ${'palabra '.repeat(500)}`, { prompt: 'Preséntate.' });
    expect(host.textContent).toMatch(/Your text and the task are sent to Anthropic’s Claude/);
    expect(one('writing-ai-long')).not.toBeNull();
    await press();
    expect((calls[0].input as { text: string }).text.length).toBeLessThanOrEqual(3000);
  });

  it('keeps the comments that used up the month on screen, without a button to ask again', async () => {
    world.ai = helper({ used: 299 });
    await draw(TEXT);
    await press();
    world.ai = helper({ available: false, used: 300 });
    await draw(TEXT);
    expect(one('writing-ai-busy')).not.toBeNull();
    await act(async () => { calls[0].answer(); });
    expect(every('writing-ai-correction')).toHaveLength(2);
    expect(one('writing-ai')).toBeNull();
    expect(one('writing-ai-spent')!.textContent).toBe('That was the last of this month’s AI help.');
    await draw(`${TEXT} Tengo dos hermanos.`);
    expect(one('writing-ai-changed')).not.toBeNull();
    expect(one('writing-ai')).toBeNull();
    expect(ask).toHaveBeenCalledTimes(1);
  });
});
