import { navigate } from '../../lib/router';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/ui';
import { CITY_THEMES } from '../../data/cityThemes';
import { SCENES, scenesForCity, type CityId, type Scene } from '../../data/story';
import { TENSES, TENSE_BY_ID, VERBS, VERB_BY_INF, hasTense, type Tense } from '../../data/verbs';
import { usePlatform, usePlatformQuery, type AppState } from '../../lib/platform/context';
import { levelIdx } from '../../lib/platform/level';
import { HOMEWORK_TEMPLATES, describeActivity } from '../../lib/platform/homework';
import { fmtDateTime, zoneLabel, zonedToUtcIso } from '../../lib/platform/time';
import { HOMEWORK_KIND_LABEL, type Homework, type HomeworkActivity, type Person } from '../../lib/platform/types';
import { useStore } from '../../lib/store';
import { shiftDate, todayIn } from './calendarMath';
import { ErrorText, Field, StudentPicker, ZoneSelect, nameOf, useAction } from './shared';
import { MaterialBuilder } from './MaterialBuilder';
import { VOCAB_PACKS } from '../../data/vocabPacks';
import type { MaterialSet } from '../../lib/material';
import { FilePicker } from '../../components/Files';
import { AiWorksheet, StudentPreview, firstUnanswered, toMaterialItems, useAiReader } from './AiWorksheet';
import { cleanOptions } from '../../../supabase/functions/_shared/worksheet';
import { extractText, pdfPageCount, sourceKindOf } from '../../lib/extractText';
import type { WorksheetDraft } from '../../../supabase/functions/_shared/worksheet';
import { fileTitle } from '../../lib/platform/backend';
import type { FileRef } from '../../lib/platform/types';

type VocabVia = 'review' | 'swipe' | 'serestar' | 'order' | 'metro';
const VOCAB_VIA: { value: VocabVia; label: string }[] = [
  { value: 'review', label: 'Memory review' },
  { value: 'swipe', label: '¿Sí o no? game' },
  { value: 'serestar', label: 'Ser o Estar game' },
  { value: 'order', label: 'Order Up! game' },
  { value: 'metro', label: 'Metro Rush game' },
];

/**
 * Assign homework. It starts with one choice: the teacher's own homework (her PDFs or photos: explanations to learn
 * from, kept in the student's learning bank, and the questions to answer) or one of the app's activities from the list.
 */
export function HomeworkAssignForm({ open, onClose, people, progress, initialStudentIds, viewZone, onAssigned }: {
  open: boolean;
  onClose: () => void;
  people: Person[];
  progress: Record<string, AppState | null>;
  initialStudentIds?: string[];
  viewZone: string;
  onAssigned?: (items: Homework[]) => void;
}) {
  const { backend } = usePlatform();
  const { notify } = useStore();
  const { run, busy, error, setError } = useAction();
  const [studentIds, setStudentIds] = useState<string[]>([]);
  // After sending: what was sent, with a preview of each.
  const [sent, setSent] = useState<Homework[] | null>(null);
  const close = () => { setSent(null); onClose(); };
  const [tpl, setTpl] = useState(0);
  const [verbs, setVerbs] = useState<string[]>([]);
  const [verbQuery, setVerbQuery] = useState('');
  const [tense, setTense] = useState<Tense>('present');
  const [sceneId, setSceneId] = useState('');
  const [vocabVia, setVocabVia] = useState<VocabVia>('review');
  const [prompt, setPrompt] = useState('');
  const [minWords, setMinWords] = useState(40);
  const [title, setTitle] = useState('');
  const [titleTouched, setTitleTouched] = useState(false);
  const [instructions, setInstructions] = useState('');
  const [dueZone, setDueZone] = useState(viewZone);
  const [dueDate, setDueDate] = useState('');
  const [dueTime, setDueTime] = useState('20:00');
  const [material, setMaterial] = useState<MaterialSet | null>(null);
  const [packId, setPackId] = useState(VOCAB_PACKS[0].id);
  const [mode, setMode] = useState<'own' | 'list' | null>(null);
  const [learning, setLearning] = useState<FileRef[]>([]);
  const [questions, setQuestions] = useState<FileRef[]>([]);
  const [uploading, setUploading] = useState(0);
  const [draft, setDraft] = useState<WorksheetDraft | null>(null);
  const [useExercises, setUseExercises] = useState(false);
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [pages, setPages] = useState<Record<string, number>>({});
  const [showPreview, setShowPreview] = useState(false);
  const [listQuery, setListQuery] = useState('');
  const own = mode === 'own';
  // Word and text files are read here, on this device, so the AI reader can be given their words.
  const keepText = (ref: FileRef, file: File) => {
    const kind = sourceKindOf(file);
    // A PDF's pages are counted here: the AI reader leaves a long one out, because it is charged by the page.
    if (kind === 'pdf') { pdfPageCount(file).then((n) => setPages((p) => ({ ...p, [ref.id]: n }))); return; }
    if (kind !== 'docx' && kind !== 'txt') return;
    extractText(file, { layout: true }).then((r) => setTexts((t) => ({ ...t, [ref.id]: r.text })), () => setTexts((t) => ({ ...t, [ref.id]: '' })));
  };
  // A new read has come back. It fills the title and the instructions unless she has written her own (also while it
  // was reading), and only on the own-homework side: a read that lands after she has moved to the list changes nothing there.
  const titleByAi = useRef(false); // a title she typed herself is never replaced
  const [giveOriginal, setGiveOriginal] = useState(true);
  const ai = useAiReader((d) => {
    setDraft(d);
    setUseExercises(d.items.length > 0);
    if (mode !== 'own') return;
    if (d.title && (!titleTouched || titleByAi.current)) { setTitle(d.title); setTitleTouched(true); titleByAi.current = true; }
    if (d.instructions) setInstructions((cur) => (cur.trim() ? cur : d.instructions));
  });
  const exercises = own && useExercises && draft && draft.items.length ? draft.items : null;
  const track = (b: boolean) => setUploading((n) => Math.max(0, n + (b ? 1 : -1)));

  useEffect(() => {
    if (!open) return;
    setError(null);
    setStudentIds(initialStudentIds?.length ? initialStudentIds : people.map((p) => p.id).slice(0, 1));
    setTpl(0);
    setVerbs([]);
    setVerbQuery('');
    setTense('present');
    setSceneId('');
    setVocabVia('review');
    setPrompt('');
    setMinWords(40);
    setTitle('');
    setTitleTouched(false);
    setInstructions('');
    setDueZone(viewZone);
    setDueDate(shiftDate(todayIn(viewZone), 3));
    setDueTime('20:00');
    setMaterial(null);
    setMode(null);
    setLearning([]);
    setQuestions([]);
    setUploading(0);
    setDraft(null);
    titleByAi.current = false;
    ai.reset();
    setGiveOriginal(true);
    setUseExercises(false);
    setTexts({});
    setPages({});
    setShowPreview(false);
    setListQuery('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const template = HOMEWORK_TEMPLATES[tpl];
  const kind = template.kind;
  const wantsPack = template.label.includes('word pack');
  const wantsVerbs = kind === 'verbs' || (kind === 'listening' && template.label.includes('Metro'));
  const wantsPrompt = kind === 'speaking' || kind === 'written';

  // Story chapters: the selected students' cities (fall back to every chapter).
  const sceneGroups = useMemo(() => {
    const cities = [...new Set(studentIds.map((id) => progress[id]?.profile?.city).filter((c): c is CityId => !!c))];
    return cities.length ? cities.map((c) => ({ label: CITY_THEMES[c].name, scenes: scenesForCity(c) })) : [{ label: 'All chapters', scenes: SCENES }];
  }, [studentIds, progress]);
  const sceneOptions = useMemo(() => sceneGroups.flatMap((g) => g.scenes), [sceneGroups]);
  const effectiveScene = sceneOptions.some((s) => s.id === sceneId) ? sceneId : (sceneOptions[0]?.id ?? '');

  // Own homework: there is work to hand in when there are questions or a typed task; with explanations only, nothing is due.
  const hasWork = questions.length > 0 || !!prompt.trim() || !!exercises;
  const activity: HomeworkActivity = useMemo(() => {
    if (own) {
      const first = questions[0] ?? learning[0];
      const allFiles = [...learning.map((f) => ({ ...f, role: 'learning' as const })), ...questions.map((f) => ({ ...f, role: 'questions' as const }))];
      const name = titleTouched && title.trim() ? title.trim() : first ? fileTitle(first.name) : 'Homework';
      // Exercises the AI drew out and she checked: done one at a time in the app and marked there.
      // The explanation always goes with them; her original file of questions only if she leaves that ticked.
      if (exercises) return { kind: 'material', title: name, material: { title: name, excerpt: prompt.trim(), source: 'paste', words: 0, items: toMaterialItems(exercises) }, files: giveOriginal ? allFiles : allFiles.filter((f) => f.role === 'learning') };
      return { kind: 'written', title: titleTouched && title.trim() ? title.trim() : first ? fileTitle(first.name) : 'Homework', ...(prompt.trim() ? { prompt: prompt.trim() } : {}), files: [...learning.map((f) => ({ ...f, role: 'learning' as const })), ...questions.map((f) => ({ ...f, role: 'questions' as const }))] };
    }
    // A verb drill leaves out a verb that has no form in its tense (estar has no present progressive).
    const drill = kind === 'verbs' ? verbs.filter((v) => !VERB_BY_INF[v] || hasTense(VERB_BY_INF[v], tense)) : verbs;
    let a = template.build({
      pack: packId,
      verbs: drill.length ? drill : undefined,
      sceneId: kind === 'story' ? effectiveScene || undefined : undefined,
      prompt: prompt.trim() || undefined,
      title: titleTouched && title.trim() ? title.trim() : undefined,
    });
    if (a.kind === 'verbs') a = { ...a, tense };
    if (a.kind === 'written') a = { ...a, minWords: minWords > 0 ? minWords : undefined };
    if (a.kind === 'vocabulary' && vocabVia !== 'review') a = { ...a, review: undefined, game: vocabVia };
    if (a.kind === 'material' && material) a = { ...a, material, title: titleTouched && title.trim() ? title.trim() : `From “${material.title}”` };
    return a;
  }, [own, exercises, giveOriginal, learning, questions, template, kind, verbs, effectiveScene, prompt, title, titleTouched, tense, minWords, vocabVia, material, packId]);

  const dueAt = useMemo(() => {
    if (!dueDate || !dueTime) return '';
    try {
      return zonedToUtcIso(dueDate, dueTime, dueZone);
    } catch {
      return '';
    }
  }, [dueDate, dueTime, dueZone]);

  // Level ceilings of the chosen students: a tense above one is allowed (the teacher chose it) but flagged.
  const settings = usePlatformQuery(async (b) => Object.fromEntries(await Promise.all(people.map(async (p) => [p.id, await b.studentSettings(p.id).catch(() => null)]))), [people.map((p) => p.id).join(',')]);
  const aboveCeiling = !own && kind === 'verbs' ? studentIds.filter((id) => { const m = settings.data?.[id]?.maxLevel; return !!m && levelIdx(TENSES.find((t) => t.id === tense)!.minLevel) > levelIdx(m); }) : [];

  const q = verbQuery.trim().toLowerCase();
  const leftOut = kind === 'verbs' ? verbs.filter((v) => VERB_BY_INF[v] && !hasTense(VERB_BY_INF[v], tense)) : [];
  const verbMatches = useMemo(() => VERBS.filter((v) => !verbs.includes(v.inf) && (!q || v.inf.includes(q) || v.en.toLowerCase().includes(q))).slice(0, q ? 16 : 10), [q, verbs]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!backend) return;
    if (!studentIds.length) return setError('Choose at least one student.');
    if (uploading) return setError('Wait for the upload to finish.');
    if (own && !hasWork) {
      // Explanations only: they go straight to the learning bank, with nothing to hand in.
      if (!learning.length) return setError('Upload a file or type the task first.');
      const shared = await run(() => backend.shareResources({ studentIds, files: learning }), people, dueZone);
      if (shared) {
        notify('Added to the learning bank', `${learning.length} file${learning.length === 1 ? '' : 's'} · ${studentIds.map((id) => nameOf(people, id)).join(' & ')}`);
        onClose();
      }
      return;
    }
    if (exercises) {
      const bad = exercises.findIndex((it) => !it.prompt.trim() || (it.kind === 'gap' && !/_{2,}/.test(it.prompt)) || (it.kind === 'choice' && cleanOptions(it.options).length < 2)) + 1;
      if (bad) return setError(`Question ${bad} is not finished: it needs its text${exercises[bad - 1].kind === 'gap' ? ' with ___ where the answer goes' : exercises[bad - 1].kind === 'choice' ? ' and at least two different options' : ''}.`);
      const n = firstUnanswered(exercises);
      if (n) return setError(exercises[n - 1].kind === 'choice' ? `Question ${n}: choose the right answer from its options.` : `Question ${n} has no answer yet. Add it, or change it to an open question.`);
      if (ai.busy) return setError('The AI reader is still reading. Wait for it to finish.');
    }
    if (!activity.title.trim()) return setError('Give the homework a title.');
    if (!own && kind === 'story' && !activity.sceneId) return setError('Choose a story chapter.');
    if (!own && wantsPrompt && !activity.prompt?.trim()) return setError('Write the prompt the student should answer.');
    if (!own && kind === 'material' && !activity.material?.items.length) return setError('Read a document or paste text and build at least one exercise first.');
    if (!dueAt) return setError('Choose a deadline.');
    if (new Date(dueAt).getTime() < Date.now()) return setError('The deadline is in the past — pick a later date or time.');
    const items = await run(async () => {
      const made = await backend.assignHomework({ studentIds, activity, instructions: instructions.trim(), dueAt });
      if (own && learning.length) await backend.shareResources({ studentIds, files: learning });
      return made;
    }, people, dueZone);
    if (items) {
      notify('Homework assigned', `${activity.title} · ${items.map((h) => nameOf(people, h.studentId)).join(' & ')}`);
      onAssigned?.(items);
      setSent(items);
    }
  };

  const sceneDoneBy = (s: Scene) => studentIds.filter((id) => progress[id]?.story.completedScenes.includes(s.id)).map((id) => nameOf(people, id));

  return (
    <Sheet open={open} onClose={close} title={sent ? 'Homework sent' : 'Assign homework'} wide>
      {sent ? (
        <div className="grid gap-3" data-testid="hw-sent">
          <p className="rounded-2xl bg-olive-50 px-4 py-3"><Icon name="check" size={16} className="mr-1 inline text-olive" /><b>{sent[0]?.activity.title}</b> has gone to {sent.map((h) => nameOf(people, h.studentId)).join(' & ')}.</p>
          <p className="text-sm text-ink-soft">See exactly what they will see. You can try it yourself: nothing you do in the preview is sent.</p>
          <div className="flex flex-wrap gap-2">
            {sent.map((h) => <button key={h.id} className="btn-primary" onClick={() => { close(); navigate(`homework/${h.id}`); }} data-testid="hw-sent-preview"><Icon name="eye" size={16} /> Preview what {nameOf(people, h.studentId)} sees</button>)}
            <button className="btn-ghost" onClick={close} data-testid="hw-sent-done">Done</button>
          </div>
        </div>
      ) : (<>
      {!mode && (
        <div className="grid gap-3 sm:grid-cols-2" data-testid="hw-mode">
          <button type="button" className="card flex flex-col items-start gap-2 p-5 text-left transition hover:ring-2 hover:ring-azul" onClick={() => { setMode('own'); setPrompt(''); }} data-testid="hw-mode-own">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-azul text-white" aria-hidden><Icon name="upload" size={20} /></span>
            <span className="text-lg font-semibold">Assign my own homework</span>
            <span className="text-sm text-ink-soft">Upload your own files (PDF, photos, Word): an explanation to learn from, the questions to answer, or both.</span>
          </button>
          <button type="button" className="card flex flex-col items-start gap-2 p-5 text-left transition hover:ring-2 hover:ring-azul" onClick={() => setMode('list')} data-testid="hw-mode-list">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-ink text-white" aria-hidden><Icon name="dumbbell" size={20} /></span>
            <span className="text-lg font-semibold">Choose an activity from the list</span>
            <span className="text-sm text-ink-soft">Verb practice, grammar drills, word packs, games, story chapters, speaking and writing, done inside the app.</span>
          </button>
        </div>
      )}
      {mode && (
      <form className="grid gap-5 lg:grid-cols-[1.2fr_1fr]" onSubmit={submit} noValidate>
        <div className="grid gap-4">
          <div><button type="button" className="ctrl" onClick={() => { setMode(null); setError(null); }} data-testid="hw-mode-back"><Icon name="arrowLeft" size={15} /> {own ? 'My own homework' : 'Activity from the list'} · change</button></div>
          <div className="grid gap-1 text-sm font-medium">
            <span>Who</span>
            <StudentPicker people={people} value={studentIds} onChange={setStudentIds} multiple label="Students" />
          </div>
          {own && (
            <>
              <div className="grid gap-2 rounded-2xl bg-cream-50 p-3 ring-1 ring-ink/5">
                <p className="text-sm font-medium">Learning <span className="font-normal text-ink-mute">(optional)</span></p>
                <p className="text-xs text-ink-mute">An explanation to read first, like a box of pronouns and why each one is used. It stays in the student’s learning bank, so they can come back to it at any time.</p>
                <FilePicker id="hw-learning" files={learning} onChange={setLearning} onBusy={track} onLocal={keepText} button="Upload the learning" />
              </div>
              <div className="grid gap-2 rounded-2xl bg-cream-50 p-3 ring-1 ring-ink/5">
                <p className="text-sm font-medium">Questions <span className="font-normal text-ink-mute">(optional)</span></p>
                <p className="text-xs text-ink-mute">The work to do after the learning. The student reads it in the app, types the answers and hands them in for you to mark.</p>
                <FilePicker id="hw-questions" files={questions} onChange={setQuestions} onBusy={track} onLocal={keepText} button="Upload the questions" />
                <Field id="hw-own-task" label="Or type the task">
                  <textarea id="hw-own-task" className="input min-h-[72px]" value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={600} placeholder="e.g. Escribe cinco frases con los pronombres de la tabla." />
                </Field>
              </div>
              <AiWorksheet
                files={[...learning.map((f) => ({ ...f, role: 'learning' as const })), ...questions.map((f) => ({ ...f, role: 'questions' as const }))]}
                ai={ai} texts={texts} pages={pages} task={prompt}
                uploading={uploading > 0} draft={draft} onDraft={setDraft} use={useExercises} onUse={setUseExercises} original={giveOriginal} onOriginal={setGiveOriginal}
              />
            </>
          )}
          {!own && (<>
          <Field id="hw-list-search" label="Find an activity">
            <input id="hw-list-search" className="input" placeholder="Search: verbs, vocabulary, game, story, writing…" value={listQuery} onChange={(e) => { const q = e.target.value; setListQuery(q); const hit = HOMEWORK_TEMPLATES.findIndex((t) => t.label.toLowerCase().includes(q.trim().toLowerCase())); if (q.trim() && hit >= 0 && !HOMEWORK_TEMPLATES[tpl].label.toLowerCase().includes(q.trim().toLowerCase())) setTpl(hit); }} autoComplete="off" data-testid="hw-list-search" />
          </Field>
          <Field id="hw-template" label="Activity">
            <select id="hw-template" className="input" value={tpl} onChange={(e) => setTpl(Number(e.target.value))}>
              {HOMEWORK_TEMPLATES.map((t, i) => (!listQuery.trim() || i === tpl || t.label.toLowerCase().includes(listQuery.trim().toLowerCase()) ? <option key={t.label} value={i}>{t.label}</option> : null))}
            </select>
            <span className="text-xs font-normal text-ink-mute">{HOMEWORK_KIND_LABEL[kind]} — the student does it inside the app and the result comes back to you.</span>
          </Field>

          {wantsVerbs && (
            <div className="grid gap-2">
              <Field id="hw-verb-search" label={kind === 'verbs' ? 'Verbs to drill (leave empty to let the app choose)' : 'Verbs for the game (optional)'}>
                <input id="hw-verb-search" className="input" placeholder="Search: tener, to want…" value={verbQuery} onChange={(e) => setVerbQuery(e.target.value)} autoComplete="off" />
              </Field>
              {verbs.length > 0 && (
                <ul className="flex flex-wrap gap-1.5" aria-label="Chosen verbs">
                  {verbs.map((v) => (
                    <li key={v}><button type="button" className="chip" aria-pressed="true" aria-label={`Remove ${v}`} onClick={() => setVerbs(verbs.filter((x) => x !== v))}>{v} <Icon name="x" size={12} /></button></li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Verbs">
                {verbMatches.map((v) => (
                  <button key={v.inf} type="button" className="chip !py-1.5" onClick={() => { setVerbs([...verbs, v.inf]); setVerbQuery(''); }} title={v.en}>{v.inf} <span className="text-xs text-ink-mute">{v.en.split(' (')[0]}</span></button>
                ))}
                {!verbMatches.length && <span className="text-xs text-ink-mute">No verb matches “{verbQuery}”.</span>}
              </div>
              {kind === 'verbs' && (
                <Field id="hw-tense" label="Tense">
                  <select id="hw-tense" className="input" value={tense} onChange={(e) => setTense(e.target.value as Tense)} data-testid="hw-tense">
                    {TENSES.map((t) => <option key={t.id} value={t.id}>{t.label} · {t.es} (from {t.minLevel})</option>)}
                  </select>
                </Field>
              )}
              {kind === 'verbs' && leftOut.length > 0 && (
                <p className="text-xs text-ink-mute" data-testid="hw-verbs-left-out">{leftOut.join(', ')} {leftOut.length === 1 ? 'has' : 'have'} no {TENSE_BY_ID[tense].label.toLowerCase()}, so {leftOut.length === 1 ? 'it is' : 'they are'} left out{leftOut.length === verbs.length ? ' and the app chooses the verbs' : ''}.</p>
              )}
            </div>
          )}

          {kind === 'story' && (
            <Field id="hw-scene" label="Story chapter">
              <select id="hw-scene" className="input" value={effectiveScene} onChange={(e) => setSceneId(e.target.value)}>
                {sceneGroups.map((g) => (
                  <optgroup key={g.label} label={g.label}>
                    {g.scenes.map((s) => <option key={s.id} value={s.id}>Chapter {s.chapter}: {s.titleEs} — {s.title}{sceneDoneBy(s).length ? ` (done by ${sceneDoneBy(s).join(' & ')})` : ''}</option>)}
                  </optgroup>
                ))}
              </select>
            </Field>
          )}

          {wantsPack && (
            <Field id="hw-pack" label="Word pack">
              <select id="hw-pack" className="input" value={packId} onChange={(e) => setPackId(e.target.value)} data-testid="hw-pack">
                {VOCAB_PACKS.map((p) => <option key={p.id} value={p.id}>{p.level} · {p.title} ({p.es})</option>)}
              </select>
            </Field>
          )}
          {kind === 'vocabulary' && !wantsPack && (
            <Field id="hw-vocab-via" label="Practise with">
              <select id="hw-vocab-via" className="input" value={vocabVia} onChange={(e) => setVocabVia(e.target.value as VocabVia)}>
                {VOCAB_VIA.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </Field>
          )}

          {kind === 'material' && (
            <div className="rounded-2xl bg-cream-50 p-3 ring-1 ring-ink/5">
              <MaterialBuilder onChange={setMaterial} maxLevel={studentIds.length === 1 ? (settings.data?.[studentIds[0]]?.maxLevel ?? null) : null} compact />
            </div>
          )}

          {wantsPrompt && (
            <>
              <Field id="hw-prompt" label={kind === 'speaking' ? 'What should they talk about? (in Spanish)' : 'Writing prompt (in Spanish)'}>
                <textarea id="hw-prompt" className="input min-h-[84px]" placeholder={template.build({}).prompt} value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={600} />
              </Field>
              {kind === 'written' && (
                <Field id="hw-minwords" label="Minimum words">
                  <input id="hw-minwords" type="number" min={0} max={1000} step={10} className="input" value={minWords} onChange={(e) => setMinWords(Number(e.target.value))} />
                </Field>
              )}
            </>
          )}
          </>)}

          {(!own || hasWork) && (<>
          <Field id="hw-title" label="Title the student sees">
            <div className="flex gap-2">
              <input id="hw-title" className="input" value={titleTouched ? title : activity.title} onChange={(e) => { setTitle(e.target.value); setTitleTouched(true); titleByAi.current = false; }} maxLength={100} />
              {titleTouched && <button type="button" className="ctrl shrink-0" onClick={() => { setTitle(''); setTitleTouched(false); }}>Reset</button>}
            </div>
          </Field>
          <Field id="hw-instructions" label="Instructions" hint="Shown on the student’s homework page.">
            <textarea id="hw-instructions" aria-describedby="hw-instructions-hint" className="input min-h-[84px]" placeholder="e.g. Aim for 80%+ and note the sentences you miss." value={instructions} onChange={(e) => setInstructions(e.target.value)} maxLength={800} />
          </Field>
          </>)}
        </div>

        <div className="grid content-start gap-4">
          {(!own || hasWork) && (<>
          <div className="grid grid-cols-2 gap-3">
            <Field id="hw-due-date" label="Deadline"><input id="hw-due-date" type="date" className="input" value={dueDate} onChange={(e) => setDueDate(e.target.value)} required /></Field>
            <Field id="hw-due-time" label="Time"><input id="hw-due-time" type="time" step={300} className="input" value={dueTime} onChange={(e) => setDueTime(e.target.value)} required /></Field>
          </div>
          <ZoneSelect id="hw-due-zone" value={dueZone} onChange={setDueZone} label="Deadline time zone" />
          </>)}

          <div className="rounded-2xl bg-cream-100 p-4 text-sm" aria-live="polite">
            <p className="eyebrow mb-1">Preview</p>
            {own && !hasWork ? (
              <>
                <p className="font-semibold">{learning.length ? `${learning.length} file${learning.length === 1 ? '' : 's'} for the learning bank` : 'Nothing uploaded yet'}</p>
                <p className="text-ink-soft">No questions, so there is nothing to hand in and no deadline.</p>
              </>
            ) : (
              <>
                <p className="font-semibold">{activity.title}</p>
                <p className="text-ink-soft">{describeActivity(activity)}</p>
                {own && learning.length > 0 && <p className="mt-1 text-ink-soft">The learning also stays in the learning bank.</p>}
              </>
            )}
            {activity.prompt && <p className="mt-1 italic text-ink-soft">“{activity.prompt}”</p>}
            <p className="mt-2 text-ink-mute">For {studentIds.length ? studentIds.map((id) => nameOf(people, id)).join(' & ') : '—'}</p>
            {dueAt && (!own || hasWork) && <p className="text-ink-mute">Due {fmtDateTime(dueAt, dueZone)} · {zoneLabel(dueZone)}{dueZone !== viewZone ? ` (= ${fmtDateTime(dueAt, viewZone)} in ${zoneLabel(viewZone)})` : ''}</p>}
            {aboveCeiling.length > 0 && <p className="mt-2 rounded-xl bg-saffron-50 px-3 py-2 text-xs text-ink-soft" data-testid="above-ceiling">Above the level ceiling you set for {aboveCeiling.map((id) => `${nameOf(people, id)} (${settings.data?.[id]?.maxLevel})`).join(' and ')}. They can still do it because you assigned it.</p>}
          </div>
          <ErrorText error={error} />
          {own && (learning.length > 0 || hasWork) && <button type="button" className="btn-ghost" onClick={() => setShowPreview(!showPreview)} aria-expanded={showPreview} data-testid="hw-preview-toggle"><Icon name="eye" size={16} /> {showPreview ? 'Hide the student’s view' : 'See it as the student'}</button>}
          <button type="submit" className="btn-primary" disabled={busy || uploading > 0} data-testid="hw-assign-submit"><Icon name="send" size={16} /> {busy ? 'Sending…' : uploading ? 'Uploading…' : `${own && !hasWork ? 'Add to the learning bank of' : 'Assign to'} ${studentIds.length === 1 ? nameOf(people, studentIds[0]) : `${studentIds.length} students`}`}</button>
        </div>
        {own && showPreview && <div className="lg:col-span-2"><StudentPreview title={activity.title} instructions={instructions} task={prompt} files={activity.files ?? []} items={activity.kind === 'material' ? activity.material?.items ?? [] : null} /></div>}
      </form>
      )}
      </>)}
    </Sheet>
  );
}
