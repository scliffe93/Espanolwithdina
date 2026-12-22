// Formatted text the teacher writes (whiteboard, notes, lesson summary, messages): colour, bold, italic and
// underline, like in Word, and [[word]] marks for the student's word bank.
//
// It is stored as plain text with marks, so it saves anywhere text does and old text still reads:
//   {{red|word}}  {{b|word}}  {{i|word}}  {{u|word}}  (nested for several at once)  and  [[word]].
// The writer never sees the marks: the editor (components/ColourText.tsx) shows the words formatted.
// Kept small and free of app data so any screen can use it.

export const MARK = /\[\[([^[\]\n]{1,80})\]\]/g;
export const TEXT_COLOURS = ['red', 'yellow', 'green', 'blue', 'purple'] as const;
export type TextColour = (typeof TEXT_COLOURS)[number];
export type TextStyle = 'b' | 'i' | 'u';
const TOKENS = 'red|yellow|green|blue|purple|b|i|u';
const STYLED = new RegExp(`\\{\\{(${TOKENS})\\|([^{}\\n]*?)\\}\\}`, 'g');
const OPEN = new RegExp(`^\\{\\{(${TOKENS})\\|`);

/** How one letter looks. */
export interface Fmt { colour?: TextColour; b?: boolean; i?: boolean; u?: boolean; marked?: boolean }
/** One run of text that looks the same. */
export interface TextPiece extends Fmt { text: string; marked: boolean }

/** The text without the colour and style marks (the [[ ]] marks stay). */
export const uncolour = (text: string) => { let t = text, prev; do { prev = t; t = t.replace(STYLED, '$2'); } while (t !== prev); return t; };
/** The text as shown: without any marks. */
export const unmark = (text: string) => uncolour(text).replace(MARK, '$1');

/** The stored text as letters, each with how it looks. */
export function toRich(text: string): { text: string; fmt: Fmt[] } {
  let shown = ''; const fmt: Fmt[] = []; let marked = false; const stack: string[] = [];
  const lineRest = (i: number) => text.slice(i, (text.indexOf('\n', i) + 1 || text.length + 1) - 1);
  for (let i = 0; i < text.length;) {
    const c = text.slice(i).match(OPEN);
    if (c && lineRest(i + c[0].length).includes('}}')) { stack.push(c[1]); i += c[0].length; continue; }
    if (text.startsWith('}}', i) && stack.length) { stack.pop(); i += 2; continue; }
    if (text.startsWith('[[', i) && !marked && lineRest(i + 2).includes(']]')) { marked = true; i += 2; continue; }
    if (text.startsWith(']]', i) && marked) { marked = false; i += 2; continue; }
    if (text[i] === '\n') { shown += '\n'; fmt.push({}); marked = false; stack.length = 0; i++; continue; }
    const f: Fmt = {};
    const colour = [...stack].reverse().find((t) => (TEXT_COLOURS as readonly string[]).includes(t)) as TextColour | undefined;
    if (colour) f.colour = colour;
    if (stack.includes('b')) f.b = true;
    if (stack.includes('i')) f.i = true;
    if (stack.includes('u')) f.u = true;
    if (marked) f.marked = true;
    shown += text[i]; fmt.push(f); i++;
  }
  return { text: shown, fmt };
}

const sameStyle = (a: Fmt, b: Fmt) => a.colour === b.colour && !!a.b === !!b.b && !!a.i === !!b.i && !!a.u === !!b.u;
/** Letters with how they look, back to the stored text. */
export function fromRich(text: string, fmt: Fmt[]): string {
  let out = '';
  const styled = (s: string, f: Fmt) => {
    if (!s || /[{}]/.test(s)) return s;
    let t = s;
    if (f.u) t = `{{u|${t}}}`;
    if (f.i) t = `{{i|${t}}}`;
    if (f.b) t = `{{b|${t}}}`;
    if (f.colour) t = `{{${f.colour}|${t}}}`;
    return t;
  };
  const runs = (from: number, to: number) => { // style runs within [from, to)
    let s = '', k = from;
    while (k < to) { let j = k + 1; while (j < to && sameStyle(fmt[j], fmt[k])) j++; s += styled(text.slice(k, j), fmt[k]); k = j; }
    return s;
  };
  let k = 0;
  while (k < text.length) {
    if (text[k] === '\n') { out += '\n'; k++; continue; }
    let j = k + 1; const m = !!fmt[k]?.marked;
    while (j < text.length && text[j] !== '\n' && !!fmt[j]?.marked === m) j++;
    const words = text.slice(k, j);
    // Marks wrap whole words with no brackets, on one line, up to 80 letters; the spaces at the ends stay outside.
    if (m && words.trim() && !/[[\]]/.test(words) && words.trim().length <= 80) {
      const lead = words.length - words.trimStart().length, trail = words.length - words.trimEnd().length;
      out += runs(k, k + lead) + '[[' + runs(k + lead, j - trail) + ']]' + runs(j - trail, j);
    } else out += runs(k, j);
    k = j;
  }
  return out;
}

/** The text in pieces that look the same, for showing it. */
export function markedPieces(text: string): TextPiece[] {
  const r = toRich(text); const out: TextPiece[] = [];
  const same = (a: Fmt, b: Fmt) => sameStyle(a, b) && !!a.marked === !!b.marked;
  let k = 0;
  while (k < r.text.length) {
    if (r.text[k] === '\n') { out.push({ text: '\n', marked: false }); k++; continue; }
    let j = k + 1; while (j < r.text.length && r.text[j] !== '\n' && same(r.fmt[j], r.fmt[k])) j++;
    const f = r.fmt[k];
    out.push({ text: r.text.slice(k, j), marked: !!f.marked, ...(f.colour ? { colour: f.colour } : {}), ...(f.b ? { b: true } : {}), ...(f.i ? { i: true } : {}), ...(f.u ? { u: true } : {}) });
    k = j;
  }
  return out;
}

/** A change to the chosen letters: a colour (null takes it off), bold/italic/underline on or off, or the word-bank mark. */
export type FmtChange = { colour: TextColour | null } | { toggle: TextStyle | 'marked' };
/** Whether every chosen letter already has a style (so the button shows pressed, and a tap takes it off). */
export function hasStyle(text: string, start: number, end: number, style: TextStyle | 'marked'): boolean {
  const r = toRich(text); const pick = r.fmt.slice(start, end).filter((_, k) => !/\s/.test(r.text[start + k]));
  return pick.length > 0 && pick.every((f) => !!f[style]);
}
/** Changes how the chosen letters (start to end, in the text as shown) look. Returns the new stored text. */
export function formatRange(text: string, start: number, end: number, change: FmtChange): string {
  const r = toRich(text);
  const s = Math.max(0, Math.min(start, end)), e = Math.min(r.text.length, Math.max(start, end));
  if (e <= s) return text;
  const fmt = r.fmt.map((f) => ({ ...f }));
  if ('colour' in change) for (let k = s; k < e; k++) { if (r.text[k] === '\n') continue; if (change.colour) fmt[k].colour = change.colour; else delete fmt[k].colour; }
  else {
    const on = !hasStyle(text, s, e, change.toggle);
    let a = s, b = e;
    if (change.toggle === 'marked') { while (a < b && /\s/.test(r.text[a])) a++; while (b > a && /\s/.test(r.text[b - 1])) b--; if (on && r.text.slice(a, b).includes('\n')) return text; }
    for (let k = a; k < b; k++) { if (r.text[k] === '\n') continue; if (on) fmt[k][change.toggle] = true; else delete fmt[k][change.toggle]; }
  }
  return fromRich(r.text, fmt);
}
