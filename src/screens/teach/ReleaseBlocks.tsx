import { useState } from 'react';
import { Icon } from '../../components/Icon';
import { CONTENT_BLOCKS, nextBlock, starterBlocks, type BlockKind, type ContentBlock } from '../../data/blocks';
import { VOCAB_BY_ID } from '../../data/vocab';
import { VERBS, VERB_BY_INF } from '../../data/verbs';
import { formIndex } from '../../lib/material';
import { allowedVerbs, floorOf } from '../../lib/platform/level';
import { CEFR_LEVELS } from '../../types';
import type { StudentSettings } from '../../lib/platform/types';

/**
 * Gradual release for one student: the teacher switches it on, then releases blocks of verbs and
 * words one step at a time. Lives inside the level-access card and saves through it.
 */
export function ReleaseBlocks({ name, settings, busy, onSave }: { name: string; settings: StudentSettings | null; busy: boolean; onSave: (patch: { stepped: boolean; unlocked: string[]; verbs?: string[] }, message: string) => void }) {
  const stepped = !!settings?.stepped;
  const unlocked = settings?.unlocked ?? [];
  // The first and next blocks start at the teacher's lowest level, when she has set one.
  const floor = floorOf(settings);
  const [open, setOpen] = useState(false);
  const [peek, setPeek] = useState<string | null>(null);
  // Verbs are released one by one: the teacher sees the next block, ticks the ones she wants, and releases only those.
  const single = settings?.verbs ?? [];
  const [choosing, setChoosing] = useState<string | null>(null);
  const [ticked, setTicked] = useState<string[]>([]);
  // Any verb in the bank, found by typing: part of the infinitive, its English, or a form such as "tengo".
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<string[]>([]);
  const open_ = allowedVerbs(settings) ?? new Set<string>();
  const matches = searchVerbs(query);
  const releaseFound = () => {
    const now = [...new Set([...single, ...found])];
    // A block whose verbs are now all released is recorded as the block, and its verbs leave the one-by-one list.
    const whole = CONTENT_BLOCKS.filter((b) => b.kind === 'verbs' && !unlocked.includes(b.id) && b.items.every((v) => now.includes(v))).map((b) => b.id);
    const inWhole = new Set(CONTENT_BLOCKS.filter((b) => whole.includes(b.id)).flatMap((b) => b.items));
    onSave({ stepped: true, unlocked: [...unlocked, ...whole], verbs: now.filter((v) => !inWhole.has(v)) }, `${found.length} verb${found.length === 1 ? '' : 's'} released to ${name}: ${found.join(', ')}.`);
    setFound([]); setQuery(''); setSearching(false);
  };
  const outOf = (b: ContentBlock) => (unlocked.includes(b.id) ? b.items.length : b.items.filter((v) => single.includes(v)).length);
  const startChoosing = (b: ContentBlock) => { setChoosing(b.id); setTicked([]); setOpen(false); };
  const releaseTicked = (b: ContentBlock) => {
    const now = [...new Set([...single, ...ticked])];
    const whole = b.items.every((v) => now.includes(v));
    // A block with every verb released is recorded as the block, and its verbs leave the one-by-one list.
    onSave({ stepped: true, unlocked: whole ? [...unlocked, b.id] : unlocked, verbs: whole ? now.filter((v) => !b.items.includes(v)) : now }, `${ticked.length} verb${ticked.length === 1 ? '' : 's'} released to ${name}: ${ticked.join(', ')}.`);
    setChoosing(null); setTicked([]);
  };
  const count = (kind: BlockKind) => CONTENT_BLOCKS.filter((b) => b.kind === kind && unlocked.includes(b.id)).length;
  const total = (kind: BlockKind) => CONTENT_BLOCKS.filter((b) => b.kind === kind).length;
  const items = (kind: BlockKind) => CONTENT_BLOCKS.filter((b) => b.kind === kind && unlocked.includes(b.id)).reduce((n, b) => n + b.items.length, 0) + (kind === 'verbs' ? (settings?.verbs ?? []).length : 0);

  const turnOn = () => onSave({ stepped: true, unlocked: unlocked.length ? unlocked : starterBlocks(floor), verbs: single }, `${name} now gets verbs and words in blocks. The first blocks are released.`);
  const turnOff = () => onSave({ stepped: false, unlocked, verbs: single }, `${name} can open everything within their level again.`);
  const toggle = (b: ContentBlock) => {
    const on = unlocked.includes(b.id);
    onSave({ stepped: true, unlocked: on ? unlocked.filter((x) => x !== b.id) : [...unlocked, b.id], verbs: b.kind === 'verbs' ? single.filter((v) => !b.items.includes(v)) : single }, on ? `${b.title} is locked again for ${name}.` : `${b.title} released to ${name}.`);
  };
  const releaseNext = (kind: BlockKind) => { const b = nextBlock(unlocked, kind, floor); if (b) toggle(b); };
  const label = (b: ContentBlock) => (b.kind === 'verbs' ? b.items.join(', ') : b.items.map((id) => VOCAB_BY_ID[id]?.es ?? id).join(', '));
  const nextVerbs = nextBlock(unlocked, 'verbs', floor);
  const nextWords = nextBlock(unlocked, 'words', floor);

  return (
    <div className="mt-2 border-t border-ink/10 pt-2" data-testid="release">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p>
          <span className="eyebrow mr-2 !text-[10px]">Gradual release</span>
          {stepped
            ? <span data-testid="release-summary"><b>{items('verbs')}</b> verbs in {count('verbs')} of {total('verbs')} blocks · <b>{items('words')}</b> words in {count('words')} of {total('words')} packs</span>
            : <span data-testid="release-summary" title="Turn on to open verbs and words a block at a time. Homework you assign always opens.">Off: everything in the level is open</span>}
        </p>
        <div className="flex flex-wrap gap-2">
          {stepped && <button type="button" className="ctrl !py-1.5" onClick={() => { setSearching(!searching); setChoosing(null); }} aria-expanded={searching} data-testid="release-find"><Icon name="translate" size={13} /> Find a verb</button>}
          {stepped && nextVerbs && <button type="button" className="ctrl !py-1.5" disabled={busy} onClick={() => { setSearching(false); startChoosing(nextVerbs); }} data-testid="release-next-verbs">+ Next verbs: choose ({nextVerbs.title})</button>}
          {stepped && nextWords && <button type="button" className="ctrl !py-1.5" disabled={busy} onClick={() => releaseNext('words')} data-testid="release-next-words">+ Next words ({nextWords.level} · {nextWords.title})</button>}
          {stepped && <button type="button" className="ctrl !py-1.5" onClick={() => setOpen(!open)} data-testid="release-choose">{open ? 'Hide blocks' : 'Choose blocks'}</button>}
          {stepped
            ? <button type="button" className="ctrl !py-1.5" disabled={busy} onClick={turnOff} data-testid="release-off">Turn off</button>
            : <button type="button" className="btn-dark !py-1.5 !text-sm" disabled={busy} onClick={turnOn} data-testid="release-on">Release in blocks</button>}
        </div>
      </div>
      {stepped && choosing && (() => {
        const b = CONTENT_BLOCKS.find((x) => x.id === choosing); if (!b) return null;
        const left = b.items.filter((v) => !single.includes(v));
        return (
          <div className="mt-3 rounded-2xl bg-white p-3 ring-1 ring-ink/10" data-testid="release-choose-verbs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p><b>{b.title}</b> <span className="text-ink-mute">· tick the verbs to release to {name}. Nothing is released until you press the button.</span></p>
              <span className="flex gap-1.5">
                <button type="button" className="ctrl !py-1" onClick={() => setTicked(left)} data-testid="release-tick-all">Tick all</button>
                <button type="button" className="ctrl !py-1" onClick={() => setTicked([])}>Untick all</button>
              </span>
            </div>
            <ul className="mt-2 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {b.items.map((v) => { const done = single.includes(v); const on = done || ticked.includes(v); return (
                <li key={v}><label className={`flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 ring-1 ${done ? 'bg-olive-50 ring-olive/30' : on ? 'bg-ink text-cream ring-ink' : 'bg-cream-100 ring-transparent'}`}>
                  <input type="checkbox" checked={on} disabled={done || busy} onChange={() => setTicked((t) => (t.includes(v) ? t.filter((x) => x !== v) : [...t, v]))} data-testid={`release-verb-${v}`} />
                  <span className="min-w-0"><b lang="es">{v}</b> <span className={on && !done ? 'text-cream/70' : 'text-ink-mute'}>{VERB_BY_INF[v]?.en.split(' (')[0] ?? ''}{done ? ' · released' : ''}</span></span>
                </label></li>
              ); })}
            </ul>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="btn-dark !py-1.5 !text-sm" disabled={busy || ticked.length === 0} onClick={() => releaseTicked(b)} data-testid="release-ticked">Release the {ticked.length} I ticked</button>
              <button type="button" className="ctrl !py-1.5" onClick={() => { setChoosing(null); setTicked([]); }}>Cancel</button>
            </div>
          </div>
        );
      })()}
      {stepped && searching && (
        <div className="mt-3 rounded-2xl bg-white p-3 ring-1 ring-ink/10" data-testid="release-search-panel">
          <input className="input !py-2" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Type a verb, its meaning or a form: volver, to go, tengo" lang="es" autoFocus data-testid="release-search" aria-label={`Find a verb to release to ${name}`} />
          {query.trim().length >= 2 && (matches.length ? (
            <ul className="mt-2 grid max-h-72 gap-1.5 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3" data-testid="release-search-results">
              {matches.map((v) => { const done = open_.has(v); const on = done || found.includes(v); return (
                <li key={v}><label className={`flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 ring-1 ${done ? 'bg-olive-50 ring-olive/30' : on ? 'bg-ink text-cream ring-ink' : 'bg-cream-100 ring-transparent'}`}>
                  <input type="checkbox" checked={on} disabled={done || busy} onChange={() => setFound((t) => (t.includes(v) ? t.filter((x) => x !== v) : [...t, v]))} data-testid={`release-find-${v}`} />
                  <span className="min-w-0"><b lang="es">{v}</b> <span className={on && !done ? 'text-cream/70' : 'text-ink-mute'}>{VERB_BY_INF[v]?.en.split(' (')[0] ?? ''} · {VERB_BY_INF[v]?.level}{done ? ' · already open' : ''}</span></span>
                </label></li>
              ); })}
            </ul>
          ) : <p className="mt-2 text-sm text-ink-mute">No verb in the bank matches “{query.trim()}”.</p>)}
          {found.length > 0 && <p className="mt-2 text-sm" data-testid="release-found">Ticked: <b lang="es">{found.join(', ')}</b></p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn-dark !py-1.5 !text-sm" disabled={busy || found.length === 0} onClick={releaseFound} data-testid="release-found-go">Release {found.length || ''} to {name}</button>
            <button type="button" className="ctrl !py-1.5" onClick={() => { setFound([]); setQuery(''); setSearching(false); }}>Cancel</button>
          </div>
        </div>
      )}
      {stepped && open && (
        <div className="mt-3 grid gap-3" data-testid="release-blocks">
          {CEFR_LEVELS.map((l) => {
            const blocks = CONTENT_BLOCKS.filter((b) => b.level === l);
            if (!blocks.length) return null;
            return (
              <div key={l}>
                <p className="mb-1.5 text-xs font-bold text-ink-mute">{l}</p>
                <div className="flex flex-wrap gap-1.5">
                  {blocks.map((b) => {
                    const on = unlocked.includes(b.id);
                    return (
                      <span key={b.id} className={`inline-flex items-center overflow-hidden rounded-full text-xs font-medium ${on ? 'bg-ink text-cream' : 'bg-white text-ink-soft ring-1 ring-ink/15'}`}>
                        <button type="button" className="py-1.5 pl-3 pr-1.5" aria-pressed={on} disabled={busy} onClick={() => toggle(b)} data-testid={`block-${b.id}`}>
                          {on ? '✓ ' : ''}{b.kind === 'verbs' ? b.title.replace(`${l} `, '') : `Words: ${b.title}`} <span className="opacity-60">({b.kind === 'verbs' && !on && outOf(b) ? `${outOf(b)}/${b.items.length}` : b.items.length})</span>
                        </button>
                        {b.kind === 'verbs' && !on && <button type="button" className="py-1.5 pl-1 pr-1 text-[11px] font-bold opacity-80 hover:opacity-100" onClick={() => startChoosing(b)} data-testid={`pick-${b.id}`}>pick</button>}
                        <button type="button" className="py-1.5 pl-1 pr-2.5 opacity-70 hover:opacity-100" aria-label={`Show what is in ${b.title}`} aria-expanded={peek === b.id} onClick={() => setPeek(peek === b.id ? null : b.id)}><Icon name="eye" size={13} /></button>
                      </span>
                    );
                  })}
                </div>
                {blocks.filter((b) => b.id === peek).map((b) => <p key={b.id} className="mt-2 rounded-xl bg-white p-2.5 text-xs text-ink-soft" lang="es" data-testid="block-peek"><b>{b.title}:</b> {label(b)}</p>)}
              </div>
            );
          })}
          <p className="text-xs text-ink-mute">Tap a block to release all of it or lock it again, or “pick” to choose its verbs one by one. Words already in {name}’s deck stay there if you lock a pack; locking only stops new ones being added.</p>
        </div>
      )}
    </div>
  );
}

const fold = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
/**
 * Verbs in the bank that match what the teacher typed: the infinitive (from its start, then anywhere), a conjugated
 * form ("tengo" finds tener), or the English meaning ("to go" finds ir). Most frequent first, up to 30.
 */
export function searchVerbs(query: string): string[] {
  const q = fold(query); if (q.length < 2) return [];
  const byForm = new Set((formIndex().get(query.trim().toLowerCase()) ?? []).map((h) => h.inf));
  const score = (v: (typeof VERBS)[number]) => {
    const inf = fold(v.inf);
    if (inf === q || byForm.has(v.inf)) return 0;
    if (inf.startsWith(q)) return 1;
    if (inf.includes(q)) return 2;
    const en = fold(v.en);
    if (new RegExp(`(^|[^a-z])(to )?${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(en)) return 3;
    return 9;
  };
  return VERBS.map((v) => ({ v, s: score(v) })).filter((x) => x.s < 9).sort((a, b) => a.s - b.s || a.v.frequencyRank - b.v.frequencyRank).slice(0, 30).map((x) => x.v.inf);
}
