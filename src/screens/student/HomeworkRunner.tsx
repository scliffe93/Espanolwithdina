import { motion } from 'motion/react';
import { ReadAloud, partsOf, useSupport } from '../../lib/support';
import { recognitionSupported, recognize, regionLang, stopSpeaking, type RecognitionHandle } from '../../lib/speech';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { DinaArt } from '../../components/Dina';
import { Icon } from '../../components/Icon';
import { Bar, Empty } from '../../components/ui';
import { playUrl, useRecorder } from '../../hooks/useRecorder';
import { usePlatform, usePlatformQuery } from '../../lib/platform/context';
import { describeActivity, homeworkRoute } from '../../lib/platform/homework';
import { fmtDateTime, relative } from '../../lib/platform/time';
import { HOMEWORK_KIND_LABEL, type Homework } from '../../lib/platform/types';
import { navigate } from '../../lib/router';
import { addSpeakingAttempt } from '../../lib/state';
import { mediaEnd, mediaStart, useStore } from '../../lib/store';
import { DemoChip, ErrorCard, HomeworkStatus, Loading } from './shared';
import { Marked } from './Marked';
import { MaterialRunner } from './MaterialRunner';
import { FileCard } from '../../components/Files';
import { WritingFeedback } from '../../components/WritingFeedback';

// ───────────────────────────────────────────────────────────────
// Homework runner — performs written and speaking homework in place.
// Other kinds launch the real activity (verb gym, chapter, game, review)
// with ?hw=<id>, which submits the result when the activity finishes.
// Drafts live in localStorage on this device; recordings in IndexedDB.
// ───────────────────────────────────────────────────────────────

interface Draft { text: string; seconds?: number; savedAt: number }
const draftKey = (id: string) => `lwd-hw-draft:${id}`;
function loadDraft(id: string): Draft | null {
  try {
    const raw = localStorage.getItem(draftKey(id));
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}
function saveDraft(id: string, d: Omit<Draft, 'savedAt'>): number {
  const savedAt = Date.now();
  try { localStorage.setItem(draftKey(id), JSON.stringify({ ...d, savedAt })); } catch { /* storage blocked: the draft only lives in memory */ }
  return savedAt;
}
function clearDraft(id: string) {
  try { localStorage.removeItem(draftKey(id)); } catch { /* ignore */ }
}

export const wordCount = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0);
const ACCENTS = ['á', 'é', 'í', 'ó', 'ú', 'ñ', 'ü', '¿', '¡'];

/** Toolbar that inserts Spanish characters at the caret of a textarea. */
export function AccentBar({ target, value, onChange, disabled }: { target: React.RefObject<HTMLTextAreaElement>; value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const insert = (ch: string) => {
    const el = target.current;
    const s = el?.selectionStart ?? value.length;
    const e = el?.selectionEnd ?? s;
    onChange(value.slice(0, s) + ch + value.slice(e));
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      el.setSelectionRange(s + ch.length, s + ch.length);
    });
  };
  return (
    <div className="flex flex-wrap gap-1.5" role="toolbar" aria-label="Insert Spanish characters">
      {ACCENTS.map((c) => <button key={c} type="button" lang="es" className="ctrl !px-3 font-semibold" onClick={() => insert(c)} aria-label={`Insert ${c}`} disabled={disabled}>{c}</button>)}
    </div>
  );
}

function Frame({ h, now, readOnly, studentName, children }: { h: Homework; now: number; readOnly: boolean; studentName?: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl" data-testid="homework-runner">
      <button className="ctrl mb-4" onClick={() => navigate(readOnly ? 'teach/homework' : 'student/homework')}><Icon name="arrowLeft" size={15} /> {readOnly ? 'Homework overview' : 'My homework'}</button>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow">{HOMEWORK_KIND_LABEL[h.activity.kind]}</p>
          <h1 className="mt-1 text-[28px] font-semibold leading-tight text-balance sm:text-[36px]">{h.activity.title}</h1>
          <p className="mt-1 text-ink-soft">{describeActivity(h.activity)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2"><DemoChip /><HomeworkStatus h={h} now={now} /></div>
      </div>
      <p className="mt-2 inline-flex items-center gap-1.5 text-sm text-ink-mute"><Icon name="clock" size={14} /> Due {relative(h.dueAt, now)} · {fmtDateTime(h.dueAt)}</p>
      {readOnly && <p className="mt-3 rounded-2xl bg-azul-50 px-4 py-3 text-sm text-ink-soft" data-testid="hw-preview-note"><Icon name="eye" size={14} className="mr-1 inline" /><b className="text-ink">Preview:</b> this is what {studentName || 'the student'} sees. You can try it yourself; nothing you do here is sent or saved.</p>}
      {children}
    </div>
  );
}

function PromptCard({ h }: { h: Homework }) {
  return (
    <section className="card mt-4 flex gap-4 p-5" aria-label="The task">
      <div className="hidden shrink-0 sm:block" aria-hidden><DinaArt size={72} expression="smile" /></div>
      <div className="min-w-0 flex-1">
        <p className="eyebrow">Dina asks</p>
        {h.activity.prompt && <p lang="es" className="mt-1 font-display text-xl font-semibold leading-snug sm:text-2xl">{h.activity.prompt}</p>}
        {h.instructions.trim() ? <p className="mt-2 text-sm text-ink-soft">{h.instructions}</p> : !h.activity.prompt && <p className="mt-1 text-sm text-ink-soft">No extra instructions — just do the activity below.</p>}
        <ReadAloud parts={[...(h.activity.prompt ? [{ text: h.activity.prompt, lang: 'es' as const }] : []), ...partsOf(h.instructions)]} className="mt-2" />
      </div>
    </section>
  );
}

function Previous({ h, now }: { h: Homework; now: number }) {
  const r = h.result;
  if (!r) return null;
  return (
    <section className="card mt-4 p-5" aria-label="Your previous submission">
      <p className="eyebrow">{h.status === 'reviewed' ? 'Reviewed by Dina' : 'Already submitted'} · {relative(r.completedAt, now)}</p>
      {r.summary && <p className="mt-1 text-sm font-medium">{r.summary}</p>}
      {r.text && !h.marking?.corrections?.length && <blockquote lang="es" className="mt-2 whitespace-pre-wrap rounded-2xl bg-cream-100 p-3 text-sm leading-relaxed">{r.text}</blockquote>}
      {h.feedback && (
        <div className="mt-3 rounded-2xl bg-olive-50 p-3 text-sm">
          <p className="eyebrow !text-olive">Dina’s feedback · {relative(h.feedback.at, now)}</p>
          <p className="mt-1 leading-relaxed">{h.feedback.body}</p>
        </div>
      )}
      <Marked h={h} />
      {h.status !== 'reviewed' && <p className="mt-2 text-xs text-ink-mute">Submitting again replaces this answer.</p>}
    </section>
  );
}

function Submitted({ h, summary }: { h: Homework; summary: string }) {
  const { backend } = usePlatform();
  return (
    <motion.section initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} className="card mt-4 flex flex-col items-center gap-3 p-8 text-center" role="status" data-testid="hw-submitted">
      <span className="grid h-14 w-14 place-items-center rounded-2xl bg-olive text-white" aria-hidden><Icon name="check" size={28} /></span>
      <h2 className="font-display text-2xl font-semibold">¡Muy bien! Homework submitted</h2>
      <p className="max-w-md text-ink-soft">{summary}. {backend?.kind === 'demo' ? 'It’s saved on this device — switch to Dina in the Demo menu to see it on her dashboard.' : 'Dina will see it on her dashboard and can leave feedback.'}</p>
      <div className="flex flex-wrap justify-center gap-2">
        <button className="btn-primary" onClick={() => navigate(`student/homework?done=${encodeURIComponent(h.id)}`)} data-testid="hw-back">Back to my homework</button>
        <button className="btn-ghost" onClick={() => navigate('student')}>My lessons</button>
      </div>
    </motion.section>
  );
}

function SubmitError({ error }: { error: string | null }) {
  return error ? <p role="alert" className="mt-3 rounded-xl bg-terracotta-50 px-3 py-2 text-sm text-terracotta-dark">{error}</p> : null;
}

// ── Written ─────────────────────────────────────────────────────

/**
 * Learning support "less typing": say a sentence and it is typed into the answer. The phone listens once per tap.
 * Shown only where the browser offers speech recognition.
 */
function DictateButton({ onText, disabled = false }: { onText: (text: string) => void; disabled?: boolean }) {
  const { state } = useStore();
  const [on, setOn] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const h = useRef<RecognitionHandle | null>(null);
  // False once the answer is being sent or the button has gone: anything heard after that is dropped, so it
  // cannot change an answer that has already gone, or bring back the saved draft.
  const live = useRef(true);
  useEffect(() => () => { live.current = false; h.current?.stop(); }, []);
  useEffect(() => { if (disabled) { live.current = false; h.current?.stop(); } }, [disabled]);
  if (!recognitionSupported) return null;
  const go = () => {
    if (on) { h.current?.stop(); return; }
    if (disabled) return;
    setNote(null);
    live.current = true;
    stopSpeaking(); // the microphone would hear the app reading aloud
    let best = '';
    h.current = recognize(regionLang(state.profile?.region ?? 'spain'), (alts, isFinal) => { best = alts[0] ?? best; if (isFinal) h.current?.stop(); }, (err) => {
      setOn(false); h.current = null;
      if (!live.current) return;
      if (best.trim()) { const t = best.trim(); onText(t.charAt(0).toUpperCase() + t.slice(1) + (/[.!?]$/.test(t) ? '' : '.')); }
      else setNote(err === 'not-allowed' || err === 'service-not-allowed' ? 'The microphone is blocked. Allow it for this site in your phone’s settings, or type instead.' : 'I did not catch that. Tap and try again.');
    });
    if (!h.current) { setNote('Speaking is not available in this browser. Type instead.'); return; }
    setOn(true);
  };
  return (
    <>
      <button type="button" className={`ctrl !px-3 ${on ? '!bg-terracotta !text-white' : ''}`} onClick={go} disabled={disabled && !on} aria-pressed={on} data-testid="hw-dictate"><Icon name="mic" size={16} /> {on ? 'Listening… tap to stop' : 'Say it'}</button>
      {note && <span className="w-full text-xs text-terracotta-dark">{note}</span>}
    </>
  );
}

function WrittenRunner({ h, now, readOnly }: { h: Homework; now: number; readOnly: boolean }) {
  const { support } = useSupport();
  const { backend, bump } = usePlatform();
  const [text, setText] = useState(() => loadDraft(h.id)?.text ?? h.result?.text ?? '');
  const [savedAt, setSavedAt] = useState<number | null>(() => loadDraft(h.id)?.savedAt ?? null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const words = wordCount(text);
  const target = h.activity.minWords ?? 0;

  const save = () => {
    setSavedAt(saveDraft(h.id, { text }));
    setDirty(false);
  };
  // Autosave a little after typing stops, so nothing is lost on a reload.
  useEffect(() => {
    if (!dirty || readOnly || done) return;
    const t = window.setTimeout(save, 1500);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, dirty, done]);

  const submit = async () => {
    if (!backend || !text.trim()) return;
    setBusy(true);
    setError(null);
    const summary = `${words} word${words === 1 ? '' : 's'}`;
    try {
      await backend.submitHomework(h.id, { completedAt: new Date().toISOString(), text: text.trim(), summary });
      clearDraft(h.id);
      bump();
      setDone(summary);
    } catch (e) {
      setError((e as Error).message || 'Couldn’t submit. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (done) return <Submitted h={h} summary={done} />;
  const learning = (h.activity.files ?? []).filter((f) => f.role === 'learning');
  const questions = (h.activity.files ?? []).filter((f) => f.role === 'questions');
  return (
    <>
      <PromptCard h={h} />
      {learning.length > 0 && (
        <section className="card mt-4 p-5" aria-label="Learning" data-testid="hw-learning-files">
          <p className="eyebrow">1 · Read this first</p>
          <h2 className="mt-1 font-semibold">The learning</h2>
          <p className="mt-1 text-sm text-ink-soft">{readOnly ? 'This also sits in the student’s learning bank.' : <>You can come back to this at any time in <button type="button" className="font-semibold text-azul underline-offset-2 hover:underline" onClick={() => navigate('student/learning')}>your learning bank</button>.</>}</p>
          <div className="mt-3 grid gap-2">{learning.map((f, i) => <FileCard key={f.id} file={f} defaultOpen={i === 0 && !h.result} />)}</div>
        </section>
      )}
      {questions.length > 0 && (
        <section className="card mt-4 p-5" aria-label="Questions" data-testid="hw-question-files">
          <p className="eyebrow">{learning.length ? '2 · ' : ''}Then answer</p>
          <h2 className="mt-1 font-semibold">The questions</h2>
          <p className="mt-1 text-sm text-ink-soft">Read the questions here and type your answers in the box below. Number them so Dina can follow.</p>
          <div className="mt-3 grid gap-2">{questions.map((f, i) => <FileCard key={f.id} file={f} defaultOpen={i === 0 && !learning.length} />)}</div>
        </section>
      )}
      <Previous h={h} now={now} />
      <section className="card mt-4 p-5" aria-label="Your answer">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="hw-text" className="font-semibold">Your answer, in Spanish</label>
          <span className="text-sm tabular-nums text-ink-mute" aria-live="polite" data-testid="hw-words">{words}{target ? ` / ${target}` : ''} words</span>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5"><AccentBar target={ref} value={text} onChange={(v) => { setText(v); setDirty(true); }} disabled={readOnly} />{support.lessTyping && !readOnly && <DictateButton disabled={busy} onText={(said) => { setText((cur) => (cur.trim() ? `${cur.replace(/\s+$/, '')} ${said}` : said)); setDirty(true); }} />}</div>
        <textarea id="hw-text" ref={ref} lang="es" className="input mt-3 min-h-[220px] resize-y leading-relaxed" value={text} onChange={(e) => { setText(e.target.value); setDirty(true); }} placeholder="Escribe aquí…" spellCheck disabled={readOnly} data-testid="hw-text" />
        {target > 0 && (
          <div className="mt-2">
            <Bar value={words / target} color={words >= target ? 'bg-olive' : 'bg-terracotta'} />
            <p className="mt-1 text-xs text-ink-mute">{words >= target ? `Dina’s target of ${target} words reached.` : `Dina asked for at least ${target} words — ${target - words} to go. You can still submit a shorter answer.`}</p>
          </div>
        )}
        {/* First comments from the AI helper, for the student only. They stay on this screen: nothing of them is saved or sent to Dina. */}
        {!readOnly && <WritingFeedback className="mt-4" text={text} prompt={h.activity.prompt} />}
        <SubmitError error={error} />
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button className="btn-primary" onClick={submit} disabled={busy || readOnly || !text.trim()} data-testid="hw-submit"><Icon name="send" size={16} /> {busy ? 'Submitting…' : h.result ? 'Submit again' : 'Submit to Dina'}</button>
          <button className="btn-ghost" onClick={save} disabled={readOnly || !text.trim()}><Icon name="edit" size={16} /> Save draft</button>
          <span className="text-xs text-ink-mute" aria-live="polite">{dirty ? 'Unsaved changes' : savedAt ? `Draft saved on this device ${relative(new Date(savedAt).toISOString(), now)}` : 'Drafts are kept only on this device.'}</span>
        </div>
      </section>
    </>
  );
}

// ── Speaking ────────────────────────────────────────────────────

function SpeakingRunner({ h, now, readOnly }: { h: Homework; now: number; readOnly: boolean }) {
  const { backend, bump } = usePlatform();
  const { update } = useStore();
  const recId = `hw-${h.id}`;
  const [note, setNote] = useState(() => loadDraft(h.id)?.text ?? h.result?.text ?? '');
  const [seconds, setSeconds] = useState(() => loadDraft(h.id)?.seconds ?? 0);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const rec = useRecorder(recId, { maxMs: 180_000, onSaved: () => update((s) => addSpeakingAttempt(s)) });
  const noteRef = useRef<HTMLTextAreaElement>(null);

  // Recording counts as active learning time (like "Let me try" in the chapters).
  const mediaOn = useRef(false);
  useEffect(() => {
    const live = rec.state === 'recording' || rec.state === 'requesting';
    if (live && !mediaOn.current) { mediaStart(); mediaOn.current = true; }
    if (!live && mediaOn.current) { mediaEnd(); mediaOn.current = false; }
  }, [rec.state]);
  useEffect(() => () => { if (mediaOn.current) mediaEnd(); }, []);

  // Length of a recording made earlier (when the browser reports it).
  useEffect(() => {
    if (!rec.url || seconds) return;
    const a = new Audio(rec.url);
    a.onloadedmetadata = () => { if (Number.isFinite(a.duration) && a.duration > 0) setSeconds(Math.round(a.duration)); };
  }, [rec.url, seconds]);

  useEffect(() => {
    if (readOnly) return;
    const t = window.setTimeout(() => saveDraft(h.id, { text: note, seconds }), 800);
    return () => window.clearTimeout(t);
  }, [note, seconds, h.id, readOnly]);

  const stop = () => {
    setSeconds(Math.max(1, Math.round(rec.elapsed / 1000)));
    rec.stop();
  };
  const play = async () => {
    if (!rec.url) return;
    setPlaying(true);
    mediaStart();
    await playUrl(rec.url);
    mediaEnd();
    setPlaying(false);
  };
  const submit = async () => {
    if (!backend || !rec.url) return;
    setBusy(true);
    setError(null);
    const summary = `Recording submitted (stays on this device)${seconds ? ` · ${seconds}s` : ''}`;
    try {
      await backend.submitHomework(h.id, { completedAt: new Date().toISOString(), recordingId: recId, text: note.trim() || undefined, summary });
      clearDraft(h.id);
      bump();
      setDone(summary);
    } catch (e) {
      setError((e as Error).message || 'Couldn’t submit. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (done) return <Submitted h={h} summary={done} />;
  const recording = rec.state === 'recording';
  return (
    <>
      <PromptCard h={h} />
      <Previous h={h} now={now} />
      <section className="card mt-4 p-5" aria-label="Your recording">
        <h2 className="font-semibold">Your recording</h2>
        <p className="mt-1 text-sm text-ink-soft">Read the task, think for a moment, then record yourself answering in Spanish. Up to 3 minutes.</p>
        {!rec.supported ? (
          <p className="mt-3 rounded-2xl bg-cream-100 px-4 py-3 text-sm text-ink-soft">Recording isn’t supported in this browser. Try Chrome, Edge or Safari, or write your answer in the note below.</p>
        ) : (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {recording ? (
              <button className="btn-primary !py-2.5" onClick={stop} data-testid="hw-stop">
                <span className="relative flex h-3 w-3" aria-hidden><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white/70" /><span className="relative inline-flex h-3 w-3 rounded-full bg-white" /></span>
                Stop ({Math.ceil(rec.elapsed / 1000)}s)
              </button>
            ) : (
              <button className="btn-primary !py-2.5" onClick={rec.start} disabled={rec.state === 'requesting' || readOnly} data-testid="hw-record"><Icon name="mic" size={18} /> {rec.state === 'requesting' ? 'Allow the microphone…' : rec.url ? 'Record again' : 'Record'}</button>
            )}
            {recording && (
              <div className="flex h-8 items-end gap-0.5" aria-hidden>
                {Array.from({ length: 12 }).map((_, i) => <span key={i} className="w-1 rounded-full bg-terracotta" style={{ height: `${8 + rec.level * 24 * (0.5 + Math.abs(Math.sin(i + rec.elapsed / 120)) / 2)}px` }} />)}
              </div>
            )}
            {rec.url && !recording && (
              <>
                <button className="ctrl" onClick={play} disabled={playing}><Icon name="play" size={16} /> {playing ? 'Playing…' : 'Play'}</button>
                {!readOnly && <button className="ctrl" onClick={() => { rec.remove(); setSeconds(0); }}><Icon name="trash" size={16} /> Delete</button>}
                <span className="inline-flex items-center gap-1 text-sm text-olive"><Icon name="check" size={14} /> {seconds ? `${seconds}s recorded` : 'Recording ready'}</span>
              </>
            )}
          </div>
        )}
        {rec.state === 'denied' && <p className="mt-2 text-sm text-terracotta-dark" role="alert">Microphone access was blocked. Allow it in your browser’s site settings to record.</p>}
        {rec.state === 'error' && <p className="mt-2 text-sm text-terracotta-dark" role="alert">Couldn’t start recording on this device.</p>}
        <p className="mt-3 flex items-start gap-2 rounded-2xl bg-cream-100 p-3 text-xs text-ink-soft"><Icon name="info" size={14} className="mt-0.5 shrink-0" /> Your recording stays on this device — it isn’t uploaded anywhere. In the demo, Dina can listen to it only by opening the app on this same device.</p>

        <label htmlFor="hw-note" className="mt-5 block font-semibold">Add a note for Dina <span className="font-normal text-ink-mute">(optional)</span></label>
        <div className="mt-2"><AccentBar target={noteRef} value={note} onChange={setNote} disabled={readOnly} /></div>
        <textarea id="hw-note" ref={noteRef} lang="es" className="input mt-2 min-h-[90px] resize-y" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Por ejemplo: una frase que no sabía cómo decir…" disabled={readOnly} />
        <SubmitError error={error} />
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button className="btn-primary" onClick={submit} disabled={busy || readOnly || !rec.url || recording} data-testid="hw-submit"><Icon name="send" size={16} /> {busy ? 'Submitting…' : h.result ? 'Submit again' : 'Submit to Dina'}</button>
          {!rec.url && <span className="text-xs text-ink-mute">Record your answer first.</span>}
        </div>
      </section>
    </>
  );
}

// ── Everything else launches the real activity ──────────────────

/** The activity's own page without the homework link, so the teacher can try it without anything being handed in. */
export function previewRoute(h: Homework): string {
  const [path, q = ''] = homeworkRoute(h).split('?');
  const params = new URLSearchParams(q);
  params.delete('hw');
  params.set('preview', '1');
  return `${path}?${params.toString()}`;
}

function ActivityRunner({ h, now, readOnly }: { h: Homework; now: number; readOnly: boolean }) {
  if (readOnly) {
    return (
      <>
        <PromptCard h={h} />
        <Previous h={h} now={now} />
        <section className="card mt-4 p-5">
          <p className="text-ink-soft">The student does this inside the app: <b className="text-ink">{describeActivity(h.activity)}</b>. Their result comes back to you when they finish.</p>
          <button className="btn-primary mt-4" onClick={() => navigate(previewRoute(h))} data-testid={`hw-try-${h.id}`}><Icon name="play" size={18} filled /> Try it as the student</button>
        </section>
      </>
    );
  }
  return (
    <>
      <PromptCard h={h} />
      <Previous h={h} now={now} />
      <section className="card mt-4 p-5">
        <p className="text-ink-soft">This homework is done inside the app — <b className="text-ink">{describeActivity(h.activity)}</b>. When you finish, your result goes to Dina automatically and you’re brought back here.</p>
        <button className="btn-primary mt-4" onClick={() => navigate(homeworkRoute(h))} data-testid={`hw-start-${h.id}`}><Icon name="play" size={18} filled /> {h.result ? 'Do it again' : 'Start'}</button>
      </section>
    </>
  );
}

export function HomeworkRunner({ id }: { id: string }) {
  const { me } = usePlatform();
  const { data, loading, error, reload } = usePlatformQuery((b) => b.homework(), [id]);
  const people = usePlatformQuery((b) => b.people(), []);
  const now = Date.now();
  const h = data?.find((x) => x.id === id);
  const readOnly = me?.role === 'teacher' || me?.role === 'admin';

  if (error) return <div className="mx-auto max-w-3xl"><ErrorCard error={error} retry={reload} /></div>;
  if (loading && !data) return <div className="mx-auto max-w-3xl"><Loading what="your homework" /></div>;
  if (!h) {
    return (
      <div className="mx-auto max-w-3xl">
        <Empty icon="book" title="We couldn’t find that homework" body="It may have been removed by Dina, or the link is out of date." action={<button className="btn-primary" onClick={() => navigate(readOnly ? 'teach/homework' : 'student/homework')}>{readOnly ? 'Homework overview' : 'Back to my homework'}</button>} />
      </div>
    );
  }
  const kind = h.activity.kind;
  return (
    <Frame h={h} now={now} readOnly={readOnly} studentName={people.data?.find((p) => p.id === h.studentId)?.firstName}>
      {kind === 'written' ? <WrittenRunner key={h.id} h={h} now={now} readOnly={readOnly} /> : kind === 'speaking' ? <SpeakingRunner key={h.id} h={h} now={now} readOnly={readOnly} /> : kind === 'material' ? <MaterialRunner key={h.id} h={h} now={now} readOnly={readOnly} /> : <ActivityRunner h={h} now={now} readOnly={readOnly} />}
    </Frame>
  );
}
