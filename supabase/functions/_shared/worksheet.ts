// The AI reader for the teacher's own homework: what it is asked, the shape it answers in, and the tidy-up of
// what comes back. Pure functions and data, shared by the Edge Function (which makes the call) and the app
// (which shows the draft). The teacher confirms everything before a student sees any of it.

export type DraftKind = 'gap' | 'choice' | 'question';
export interface DraftItem { kind: DraftKind; prompt: string; options: string[]; answer: string }
export interface WorksheetDraft {
  /** A short title for the homework, in the worksheet's own words. */
  title: string;
  /** The CEFR level the work suits, or '' when it cannot be told. */
  level: string;
  /** One or two sentences for the teacher: what the AI understood the upload to be. */
  summary: string;
  /** What the student is asked to do, in plain English, one or two sentences. */
  instructions: string;
  /** Things the teacher should check before assigning. */
  notes: string[];
  /** The questions, as exercises the app can show and (for gap and choice) mark. */
  items: DraftItem[];
}

export const AI_MODEL = 'claude-opus-5-5';
export const AI_MONTHLY_LIMIT = 200;
export const AI_MAX_FILES = 6;
export const AI_MAX_TEXT = 40_000;
/** What one read may carry. The model's own limits are about 5 MB for a photo and 32 MB for a whole request once
 *  encoded, and a long PDF costs by the page, so each is held well inside that. */
export const AI_MAX_PDF_BYTES = 8 * 1024 * 1024;
export const AI_MAX_IMAGE_BYTES = 3.5 * 1024 * 1024;
export const AI_MAX_TOTAL_BYTES = 16 * 1024 * 1024;
export const AI_MAX_PAGES = 15;
export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

export const WORKSHEET_SYSTEM = `You help a private Spanish teacher prepare homework inside her teaching app. She uploads her own material (worksheets, photos of a page, a typed task) for one adult learner whose first language is English. You read it and return a draft she will check and correct before the student sees anything.

Some files are marked LEARNING: an explanation the student reads first (for example a table of pronouns with notes on when each is used). Others are marked QUESTIONS: the work to do. Turn the questions into exercises the app can show one at a time:

- "gap": one sentence with exactly one blank written as ___ . The answer is what goes in the blank. If several answers are right, separate them with | . If the worksheet gives a hint such as an infinitive in brackets, keep it in the sentence.
- "choice": a question with two to five options, where the answer is one of the options, copied exactly.
- "question": anything open that the teacher will mark herself (write a sentence, translate, describe). Leave options empty and the answer empty.

A sentence with two blanks becomes two gap items, each showing the other blank already filled. A matching exercise becomes one choice item per pair. Keep the order of the worksheet.

Use the teacher's own Spanish exactly as she wrote it. Do not add exercises she did not write and do not rewrite her sentences. The one exception: if there are no questions at all but there is a typed task, turn the typed task into items. If there is only learning material and no task, return no items.

Work out each answer from the worksheet and your knowledge of Spanish (Spain usage unless the material shows otherwise). When you are not sure of an answer, still give your best answer and add a note naming the question, so she checks it. Notes are for her eyes only: short, plain English, one point each. Use them for a likely typo in the worksheet, a question with more than one defensible answer, a part of a file you could not read, or content that looks above or below the stated level. If nothing needs checking, return no notes.

The title is short and in the worksheet's own language. The instructions are for the student: one or two plain English sentences saying what to do. The level is your estimate of the CEFR level the work suits, or an empty string if you cannot tell. The summary tells the teacher in one or two sentences what you took the upload to be.`;

export const WORKSHEET_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    level: { type: 'string', enum: ['', ...LEVELS] },
    summary: { type: 'string' },
    instructions: { type: 'string' },
    notes: { type: 'array', items: { type: 'string' } },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: ['gap', 'choice', 'question'] },
          prompt: { type: 'string' },
          options: { type: 'array', items: { type: 'string' } },
          answer: { type: 'string' },
        },
        required: ['kind', 'prompt', 'options', 'answer'],
        additionalProperties: false,
      },
    },
  },
  required: ['title', 'level', 'summary', 'instructions', 'notes', 'items'],
  additionalProperties: false,
} as const;

const text = (v: unknown, max: number) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, max);

/** One exercise made safe to show: a gap always has its blank, a choice always holds its answer, or it becomes an open question. */
export function cleanItem(raw: unknown): DraftItem | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const prompt = text(r.prompt, 600);
  if (!prompt) return null;
  const answer = text(r.answer, 200);
  const options = [...new Set((Array.isArray(r.options) ? r.options : []).map((o) => text(o, 120)).filter(Boolean))].slice(0, 6);
  if (r.kind === 'gap') {
    // Any run of underscores is the blank; without one the app has nowhere to put the answer.
    if (/_{2,}/.test(prompt)) return { kind: 'gap', prompt: prompt.replace(/_{2,}/g, '___'), options: [], answer };
    return { kind: 'question', prompt, options: [], answer: '' };
  }
  if (r.kind === 'choice') {
    if (options.length >= 2) return { kind: 'choice', prompt, options, answer: options.find((o) => o.toLowerCase() === answer.toLowerCase()) ?? '' };
    return { kind: 'question', prompt, options: [], answer: '' };
  }
  return { kind: 'question', prompt, options: [], answer: '' };
}

/** Whatever came back, as a draft the app can rely on. */
export function cleanDraft(raw: unknown): WorksheetDraft {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const level = text(r.level, 2).toUpperCase();
  return {
    title: text(r.title, 100),
    level: LEVELS.includes(level) ? level : '',
    summary: text(r.summary, 500),
    instructions: text(r.instructions, 600),
    notes: (Array.isArray(r.notes) ? r.notes : []).map((n) => text(n, 300)).filter(Boolean).slice(0, 12),
    items: (Array.isArray(r.items) ? r.items : []).map(cleanItem).filter((x): x is DraftItem => !!x).slice(0, 40),
  };
}

/** The JSON object inside the model's answer (the answer is asked for as JSON; this also copes with stray text around it). */
export function parseDraft(answer: string): WorksheetDraft | null {
  const from = answer.indexOf('{'), to = answer.lastIndexOf('}');
  if (from < 0 || to <= from) return null;
  try { return cleanDraft(JSON.parse(answer.slice(from, to + 1))); } catch { return null; }
}

/** The options of a choice as the student gets them: trimmed, no blank lines, no repeats. */
export const cleanOptions = (options: string[]) => [...new Set(options.map((o) => o.trim()).filter(Boolean))];

/** Exercises that cannot be assigned as they stand: a gap with no answer, or a choice whose answer is not one of its options. */
export const needsAnswer = (it: DraftItem) => (it.kind === 'gap' ? !it.answer.trim() : it.kind === 'choice' ? !cleanOptions(it.options).includes(it.answer.trim()) : false);

/** A rough count of a PDF's pages from its own bytes (0 when the pages are packed where this cannot see them). */
export function roughPdfPages(bytes: Uint8Array): number {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return (text.match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length;
}
