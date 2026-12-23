import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { HIGHLIGHTS } from '../lib/platform/marking';
import { TEXT_COLOURS, formatRange, fromRich, hasStyle, markedPieces, unmark, type Fmt, type FmtChange, type TextColour, type TextPiece } from '../lib/textColour';

/** The classes for a run of formatted text. */
export function pieceClass(p: Pick<TextPiece, 'colour' | 'b' | 'i' | 'u'>): string {
  return [p.colour ? HIGHLIGHTS[p.colour].mark : '', p.b ? 'font-bold' : '', p.i ? 'italic' : '', p.u ? 'underline underline-offset-2' : ''].filter(Boolean).join(' ');
}

/** Formatted text shown as it was written: colours, bold, italic, underline and word-bank highlights; never the marks. */
export function ColourText({ text, className = '', testid }: { text: string; className?: string; testid?: string }) {
  return (
    <span className={className} data-testid={testid}>
      {markedPieces(text).map((p, k) => {
        const cls = pieceClass(p);
        if (p.marked) return <mark key={k} className={`rounded bg-saffron-100 px-0.5 text-inherit ${cls}`} data-testid="board-marked">{p.text}</mark>;
        return cls ? <span key={k} className={cls} data-colour={p.colour} data-testid="coloured-word">{p.text}</span> : <span key={k}>{p.text}</span>;
      })}
    </span>
  );
}

// ── The editor: a text box that shows the formatting, like Word ──

/** The letters in the box, each with how it looks, read from what is on screen. */
function readDom(root: HTMLElement): { text: string; fmt: Fmt[] } {
  let text = ''; const fmt: Fmt[] = [];
  const walk = (n: Node, f: Fmt) => {
    if (n.nodeType === Node.TEXT_NODE) { const d = (n as Text).data.replace(/\u200b/g, ''); for (const ch of d) { text += ch; fmt.push(ch === '\n' ? {} : { ...f }); } return; }
    if (!(n instanceof HTMLElement)) return;
    if (n.tagName === 'BR') { if (n !== root.lastChild || !text.endsWith('\n')) { text += '\n'; fmt.push({}); } return; }
    if ((n.tagName === 'DIV' || n.tagName === 'P') && n !== root && text && !text.endsWith('\n')) { text += '\n'; fmt.push({}); }
    const g: Fmt = { ...f };
    const c = n.dataset.colour as TextColour | undefined; if (c && (TEXT_COLOURS as readonly string[]).includes(c)) g.colour = c;
    if (n.dataset.b || n.tagName === 'B' || n.tagName === 'STRONG') g.b = true;
    if (n.dataset.i || n.tagName === 'I' || n.tagName === 'EM') g.i = true;
    if (n.dataset.u || n.tagName === 'U') g.u = true;
    if (n.dataset.mark) g.marked = true;
    n.childNodes.forEach((x) => walk(x, g));
  };
  root.childNodes.forEach((x) => walk(x, {}));
  return { text, fmt };
}
/** Puts the stored text on screen, formatted. */
function paint(root: HTMLElement, value: string) {
  root.textContent = '';
  for (const p of markedPieces(value)) {
    if (p.text === '\n') { root.appendChild(document.createTextNode('\n')); continue; }
    let node: Node = document.createTextNode(p.text);
    if (p.colour || p.b || p.i || p.u) {
      const s = document.createElement('span'); s.className = pieceClass(p);
      if (p.colour) s.dataset.colour = p.colour; if (p.b) s.dataset.b = '1'; if (p.i) s.dataset.i = '1'; if (p.u) s.dataset.u = '1';
      s.appendChild(node); node = s;
    }
    if (p.marked) { const m = document.createElement('mark'); m.dataset.mark = '1'; m.className = 'rounded bg-saffron-100 px-0.5 text-inherit ring-1 ring-saffron/60'; m.appendChild(node); node = m; }
    root.appendChild(node);
  }
  if (value.endsWith('\n')) root.appendChild(document.createElement('br')); // so a last empty line shows
}
/** How many letters of the box come before a place in it. */
function offsetOf(root: HTMLElement, node: Node, offset: number): number {
  const r = document.createRange(); r.selectNodeContents(root); r.setEnd(node, offset);
  const box = document.createElement('div'); box.appendChild(r.cloneContents());
  return readDom(box).text.length;
}
/** The chosen letters of the box, as from and to. */
function selectionIn(root: HTMLElement): [number, number] | null {
  const sel = window.getSelection(); if (!sel || !sel.rangeCount) return null;
  const r = sel.getRangeAt(0); if (!root.contains(r.startContainer) || !root.contains(r.endContainer)) return null;
  return [offsetOf(root, r.startContainer, r.startOffset), offsetOf(root, r.endContainer, r.endOffset)];
}
/** Chooses letters from and to in the box. */
function select(root: HTMLElement, from: number, to: number) {
  const place = (want: number): [Node, number] => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let seen = 0; let last: Text | null = null;
    for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) { last = n; if (seen + n.data.length >= want) return [n, want - seen]; seen += n.data.length; }
    return last ? [last, last.data.length] : [root, root.childNodes.length];
  };
  const [a, ao] = place(from), [b, bo] = place(to);
  const r = document.createRange(); r.setStart(a, ao); r.setEnd(b, bo);
  const sel = window.getSelection(); sel?.removeAllRanges(); sel?.addRange(r);
}

/** The Spanish letters most keyboards lack. */
const ACCENTS = ['á', 'é', 'í', 'ó', 'ú', 'ü', 'ñ', 'Ñ', '¿', '¡'];

export interface RichEditorTools { apply: (change: FmtChange) => void }

/**
 * A text box that shows colour, bold, italic, underline and word-bank highlights as you write, like Word: select
 * words, then tap a button (or Ctrl+B, Ctrl+I, Ctrl+U). It stores the text with marks (see lib/textColour.ts).
 */
export function RichEditor({ value, onChange, placeholder, maxLength = 6000, className = '', minHeight = 84, testid = 'rich', label, extraTools, disabled, lang }: {
  value: string; onChange: (v: string) => void; placeholder?: string; maxLength?: number; className?: string; minHeight?: number; testid?: string; label?: string;
  extraTools?: (t: RichEditorTools & { marked: boolean }) => ReactNode; disabled?: boolean; lang?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const shown = useRef<string | null>(null); // the value now on screen
  const [state, setState] = useState({ b: false, i: false, u: false, marked: false });
  useLayoutEffect(() => { const el = box.current; if (el && value !== shown.current) { paint(el, value); shown.current = value; } }, [value]);
  const read = () => {
    const el = box.current; if (!el) return;
    const r = readDom(el); let next = fromRich(r.text, r.fmt);
    if (unmark(next).length > maxLength) { next = shown.current ?? value; const sel = selectionIn(el); paint(el, next); if (sel) select(el, Math.min(sel[0], unmark(next).length), Math.min(sel[0], unmark(next).length)); }
    shown.current = next; if (next !== value) onChange(next);
  };
  const refresh = () => {
    const el = box.current; const sel = el && selectionIn(el); if (!sel) return;
    const [a, b] = sel[0] <= sel[1] ? sel : [sel[1], sel[0]];
    const v = shown.current ?? value;
    setState(a === b ? { b: false, i: false, u: false, marked: false } : { b: hasStyle(v, a, b, 'b'), i: hasStyle(v, a, b, 'i'), u: hasStyle(v, a, b, 'u'), marked: hasStyle(v, a, b, 'marked') });
  };
  useEffect(() => { document.addEventListener('selectionchange', refresh); return () => document.removeEventListener('selectionchange', refresh); });
  const apply = (change: FmtChange) => {
    const el = box.current; if (!el || disabled) return;
    const sel = selectionIn(el); if (!sel) { el.focus(); return; }
    const [a, b] = sel[0] <= sel[1] ? sel : [sel[1], sel[0]];
    if (a === b) { el.focus(); return; }
    const v = shown.current ?? value; const next = formatRange(v, a, b, change);
    if (next !== v) { paint(el, next); shown.current = next; onChange(next); }
    el.focus(); select(el, a, b); refresh();
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') { e.preventDefault(); document.execCommand('insertText', false, '\n'); return; }
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'b' || k === 'i' || k === 'u') { e.preventDefault(); apply({ toggle: k }); }
    }
  };
  /** Types a letter where the cursor is (or over the chosen words), as the keyboard would. */
  const type = (ch: string) => {
    const el = box.current; if (!el || disabled) return;
    if (!selectionIn(el)) { el.focus(); const end = readDom(el).text.length; select(el, end, end); }
    document.execCommand('insertText', false, ch);
  };
  const tool = (on: boolean) => `ctrl !h-8 !min-w-8 !px-2 !py-0 ${on ? '!bg-ink !text-cream' : ''}`;
  const keep = (e: React.MouseEvent) => e.preventDefault(); // keep the words chosen while a button is tapped
  return (
    <div className={className} data-testid={`${testid}-editor`}>
      <div className="mb-1.5 flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="Text style: choose words, then tap a button">
        <button type="button" className={tool(state.b)} aria-pressed={state.b} aria-label="Bold" title="Bold (Ctrl+B)" onMouseDown={keep} onClick={() => apply({ toggle: 'b' })} disabled={disabled} data-testid={`${testid}-bold`}><b>B</b></button>
        <button type="button" className={tool(state.i)} aria-pressed={state.i} aria-label="Italic" title="Italic (Ctrl+I)" onMouseDown={keep} onClick={() => apply({ toggle: 'i' })} disabled={disabled} data-testid={`${testid}-italic`}><i className="font-serif">I</i></button>
        <button type="button" className={tool(state.u)} aria-pressed={state.u} aria-label="Underline" title="Underline (Ctrl+U)" onMouseDown={keep} onClick={() => apply({ toggle: 'u' })} disabled={disabled} data-testid={`${testid}-underline`}><u>U</u></button>
        <span className="mx-0.5 h-5 w-px bg-ink/10" aria-hidden />
        {TEXT_COLOURS.map((k) => <button key={k} type="button" aria-label={`Colour ${k}`} title={`${k[0].toUpperCase()}${k.slice(1)}`} onMouseDown={keep} onClick={() => apply({ colour: k })} disabled={disabled} className={`h-7 w-7 rounded-full ring-2 ring-white ring-offset-1 ring-offset-ink/10 disabled:opacity-40 ${HIGHLIGHTS[k].swatch}`} data-testid={`${testid}-colour-${k}`} />)}
        <button type="button" className="ctrl !h-8 !px-2 !py-0 text-xs" aria-label="No colour" title="No colour" onMouseDown={keep} onClick={() => apply({ colour: null })} disabled={disabled} data-testid={`${testid}-colour-none`}>A×</button>
        {extraTools && <><span className="mx-0.5 h-5 w-px bg-ink/10" aria-hidden />{extraTools({ apply, marked: state.marked })}</>}
      </div>
      {/* Accents and ñ, for keyboards without them (Dina could not type "huésped" or "tamaño" on the whiteboard). */}
      <div className="mb-1.5 flex flex-wrap items-center gap-1" role="group" aria-label="Spanish letters">
        {ACCENTS.map((ch) => <button key={ch} type="button" className="ctrl !h-8 !min-w-8 !px-1.5 !py-0 font-semibold" aria-label={`Type ${ch}`} title={`Type ${ch}`} onMouseDown={keep} onClick={() => type(ch)} disabled={disabled} data-testid={`${testid}-key`}>{ch}</button>)}
      </div>
      <div
        ref={box}
        contentEditable={!disabled}
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={label ?? placeholder}
        aria-disabled={disabled || undefined}
        lang={lang}
        spellCheck={false}
        className={`input w-full whitespace-pre-wrap break-words [overflow-wrap:anywhere] empty:before:pointer-events-none empty:before:text-ink-mute empty:before:content-[attr(data-placeholder)] ${disabled ? 'opacity-60' : ''}`}
        style={{ minHeight }}
        data-placeholder={placeholder}
        data-testid={testid}
        data-value={value}
        onInput={read}
        onKeyDown={keys}
        onPaste={(e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n')); }}
        onDrop={(e) => e.preventDefault()}
      />
    </div>
  );
}
