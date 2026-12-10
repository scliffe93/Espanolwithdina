// The AI helper on a student's own pages: what each kind of help asks the model, the shape it answers in, and the
// tidy-up of what comes back. Pure functions and data, shared by the Edge Function (which makes the call) and the
// app (which shows the result). It is off for every student until the administrator turns it on for them, and each
// student has a monthly limit of their own.
//   ask       a question about Spanish, or about what is on the page they are on
//   explain   why an answer they just gave was wrong
//   practice  a short set of practice sentences made from their own recent mistakes
//   writing   first comments on a piece of their writing, before the teacher marks it

import { cleanItem, type DraftItem } from './worksheet.ts';

export type TutorInput =
  | { kind: 'ask'; question: string; page?: string; context?: string; history?: { q: string; a: string }[] }
  | { kind: 'explain'; prompt: string; expected: string; given: string; category?: string }
  | { kind: 'practice'; mistakes: { expected: string; given: string; category?: string }[]; interests?: string; level?: string }
  | { kind: 'writing'; text: string; prompt?: string; level?: string };
export type TutorKind = TutorInput['kind'];
export const TUTOR_KINDS: TutorKind[] = ['ask', 'explain', 'practice', 'writing'];

export interface WritingNote { original: string; better: string; why: string }
// One member for each kind, so the result of a call can be picked out by the kind that was asked for.
export type TutorResult =
  | { kind: 'ask'; answer: string }
  | { kind: 'explain'; answer: string }
  | { kind: 'practice'; items: DraftItem[] }
  | { kind: 'writing'; praise: string; summary: string; corrections: WritingNote[] };

export const TUTOR_MONTHLY_LIMIT = 300;

const WHO = `You are a patient Spanish tutor inside a learning app. The learner is an adult whose first language is English, taking one-to-one lessons with a teacher called Dina; you support her teaching and never replace it. Use Spain usage unless the learner's own text shows another variety. Write explanations in plain English, with the Spanish examples in Spanish. Be accurate above all: if you are not sure, say so and suggest asking Dina. Keep to Spanish, language learning and what is on the learner's page; if asked for anything else, say in one sentence that you can only help with their Spanish.`;

const str = (v: unknown, max: number) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, max);
const LEVEL = /^(A1|A2|B1|B2|C1|C2)$/;

const WRITING_SCHEMA = {
  type: 'object',
  properties: {
    praise: { type: 'string' },
    summary: { type: 'string' },
    corrections: { type: 'array', items: { type: 'object', properties: { original: { type: 'string' }, better: { type: 'string' }, why: { type: 'string' } }, required: ['original', 'better', 'why'], additionalProperties: false } },
  },
  required: ['praise', 'summary', 'corrections'],
  additionalProperties: false,
} as const;
const PRACTICE_SCHEMA = {
  type: 'object',
  properties: {
    items: { type: 'array', items: { type: 'object', properties: { kind: { type: 'string', enum: ['gap', 'choice'] }, prompt: { type: 'string' }, options: { type: 'array', items: { type: 'string' } }, answer: { type: 'string' } }, required: ['kind', 'prompt', 'options', 'answer'], additionalProperties: false } },
  },
  required: ['items'],
  additionalProperties: false,
} as const;

export interface TutorRequest { system: string; content: { type: 'text'; text: string }[]; schema?: Record<string, unknown>; maxTokens: number }

/** What is sent to the model for one piece of help, or null when the request has nothing to work on. Everything is clipped here. */
export function tutorRequest(raw: unknown): { kind: TutorKind; request: TutorRequest } | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const text = (t: string) => ({ type: 'text' as const, text: t });
  if (r.kind === 'ask') {
    const question = str(r.question, 600);
    if (!question) return null;
    const history = (Array.isArray(r.history) ? r.history : []).slice(-4).map((h) => ({ q: str((h as Record<string, unknown>)?.q, 300), a: str((h as Record<string, unknown>)?.a, 600) })).filter((h) => h.q && h.a);
    const page = str(r.page, 60), context = str(r.context, 1500);
    return { kind: 'ask', request: { maxTokens: 1500, system: `${WHO}\n\nAnswer the learner's question in a few short sentences, with one or two Spanish examples and their English meaning where that helps. No headings and no lists longer than four items. If the question is about something on their page, use what the page shows.`, content: [
      ...(page || context ? [text(`The learner is on the “${page || 'app'}” page. What the page shows (it may be cut short):\n${context || '(nothing given)'}`)] : []),
      ...history.flatMap((h) => [text(`Earlier they asked: ${h.q}`), text(`You answered: ${h.a}`)]),
      text(`Their question: ${question}`),
    ] } };
  }
  if (r.kind === 'explain') {
    const prompt = str(r.prompt, 400), expected = str(r.expected, 200), given = str(r.given, 200);
    if (!expected || !given) return null;
    return { kind: 'explain', request: { maxTokens: 1200, system: `${WHO}\n\nThe learner got an exercise wrong. In two to four short sentences, say why their answer is not right and why the right answer is, naming the rule in everyday words. End with one new example sentence in Spanish with its English meaning. Be kind and exact; do not repeat the exercise back.`, content: [
      text(`The exercise: ${prompt || '(not given)'}`), text(`The right answer: ${expected}`), text(`Their answer: ${given}`),
      ...(str(r.category, 40) ? [text(`The app's guess at the kind of slip: ${str(r.category, 40)}`)] : []),
    ] } };
  }
  if (r.kind === 'practice') {
    const mistakes = (Array.isArray(r.mistakes) ? r.mistakes : []).slice(0, 12).map((m) => ({ expected: str((m as Record<string, unknown>)?.expected, 120), given: str((m as Record<string, unknown>)?.given, 120), category: str((m as Record<string, unknown>)?.category, 40) })).filter((m) => m.expected);
    if (!mistakes.length) return null;
    const level = str(r.level, 2).toUpperCase(), interests = str(r.interests, 300);
    return { kind: 'practice', request: { maxTokens: 4000, schema: PRACTICE_SCHEMA, system: `${WHO}\n\nWrite eight short practice exercises that work on the slips listed, each on a different sentence. Use two kinds: "gap", one sentence with exactly one blank written as ___ and, where it helps, the infinitive or a hint in brackets after the blank; and "choice", a sentence with a ___ and two to four options of which the answer is one, copied exactly. For a gap, options is an empty list. Keep every sentence natural, everyday and within the learner's level, and vary the person and the subject. Where the learner's interests are given, set some sentences in them. Every answer must be unambiguous.`, content: [
      text(`Their recent slips (right form ← what they wrote):\n${mistakes.map((m) => `- ${m.expected} ← ${m.given || '(blank)'}${m.category ? ` [${m.category}]` : ''}`).join('\n')}`),
      ...(LEVEL.test(level) ? [text(`Their level: ${level}`)] : []),
      ...(interests ? [text(`What they are into: ${interests}`)] : []),
      text('Return the exercises as JSON.'),
    ] } };
  }
  if (r.kind === 'writing') {
    const written = str(r.text, 3000);
    if (written.split(/\s+/).filter(Boolean).length < 3) return null;
    const level = str(r.level, 2).toUpperCase(), prompt = str(r.prompt, 600);
    return { kind: 'writing', request: { maxTokens: 4000, schema: WRITING_SCHEMA, system: `${WHO}\n\nThe learner wrote the Spanish below and wants first comments before Dina marks it. Return: "praise", one honest sentence on what works; "summary", two or three sentences on what to work on next, most important first; and "corrections", up to ten of the mistakes that matter most, each with "original" (their exact words, copied), "better" (the corrected words) and "why" (one short sentence in English). Do not rewrite the whole piece, do not correct style that is acceptable, and do not give a mark: the mark is Dina's.`, content: [
      ...(prompt ? [text(`The task they were set: ${prompt}`)] : []),
      ...(LEVEL.test(level) ? [text(`Their level: ${level}`)] : []),
      text(`What they wrote:\n${written}`),
      text('Return your comments as JSON.'),
    ] } };
  }
  return null;
}

const json = (answer: string): Record<string, unknown> | null => {
  const from = answer.indexOf('{'), to = answer.lastIndexOf('}');
  if (from < 0 || to <= from) return null;
  try { const v = JSON.parse(answer.slice(from, to + 1)); return v && typeof v === 'object' ? v as Record<string, unknown> : null; } catch { return null; }
};

/** The model's answer as the app can rely on it, or null when it cannot be used. */
export function tutorResult(kind: TutorKind, answer: string): TutorResult | null {
  if (kind === 'ask' || kind === 'explain') { const a = str(answer, 3000); return !a ? null : kind === 'ask' ? { kind: 'ask', answer: a } : { kind: 'explain', answer: a }; }
  const r = json(answer);
  if (!r) return null;
  if (kind === 'practice') {
    const items = (Array.isArray(r.items) ? r.items : []).map(cleanItem).filter((x): x is DraftItem => !!x && x.kind !== 'question' && !!x.answer).slice(0, 10);
    return items.length ? { kind, items } : null;
  }
  const corrections = (Array.isArray(r.corrections) ? r.corrections : []).map((c) => ({ original: str((c as Record<string, unknown>)?.original, 300), better: str((c as Record<string, unknown>)?.better, 300), why: str((c as Record<string, unknown>)?.why, 300) })).filter((c) => c.original && c.better).slice(0, 12);
  const praise = str(r.praise, 400), summary = str(r.summary, 800);
  return praise || summary || corrections.length ? { kind: 'writing', praise, summary, corrections } : null;
}
