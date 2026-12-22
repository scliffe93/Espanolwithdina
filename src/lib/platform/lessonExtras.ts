// The extras that travel with a lesson: the whiteboard, the student's own notes, and the words and verbs the
// teacher banks for the student afterwards. They are kept as blocks of the lesson with reserved ids ("sys-…"), so
// they are saved, shared and shown with it, and need nothing new on the server. They are never listed as parts.
import type { LessonBlock } from './types';
import { VERB_BY_INF } from '../../data/verbs';
import { AMBIGUOUS_FORMS, formIndex } from '../material';
import { VOCAB, acceptedAnswers, vocabKey } from '../../data/vocab';
import type { StudentSettings } from './types';
import { allowedVerbs } from './level';
import { VERB_BLOCKS, firstVerbBlock } from '../../data/blocks';

export const SYS = { board: 'sys-board', ink: 'sys-ink-', notes: 'sys-notes', words: 'sys-words', verbs: 'sys-verbs', summary: 'sys-summary' } as const;
export const isSystem = (b: { id: string }) => b.id.startsWith('sys-');
/** The teaching parts of a lesson: everything except the extras. */
export const partsOf = <T extends { id: string }>(blocks: T[]): T[] => blocks.filter((b) => !isSystem(b));

/** One pen stroke: a colour, a width and its points on a 1000 × 600 board. */
export interface Stroke { c: number; w: number; pts: [number, number][] }
export interface Board { text: string; strokes: Stroke[]; open: boolean }
export const BOARD_W = 1000, BOARD_H = 600;
const INK_ROOM = 3800; // characters of strokes one block may hold
const MAX_INK_BLOCKS = 10;

const packStroke = (s: Stroke) => `${s.c}${s.w}:${s.pts.map(([x, y]) => `${Math.round(x).toString(36)}.${Math.round(y).toString(36)}`).join(' ')}`;
function unpackStroke(t: string): Stroke | null {
  const m = t.match(/^(\d)(\d):(.+)$/); if (!m) return null;
  const pts = m[3].split(' ').map((p) => p.split('.').map((n) => parseInt(n, 36)) as [number, number]).filter((p) => p.length === 2 && p.every((n) => Number.isFinite(n)));
  return pts.length ? { c: Number(m[1]), w: Number(m[2]), pts } : null;
}

/** The whiteboard of a lesson, read back from its blocks. */
export function boardOf(blocks: LessonBlock[]): Board {
  const b = blocks.find((x) => x.id === SYS.board);
  const strokes = blocks.filter((x) => x.id.startsWith(SYS.ink)).sort((x, y) => x.id.localeCompare(y.id, undefined, { numeric: true })).flatMap((x) => x.body.split('\n')).map(unpackStroke).filter((s): s is Stroke => !!s);
  return { text: b?.body ?? '', strokes, open: !!b?.open };
}

/** The lesson with its whiteboard replaced. Returns how many strokes did not fit, so the screen can say so. */
export function withBoard(blocks: LessonBlock[], board: Board): { blocks: LessonBlock[]; dropped: number } {
  const rest = blocks.filter((x) => x.id !== SYS.board && !x.id.startsWith(SYS.ink));
  const packed = board.strokes.map(packStroke);
  const pages: string[] = []; let cur = ''; let dropped = 0;
  for (const s of packed) {
    if (s.length > INK_ROOM) { dropped++; continue; }
    if (cur && cur.length + 1 + s.length > INK_ROOM) { pages.push(cur); cur = s; } else cur = cur ? `${cur}\n${s}` : s;
  }
  if (cur) pages.push(cur);
  if (pages.length > MAX_INK_BLOCKS) { dropped += pages.slice(MAX_INK_BLOCKS).join('\n').split('\n').length; pages.length = MAX_INK_BLOCKS; }
  const empty = !board.text.trim() && pages.length === 0;
  const extra: LessonBlock[] = empty ? [] : [
    { id: SYS.board, type: 'text', title: 'Pizarra · Whiteboard', body: board.text.slice(0, 3900), ...(board.open ? { open: true } : {}) },
    ...pages.map((body, i) => ({ id: `${SYS.ink}${i + 1}`, type: 'text' as const, title: 'ink', body, ...(board.open ? { open: true } : {}) })),
  ];
  return { blocks: [...rest, ...extra], dropped };
}

/** The lesson with a place for the student's own notes (added once, open to them from the start). */
export function withNotes(blocks: LessonBlock[]): LessonBlock[] {
  return blocks.some((b) => b.id === SYS.notes) ? blocks : [...blocks, { id: SYS.notes, type: 'question', title: 'Mis apuntes · My notes', body: '', open: true }];
}

export interface BankItem { es: string; en: string }
/** The words and verbs the teacher has banked from this lesson. */
export function bankOf(blocks: LessonBlock[]): { words: BankItem[]; verbs: BankItem[] } {
  const pairs = (id: string) => (blocks.find((b) => b.id === id)?.pairs ?? []).filter((p) => p.es.trim());
  return { words: pairs(SYS.words), verbs: pairs(SYS.verbs) };
}
export function withBank(blocks: LessonBlock[], bank: { words: BankItem[]; verbs: BankItem[] }): LessonBlock[] {
  const rest = blocks.filter((b) => b.id !== SYS.words && b.id !== SYS.verbs);
  const clean = (l: BankItem[]) => l.map((p) => ({ es: p.es.trim(), en: p.en.trim() })).filter((p, i, a) => p.es && a.findIndex((x) => x.es.toLowerCase() === p.es.toLowerCase()) === i).slice(0, 40);
  const words = clean(bank.words), verbs = clean(bank.verbs);
  return [...rest,
    ...(words.length ? [{ id: SYS.words, type: 'vocab' as const, title: 'Banco de palabras · Word bank', body: '', pairs: words, open: true }] : []),
    ...(verbs.length ? [{ id: SYS.verbs, type: 'vocab' as const, title: 'Banco de verbos · Verb bank', body: '', pairs: verbs, open: true }] : []),
  ];
}

/**
 * What a lesson offers to release to the student: its word-list pairs, the "word = meaning" lines written on the
 * whiteboard or in the notes, and any verb the app knows that was used there, in whatever form ("fuimos" offers ir).
 * `notes` is the teacher's notes and, when she has them, the student's. Nothing is released until she ticks it.
 */
export function bankCandidates(blocks: LessonBlock[], notes: string[] = []): { words: BankItem[]; verbs: BankItem[] } {
  const written = unmark([boardOf(blocks).text, ...notes].filter(Boolean).join('\n'));
  const fromWriting = [...meaningLines(written), ...marked([boardOf(blocks).text, ...notes].join('\n'))];
  const fromParts = partsOf(blocks).filter((b) => b.type === 'vocab').flatMap((b) => b.pairs ?? []).filter((p) => p.es.trim() && p.en.trim());
  const all = [...fromParts, ...fromWriting].filter((p, i, a) => a.findIndex((x) => x.es.toLowerCase() === p.es.toLowerCase()) === i);
  const bare = (s: string) => s.toLowerCase().replace(/^(el|la|los|las|un|una)\s+/, '').replace(/[¿?¡!.,;:…]/g, '').trim();
  const verbNames = new Set<string>();
  for (const p of all) if (VERB_BY_INF[bare(p.es)]) verbNames.add(bare(p.es));
  // Verbs used in the writing, as infinitives or in a conjugated form. Words that only look like a verb form
  // ("como", "para", "una") are left out, and so is anything short enough to be a coincidence.
  const index = formIndex();
  for (const w of written.toLowerCase().split(/[^a-záéíóúñü]+/)) {
    if (w.length < 3) continue;
    if (VERB_BY_INF[w]) { verbNames.add(w); continue; }
    if (LIKE_GUSTAR[w] && VERB_BY_INF[LIKE_GUSTAR[w]]) { verbNames.add(LIKE_GUSTAR[w]); continue; }
    if (w.length < 4 || AMBIGUOUS_FORMS.has(w) || NOT_VERBS.has(w)) continue;
    const hits = index.get(w); if (!hits) continue;
    const infs = [...new Set(hits.map((h) => h.inf))];
    if (infs.length <= 2) for (const inf of infs) verbNames.add(inf); // "fui" is ir and ser: offer both
  }
  const verbs = [...verbNames].sort().map((v) => ({ es: v, en: VERB_BY_INF[v].en.split(' (')[0] }));
  return { words: all.filter((p) => !verbNames.has(bare(p.es))), verbs };
}
/** Verbs used mostly in the third person ("me gusta", "me duele"), which the form index may not carry. */
const LIKE_GUSTAR: Record<string, string> = { gusta: 'gustar', gustan: 'gustar', gustó: 'gustar', gustaba: 'gustar', gustaría: 'gustar', encanta: 'encantar', encantan: 'encantar', interesa: 'interesar', interesan: 'interesar', duele: 'doler', duelen: 'doler', dolía: 'doler', dolió: 'doler', importa: 'importar', parece: 'parecer' };
const NOT_VERBS = new Set(['una', 'unas', 'unos', 'este', 'esta', 'estas', 'estos', 'casa', 'casas', 'cocina', 'camino', 'traje', 'cuento', 'calle', 'habla', 'vista', 'visto', 'dicho', 'hecho', 'puesto', 'vuelta', 'ayuda', 'compra', 'visita', 'llamada', 'salida', 'entrada', 'comida', 'bebida', 'vida', 'nombre', 'siento', 'vaya', 'mira', 'oye', 'venga', 'toma', 'anda', 'dale']);

/** The teacher's summary of the lesson, published to the student when the lesson ends. */
export const summaryOf = (blocks: LessonBlock[]): string => blocks.find((b) => b.id === SYS.summary && b.open)?.body ?? '';
export function withSummary(blocks: LessonBlock[], text: string): LessonBlock[] {
  const rest = blocks.filter((b) => b.id !== SYS.summary);
  // A prompt the teacher left unfilled ("What went well:") is not sent.
  const body = text.split('\n').filter((l) => !/^[^:]{3,40}:\s*$/.test(l.trim())).join('\n').trim();
  return body ? [...rest, { id: SYS.summary, type: 'text', title: 'Resumen · Lesson summary', body: body.slice(0, 3900), open: true }] : rest;
}

/**
 * A first draft of the summary, from what the lesson held and how it went: what was covered, the words and verbs,
 * and (for one student) how many answers were right. The teacher reads it, changes it and decides whether to send it.
 */
export function draftSummary(blocks: LessonBlock[], answers?: Record<string, { correct?: boolean }>): string {
  const parts = partsOf(blocks);
  const stages = [...new Set(parts.map((b) => b.title.match(/^\d{1,2}\/\d{1,2}\s+(.+?)(?:\s+·\s+\d+\s+min)?$/)?.[1]).filter(Boolean))] as string[];
  const words = [...new Set(parts.filter((b) => b.type === 'vocab').flatMap((b) => b.pairs ?? []).map((p) => p.es.trim()).filter(Boolean))].slice(0, 12);
  const bank = bankOf(blocks);
  const marked = parts.filter((b) => b.type === 'gap' || b.type === 'choice');
  const answered = marked.filter((b) => answers?.[b.id]);
  const right = answered.filter((b) => answers?.[b.id]?.correct === true).length;
  const lines = [
    stages.length ? `Today we worked through: ${stages.join(', ')}.` : parts.length ? `Today we worked through ${parts.length} part${parts.length === 1 ? '' : 's'}.` : boardOf(blocks).text.trim() ? 'Today we worked on the whiteboard: it is below to look back at.' : '',
    words.length ? `Words and phrases: ${words.join(', ')}.` : '',
    bank.verbs.length ? `Verbs to keep: ${bank.verbs.map((v) => v.es).join(', ')}.` : '',
    answers && answered.length ? `You answered ${answered.length} task${answered.length === 1 ? '' : 's'} and got ${right} right.` : '',
    'What went well: ',
    'To work on before next time: ',
  ];
  return lines.filter(Boolean).join('\n');
}

/** The banked verbs the app can release into a student's verb gym (the ones it knows). */
export const releasableVerbs = (verbs: BankItem[]): string[] => [...new Set(verbs.map((v) => v.es.trim().toLowerCase()).filter((v) => !!VERB_BY_INF[v]))];

/** The slice of a student's settings that a release touches, and how to save it. */
export interface ReleaseTarget {
  studentSettings(studentId: string): Promise<StudentSettings | null>;
  saveStudentSettings(input: { studentId: string; maxLevel: StudentSettings['maxLevel']; note?: string; stepped?: boolean; unlocked?: string[]; verified?: StudentSettings['verified']; notYet?: StudentSettings['notYet']; sentence?: number; verbs?: string[] }): Promise<StudentSettings>;
}
/**
 * Releases verbs into each student's account. A student on gradual release only practises the verbs their teacher
 * has released, so the chosen ones are added to that list; everything else in their settings is carried over.
 * A student who is not on gradual release already has every verb, so nothing changes for them.
 * Returns how many students had verbs added.
 */
export async function releaseVerbsTo(backend: ReleaseTarget, studentIds: string[], verbs: BankItem[]): Promise<number> {
  const infs = releasableVerbs(verbs); if (!infs.length) return 0;
  let changed = 0;
  for (const studentId of [...new Set(studentIds)]) {
    const s = await backend.studentSettings(studentId);
    if (!s?.stepped) continue;
    const have = allowedVerbs(s) ?? new Set<string>(); const add = infs.filter((v) => !have.has(v)); if (!add.length) continue;
    // A student with nothing released yet practises the first block (at their lowest level) by default: keep it when single verbs arrive.
    const hasVerbBlock = (s.unlocked ?? []).some((id) => VERB_BLOCKS.some((b) => b.id === id));
    const unlocked = hasVerbBlock || (s.verbs ?? []).length ? s.unlocked : [...(s.unlocked ?? []), firstVerbBlock(s.minLevel).id];
    await backend.saveStudentSettings({ studentId, maxLevel: s.maxLevel, note: s.note, stepped: s.stepped, unlocked, verified: s.verified, notYet: s.notYet, sentence: s.sentence, verbs: [...(s.verbs ?? []), ...add] });
    changed++;
  }
  return changed;
}
/** The app's own vocabulary cards that match banked words, so they can go into the student's memory deck. */
export function deckKeysFor(words: BankItem[]): string[] {
  const bare = (x: string) => x.toLowerCase().replace(/^(el|la|los|las|un|una)\s+/, '').replace(/[¿?¡!.,;:…]/g, '').trim();
  const want = new Set(words.map((w) => bare(w.es)).filter(Boolean));
  const out: string[] = [];
  // One card per banked word: the bank can hold the same word twice (el perro is a word-bank word and a topic word).
  const taken = new Set<string>();
  for (const v of VOCAB) {
    const hit = acceptedAnswers(v.es).map(bare).find((a) => want.has(a));
    if (!hit || taken.has(hit)) continue;
    taken.add(hit);
    out.push(vocabKey(v.id));
  }
  return out;
}

// ───────────────────────────────────────────────────────────────
// Words marked on the whiteboard. The teacher selects a word and taps
// "Word bank" (or types [[ ]] round it): it shows highlighted on the board
// and is offered for the student's bank. "[[la playa = the beach]]" carries
// its meaning; "[[la playa]]" alone gets one added the next morning.
// ───────────────────────────────────────────────────────────────

const MARK = /\[\[([^[\]\n]{1,80})\]\]/g;
const SPLIT = /^\s*(.{1,48}?)\s*(?:=|→|–|—)\s*(.{1,70})\s*$/;
// ── Coloured words: {{red|word}}, like changing the font colour in Word. Works inside or around [[ ]] marks. ──
export const TEXT_COLOURS = ['red', 'yellow', 'green', 'blue', 'purple'] as const;
export type TextColour = (typeof TEXT_COLOURS)[number];
const COLOUR = /\{\{(red|yellow|green|blue|purple)\|([^{}\n]{1,300}?)\}\}/g;
/** The text without the colour marks. */
export const uncolour = (text: string) => { let t = text, prev; do { prev = t; t = t.replace(COLOUR, '$2'); } while (t !== prev); return t; };
/** One run of board text: its words, whether they are marked for the word bank, and their colour. */
export interface TextPiece { text: string; marked: boolean; colour?: TextColour }
/** The board text in pieces, with the marked words and coloured words flagged, for showing them. */
export function markedPieces(text: string): TextPiece[] {
  const out: TextPiece[] = []; let buf = '', marked = false; const colours: TextColour[] = [];
  const flush = () => { if (buf) { const colour = colours[colours.length - 1]; out.push({ text: buf, marked, ...(colour ? { colour } : {}) }); } buf = ''; };
  const lineRest = (i: number) => text.slice(i, (text.indexOf('\n', i) + 1 || text.length + 1) - 1);
  for (let i = 0; i < text.length;) {
    const c = text.slice(i).match(/^\{\{(red|yellow|green|blue|purple)\|/);
    if (c && lineRest(i + c[0].length).includes('}}')) { flush(); colours.push(c[1] as TextColour); i += c[0].length; continue; }
    if (text.startsWith('}}', i) && colours.length) { flush(); colours.pop(); i += 2; continue; }
    if (text.startsWith('[[', i) && !marked && lineRest(i + 2).includes(']]')) { flush(); marked = true; i += 2; continue; }
    if (text.startsWith(']]', i) && marked) { flush(); marked = false; i += 2; continue; }
    if (text[i] === '\n') { flush(); marked = false; colours.length = 0; buf = '\n'; flush(); i++; continue; }
    buf += text[i]; i++;
  }
  flush();
  return out;
}
/** Colours the chosen part of the text (or takes the colour off with `null`). Any mark or colour the choice cuts
 *  through is taken in whole, so the marks always stay paired. Returns the new text and the new choice. */
export function colourText(text: string, start: number, end: number, colour: TextColour | null): { text: string; start: number; end: number } {
  if (end <= start) return { text, start, end };
  let s = start, e = end, grew = true;
  while (grew) {
    grew = false;
    for (const re of [COLOUR, MARK]) for (const m of text.matchAll(new RegExp(re.source, 'g'))) {
      const a = m.index!, b = a + m[0].length;
      if (a < e && b > s && (a < s || b > e)) { s = Math.min(s, a); e = Math.max(e, b); grew = true; }
    }
    // A choice that is exactly the words inside a colour takes in the colour around them.
    const wrap = text.slice(0, s).match(/\{\{(red|yellow|green|blue|purple)\|$/);
    if (wrap && text.startsWith('}}', e)) { s -= wrap[0].length; e += 2; grew = true; }
  }
  const bare = uncolour(text.slice(s, e));
  const lead = bare.length - bare.trimStart().length, trail = bare.length - bare.trimEnd().length;
  const word = bare.trim();
  if (!word) return { text, start, end };
  const put = colour ? `{{${colour}|${word}}}` : word;
  const before = text.slice(0, s) + bare.slice(0, lead);
  return { text: before + put + bare.slice(bare.length - trail) + text.slice(e), start: before.length, end: before.length + put.length };
}
/** The text without the [[ ]] marks or colours. */
export const unmark = (text: string) => uncolour(text).replace(MARK, '$1');
/** Wraps the chosen part of the text in [[ ]] (or takes the marks off if it is already marked). Returns the new text. */
export function toggleMark(text: string, start: number, end: number): string {
  const inner = text.slice(start, end);
  if (text.slice(start - 2, start) === '[[' && text.slice(end, end + 2) === ']]') return text.slice(0, start - 2) + inner + text.slice(end + 2);
  const m = inner.match(/^\[\[([\s\S]*)\]\]$/); if (m) return text.slice(0, start) + m[1] + text.slice(end);
  const word = inner.trim(); if (!word || word.includes('\n')) return text;
  const lead = inner.length - inner.trimStart().length, trail = inner.length - inner.trimEnd().length;
  return `${text.slice(0, start + lead)}[[${word}]]${text.slice(end - trail)}`;
}
/** "word = meaning" lines (also with →, – or —). */
function meaningLines(text: string): BankItem[] {
  return text.split('\n').map((l) => l.replace(/^\s*[•\-*]\s*/, '').match(SPLIT)).filter(Boolean).map((m) => ({ es: m![1].trim(), en: m![2].trim() }));
}
/** The marked words, with their meaning when it was written inside the marks. */
function marked(text: string): BankItem[] {
  return [...uncolour(text).matchAll(MARK)].map((m) => { const s = m[1].match(SPLIT); return s ? { es: s[1].trim(), en: s[2].trim() } : { es: m[1].trim(), en: '' }; }).filter((x) => x.es);
}
const bareWord = (s: string) => s.toLowerCase().replace(/^(el|la|los|las|un|una)\s+/, '').replace(/[¿?¡!.,;:…]/g, '').trim();

/**
 * The words written down for the student in a lesson that are not in their bank yet: the marked words and the
 * "word = meaning" lines on the whiteboard and in the teacher's notes. Verbs the app knows go to the verb bank.
 * Used by the morning check, which adds them (with a meaning where none was written).
 */
export function wordsToBank(blocks: LessonBlock[], teacherNotes = ''): { words: BankItem[]; verbs: BankItem[] } {
  const text = [boardOf(blocks).text, teacherNotes].filter(Boolean).join('\n');
  const all = [...marked(text), ...meaningLines(unmark(text))];
  const have = bankOf(blocks);
  // A word banked without its meaning is still waiting: the morning check adds the meaning.
  const inBank = new Set([...have.words, ...have.verbs].filter((x) => x.en.trim()).map((x) => bareWord(x.es)));
  all.push(...have.words.filter((x) => !x.en.trim()));
  const seen = new Set<string>(); const words: BankItem[] = [], verbs: BankItem[] = [];
  for (const x of all) {
    const k = bareWord(x.es); if (!k || inBank.has(k)) continue;
    if (seen.has(k)) { const prev = [...words, ...verbs].find((y) => bareWord(y.es) === k); if (prev && !prev.en && x.en) prev.en = x.en; continue; }
    seen.add(k);
    if (VERB_BY_INF[k]) verbs.push({ es: k, en: x.en || VERB_BY_INF[k].en.split(' (')[0] }); else words.push({ es: x.es, en: x.en });
  }
  return { words, verbs };
}
/** The lesson with these words and verbs added to what is already banked. */
export function addToBank(blocks: LessonBlock[], add: { words: BankItem[]; verbs: BankItem[] }): LessonBlock[] {
  const have = bankOf(blocks);
  // A word already banked without a meaning takes the one given.
  const fill = (list: BankItem[], more: BankItem[]) => list.map((x) => (x.en.trim() ? x : { ...x, en: more.find((y) => bareWord(y.es) === bareWord(x.es))?.en ?? x.en }));
  return withBank(blocks, { words: [...fill(have.words, add.words), ...add.words], verbs: [...fill(have.verbs, add.verbs), ...add.verbs] });
}
