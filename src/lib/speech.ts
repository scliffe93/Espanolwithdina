import type { Region } from '../types';
import { logIssue } from './diagnostics';
import { captureEnd, captureStart, GESTURE_EVENTS, inGesture, preparePlayback } from './audioSession';

// Browser speech synthesis (free, on-device or OS-provided voices).
// Voice quality and availability vary by browser and operating system.

type Listener = (speaking: boolean) => void;
const listeners = new Set<Listener>();
let speakingNow = false;
let voicesCache: SpeechSynthesisVoice[] = [];

export const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

function setSpeaking(v: boolean) {
  speakingNow = v;
  listeners.forEach((l) => l(v));
}

export function onSpeakingChange(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function isSpeaking(): boolean {
  return speakingNow;
}

function loadVoices(): SpeechSynthesisVoice[] {
  if (!ttsSupported) return [];
  const v = window.speechSynthesis.getVoices();
  if (v.length) voicesCache = v;
  return voicesCache;
}

if (ttsSupported) {
  loadVoices();
  window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
}

/** Picks the best Spanish voice for the region, preferring higher-quality voices. */
const VOICE_PREFERENCE: Record<Region, string[]> = {
  spain: ['es-es'],
  mexico: ['es-mx', 'es-us', 'es-419'],
  argentina: ['es-ar', 'es-uy', 'es-419', 'es-us', 'es-mx'],
  colombia: ['es-co', 'es-419', 'es-us', 'es-mx'],
};

/** Higher = more natural / better match. Online "natural" voices beat the robotic defaults. */
function voiceScore(v: SpeechSynthesisVoice, order: string[]): number {
  const lang = v.lang.toLowerCase().replace('_', '-');
  const idx = order.indexOf(lang);
  let s = idx >= 0 ? 20 - idx * 3 : lang.startsWith('es') ? 2 : 0;
  const n = v.name.toLowerCase();
  if (/natural|neural|premium|enhanced|siri/.test(n)) s += 8;
  if (/google/.test(n)) s += 6;
  if (/mónica|monica|paulina|jorge|juan|diego|lucía|lucia|elvira|alvaro|dalia|abril|elena|sabina|laura|pablo|helena/.test(n)) s += 3;
  if (/espeak|compact|novelty|bad news|zarvox|whisper|bubbles|cellos|trinoids|good news|jester|organ|superstar|wobble/.test(n)) s -= 15;
  if (v.localService && !/google/.test(n)) s += 1;
  return s;
}

/** Picks the best Spanish voice for the region (or the learner's chosen voice). */
export function pickVoice(region: Region): SpeechSynthesisVoice | undefined {
  const voices = loadVoices();
  if (preferredVoiceURI) {
    const chosen = voices.find((v) => v.voiceURI === preferredVoiceURI || v.name === preferredVoiceURI);
    if (chosen) return chosen;
  }
  const order = VOICE_PREFERENCE[region] ?? ['es-es'];
  return voices.filter((v) => v.lang.toLowerCase().startsWith('es')).sort((a, b) => voiceScore(b, order) - voiceScore(a, order))[0];
}

let preferredVoiceURI: string | null = null;
/** Set from settings: a voice the learner chose in the voice picker. */
export function setPreferredVoice(uri: string | null) {
  preferredVoiceURI = uri;
}

/** All Spanish voices on this device, best first (for the settings picker). */
export function spanishVoices(region: Region = 'spain'): SpeechSynthesisVoice[] {
  const order = VOICE_PREFERENCE[region] ?? ['es-es'];
  return loadVoices().filter((v) => v.lang.toLowerCase().startsWith('es')).sort((a, b) => voiceScore(b, order) - voiceScore(a, order));
}

// Browsers refuse to speak until the page has received a tap or key press, and
// iOS requires speak() to be called inside that gesture. We remember whether a
// gesture has happened, "unlock" the engine on the first one, and replay the
// line that was waiting (e.g. a character's opening line) at that moment.
// On touch screens the gesture is the END of a tap (touchend / pointerup / click):
// a line started on touchstart or pointerdown is silently dropped by iOS.
let interacted = false;
let pendingAuto: { text: string; opts: SpeakOptions } | null = null;
export function hasInteracted(): boolean {
  return interacted;
}
if (typeof window !== 'undefined') {
  const unlock = (e: Event) => {
    if (!inGesture(e)) return;
    interacted = true;
    GESTURE_EVENTS.forEach((ev) => window.removeEventListener(ev, unlock, true));
    if (ttsSupported) {
      try {
        preparePlayback();
        const synth = window.speechSynthesis;
        if (synth.paused) synth.resume();
        if (!synth.speaking && !pendingAuto) synth.speak(new SpeechSynthesisUtterance(' ')); // warms the engine (silent)
      } catch { /* ignore */ }
      if (pendingAuto) { const p = pendingAuto; pendingAuto = null; speak(p.text, p.opts); }
    }
  };
  GESTURE_EVENTS.forEach((ev) => window.addEventListener(ev, unlock, { capture: true, passive: true }));
}

export function hasSpanishVoice(): boolean {
  return loadVoices().some((v) => v.lang.toLowerCase().startsWith('es'));
}

export interface SpeakOptions {
  region: Region;
  rate?: number;
  onBoundary?: (charIndex: number) => void;
  lang?: string;
  /** The app started this (not a tap). Before the first user gesture it is held and played on that gesture. */
  auto?: boolean;
}

// Keep live utterances referenced: Chrome can garbage-collect an utterance
// mid-sentence, which silently cuts speech off and never fires onend.
const live = new Set<SpeechSynthesisUtterance>();
let generation = 0;
const isAndroid = typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);
const isChromeDesktop = typeof navigator !== 'undefined' && /chrome|chromium|edg\//i.test(navigator.userAgent) && !isAndroid;

/** Waits briefly for voices to load (they arrive asynchronously in Chrome/Safari). */
function voicesReady(timeout = 1200): Promise<void> {
  if (!ttsSupported || loadVoices().length) return Promise.resolve();
  return new Promise((res) => {
    const done = () => { window.speechSynthesis.removeEventListener?.('voiceschanged', done); res(); };
    window.speechSynthesis.addEventListener?.('voiceschanged', done);
    setTimeout(done, timeout);
  });
}

/** Splits long text at sentence/clause boundaries — long utterances get cut off in some engines. */
export function chunkText(text: string, max = 180): string[] {
  const t = text.trim();
  if (t.length <= max) return [t];
  const parts = t.match(/[^.!?¡¿;:]+[.!?;:]*|[¡¿][^.!?]+[.!?]*/g) ?? [t];
  const out: string[] = [];
  let cur = '';
  for (const p of parts.map((x) => x.trim()).filter(Boolean)) {
    if ((cur + ' ' + p).trim().length > max && cur) { out.push(cur); cur = p; }
    else cur = (cur + ' ' + p).trim();
  }
  if (cur) out.push(cur);
  return out;
}

function speakOne(text: string, opts: SpeakOptions, voice: SpeechSynthesisVoice | undefined, gen: number, attempt = 0): Promise<void> {
  const synth = window.speechSynthesis;
  return new Promise((resolve) => {
    if (gen !== generation) return resolve();
    const u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.lang = opts.lang ?? voice?.lang ?? regionLang(opts.region);
    u.rate = opts.rate ?? 0.95;
    u.pitch = 1;
    live.add(u);
    let finished = false;
    let started = false;
    let keepAlive: number | undefined;
    let safety: number | undefined; // declared first: some engines fire onerror synchronously
    let watchdog: number | undefined;
    const done = () => {
      if (finished) return;
      finished = true;
      window.clearInterval(keepAlive);
      window.clearTimeout(safety);
      window.clearTimeout(watchdog);
      live.delete(u);
      resolve();
    };
    u.onstart = () => { started = true; setSpeaking(true); };
    u.onend = done;
    u.onerror = (e) => {
      const why = (e as SpeechSynthesisErrorEvent).error;
      // "interrupted" and "canceled" are us moving on to the next line, not a fault.
      if (why && why !== 'interrupted' && why !== 'canceled' && gen === generation) logIssue('voice', `The voice could not play (${why})`, `voice: ${voice?.name ?? 'default'} · ${u.lang}`);
      done();
    };
    if (opts.onBoundary) u.onboundary = (e) => opts.onBoundary!(e.charIndex);
    if (synth.paused) synth.resume(); // Safari can be left paused after interruptions
    try { synth.speak(u); } catch { return done(); }
    // Desktop Chrome stops long utterances after ~15 s unless nudged.
    if (isChromeDesktop) keepAlive = window.setInterval(() => { if (synth.speaking && !synth.paused) { synth.pause(); synth.resume(); } }, 10_000);
    // Some engines silently drop a line (often the one queued straight after another was stopped). If nothing has
    // started after a moment, clear the queue and say it once more instead of leaving a silence.
    watchdog = window.setTimeout(() => {
      if (started || finished || gen !== generation) return;
      if (synth.speaking || synth.pending) return; // it is playing or queued; never interrupt a line that may be sounding
      finished = true;
      window.clearInterval(keepAlive);
      window.clearTimeout(safety);
      live.delete(u);
      u.onend = null; u.onerror = null;
      try { synth.cancel(); if (synth.paused) synth.resume(); } catch { /* ignore */ }
      if (attempt === 0) window.setTimeout(() => { void speakOne(text, opts, voice, gen, 1).then(resolve); }, 120);
      else { logIssue('voice', 'The voice did not start', `voice: ${voice?.name ?? 'default'} · ${u.lang} · Spanish voices on this device: ${spanishVoices(opts.region).length}`); resolve(); }
    }, 1400);
    // Safety net: resolve even if the engine never fires onstart/onend (estimated duration + margin).
    const est = Math.max(3500, (text.length * 85) / (u.rate || 1) + 2500);
    safety = window.setTimeout(function check() {
      if (synth.speaking && gen === generation) { safety = window.setTimeout(check, 1500); return; }
      done();
    }, est);
  });
}

/** Speaks text; resolves when finished (or immediately if unsupported). Never hangs. */
export function speak(text: string, opts: SpeakOptions): Promise<void> {
  if (!ttsSupported || !text.trim()) return Promise.resolve();
  const synth = window.speechSynthesis;
  const gen = ++generation;
  if (!interacted && opts.auto) {
    // Browsers won't play this yet; keep the latest automatic line for the first tap.
    pendingAuto = { text, opts };
    return Promise.resolve();
  }
  pendingAuto = null;
  preparePlayback();
  const wasBusy = synth.speaking || synth.pending;
  // Only clear the queue when something is in it: on some phones a cancel() right before speak() swallows the new line.
  if (wasBusy) synth.cancel();
  const voicesLoaded = loadVoices().length > 0;
  const isApple = /iphone|ipad|ipod|macintosh/i.test(navigator.userAgent);
  // Start synchronously whenever we can: iOS only honours speak() inside the tap that triggered it.
  // Chrome (desktop and Android) drops a line queued in the same instant as a cancel(), so it gets a short pause.
  const needDelay = wasBusy && (isChromeDesktop || isAndroid) && !isApple;
  const run = async () => {
    if (needDelay) await new Promise((r) => setTimeout(r, 90));
    if (!voicesLoaded) await voicesReady();
    if (gen !== generation) return;
    const voice = opts.lang ? undefined : pickVoice(opts.region);
    try {
      for (const chunk of chunkText(text)) {
        if (gen !== generation) break;
        await speakOne(chunk, opts, voice, gen);
      }
    } finally {
      if (gen === generation) setSpeaking(false);
    }
  };
  if (!needDelay && (voicesLoaded || !opts.auto)) {
    // Fast path: the first utterance is queued before this function returns (keeps the gesture context).
    // If the device has not listed its voices yet, speak now in the region's language rather than wait:
    // waiting would lose the tap, and iOS would then stay silent.
    const voice = opts.lang || !voicesLoaded ? undefined : pickVoice(opts.region);
    const chunks = chunkText(text);
    const first = speakOne(chunks[0], opts, voice, gen);
    return (async () => {
      try {
        await first;
        for (const chunk of chunks.slice(1)) {
          if (gen !== generation) break;
          await speakOne(chunk, opts, voice, gen);
        }
      } finally {
        if (gen === generation) setSpeaking(false);
      }
    })();
  }
  return run();
}

/** Some text in Spanish and some in English (an instruction, then the question). */
export interface SpeechPart { text: string; lang: 'es' | 'en' }

/**
 * Reads parts one after another: Spanish in the learner's voice, English in the device's English voice.
 * Stops as soon as anything else speaks or the voice is stopped.
 */
export async function speakParts(parts: SpeechPart[], opts: SpeakOptions): Promise<void> {
  if (opts.auto && !interacted) return; // nothing may play before the first tap, and a held line would be only the last part
  for (const p of parts) {
    const text = p.lang === 'es' ? speakable(p.text) : p.text;
    if (!text.trim()) continue;
    const done = speak(text, p.lang === 'en' ? { ...opts, lang: 'en-GB', rate: Math.max(0.85, opts.rate ?? 0.95) } : opts);
    const mine = generation;
    await done;
    if (mine !== generation) return;
  }
}

/** A best guess at whether a piece of text is Spanish, for reading out text the app has not marked. */
export function looksSpanish(text: string): boolean {
  if (/[ñáéíóúü¿¡]/i.test(text)) return true;
  const words = text.toLowerCase().match(/[a-zñáéíóúü]+/g) ?? [];
  if (!words.length) return false;
  const es = words.filter((w) => SPANISH_WORDS.has(w)).length;
  const en = words.filter((w) => ENGLISH_WORDS.has(w)).length;
  return es > en;
}
const SPANISH_WORDS = new Set('el la los las un una de del que y en es son está están estoy soy eres somos yo tú él ella usted nosotros nosotras vosotros vosotras ellos ellas ustedes mi mis tu tus su sus por para con sin pero muy más hay se me te le lo nos al como cuando donde qué quién hola gracias sí no también ya bien mal tengo tiene tienen hace voy va vamos quiero puedo'.split(' '));
const ENGLISH_WORDS = new Set('the a an of to and in is are am was were be you your he she it we they i my his her our their this that with for on at as not do does did have has can will what which who how when where tap choose type the word answer sentence each form match pick write say listen read'.split(' '));

export function stopSpeaking() {
  generation++;
  if (ttsSupported) window.speechSynthesis.cancel();
  setSpeaking(false);
}

// ── Speech recognition (Chrome, Edge, Safari; not Firefox) ──────────

interface RecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string; confidence: number }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}

function recognitionCtor(): (new () => RecognitionLike) | undefined {
  if (typeof window === 'undefined') return undefined;
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition) as (new () => RecognitionLike) | undefined;
}

export const recognitionSupported = !!recognitionCtor();

export interface RecognitionHandle {
  stop(): void;
}

/**
 * Transcribes one utterance. Returns alternatives so callers can match
 * against expected answers. Note: in Chrome, audio is processed by the
 * browser vendor's speech service.
 */
export function recognize(
  lang: string,
  onResult: (alternatives: string[], isFinal: boolean) => void,
  onEnd: (error?: string) => void,
): RecognitionHandle | null {
  const Ctor = recognitionCtor();
  if (!Ctor) return null;
  const r = new Ctor();
  r.lang = lang;
  r.interimResults = true;
  r.maxAlternatives = 3;
  r.continuous = false;
  let err: string | undefined;
  r.onresult = (e) => {
    const res = e.results[e.results.length - 1];
    const alts = Array.from({ length: res.length }, (_, i) => res[i].transcript);
    onResult(alts, res.isFinal);
  };
  r.onerror = (e) => {
    err = e.error;
  };
  let open = true;
  const close = () => { if (open) { open = false; captureEnd(); } };
  r.onend = () => { close(); onEnd(err); };
  captureStart();
  try {
    r.start();
  } catch {
    close();
    return null;
  }
  return { stop: () => r.stop() };
}

/** Text for speech: resolves "o/a" display forms to a single spoken form. */
export function speakable(text: string): string {
  return text.replace(/(\w+)o\/a\b/g, '$1o').replace(/\s*\/\s*/g, ', ');
}

/** BCP-47 tag for recognition / synthesis in a variety. */
export function regionLang(region: Region): string {
  return { spain: 'es-ES', mexico: 'es-MX', argentina: 'es-AR', colombia: 'es-CO' }[region] ?? 'es-ES';
}
