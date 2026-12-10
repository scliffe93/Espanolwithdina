import { useCallback, useRef } from 'react';
import { SCENE_BY_ID } from '../../data/story';
import { VERB_BY_INF } from '../../data/verbs';
import { GRAMMAR_MODES, GRAMMAR_MODE_BY_ID } from '../../data/grammar';
import { PACK_BY_ID, VOCAB_PACKS } from '../../data/vocabPacks';
import { DELE_TASKS } from '../../data/dele';
import { useRoute, navigate } from '../router';
import { usePlatform } from './context';
import type { ActivityType, Booking, Homework, HomeworkActivity, HomeworkKind, HomeworkResult } from './types';

// ───────────────────────────────────────────────────────────────
// Homework ↔ the existing curriculum.
// A homework item launches a real activity with `?hw=<id>` in the URL;
// when that activity finishes it calls submit() from useHomeworkCompletion,
// which records the result and takes the student back to their homework.
// ───────────────────────────────────────────────────────────────

/** The route that performs a homework activity. */
export function homeworkRoute(h: Homework): string {
  const a = h.activity;
  const hw = `hw=${encodeURIComponent(h.id)}`;
  switch (a.kind) {
    case 'verbs': {
      const q = new URLSearchParams();
      if (a.verbs?.length) q.set('focus', a.verbs.join(','));
      q.set('tense', a.tense ?? 'present');
      q.set('start', '1');
      return `verbs?${q.toString()}&${hw}`;
    }
    case 'grammar':
      return a.mode ? `verbs?mode=${a.mode}&${hw}` : `verbs?${a.verbs?.length ? `focus=${a.verbs.join(',')}&start=1&` : ''}${hw}`;
    case 'story':
      return `scene/${a.sceneId ?? 'llegada'}?${hw}`;
    case 'listening':
      return `game/${a.game ?? 'order'}?${a.verbs?.length ? `focus=${a.verbs.join(',')}&` : ''}${hw}`;
    case 'vocabulary':
      return a.game ? `game/${a.game}?${hw}` : a.pack ? `review?pack=${encodeURIComponent(a.pack)}&${hw}` : `review?${hw}`;
    case 'speaking':
    case 'written':
    case 'material':
      return `homework/${h.id}`;
  }
}

/** When the student handed it in (empty until they have). */
export const handedInAt = (h: Homework) => h.result?.completedAt ?? '';

/**
 * The lesson a piece of homework belongs to: the student's lesson nearest in time to when it was handed in
 * (or to when it was set, until it is handed in), so it can be gone through in that lesson. Lessons are numbered
 * per student in date order, cancelled ones left out. Null when the student has no lessons.
 */
export function lessonFor(h: Homework, bookings: Booking[]): { number: number; total: number; booking: Booking } | null {
  const lessons = bookings.filter((b) => b.studentId === h.studentId && b.status !== 'cancelled').sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  if (!lessons.length) return null;
  const at = Date.parse(handedInAt(h) || h.assignedAt);
  let best = 0;
  for (let i = 1; i < lessons.length; i++) if (Math.abs(Date.parse(lessons[i].startsAt) - at) < Math.abs(Date.parse(lessons[best].startsAt) - at)) best = i;
  return { number: best + 1, total: lessons.length, booking: lessons[best] };
}
export const lessonLabel = (h: Homework, bookings: Booking[]) => { const l = lessonFor(h, bookings); return l ? `Homework for lesson ${l.number}` : ''; };

/** Short, human description of what the student has to do. */
export function describeActivity(a: HomeworkActivity): string {
  switch (a.kind) {
    case 'verbs': return `Verb gym${a.verbs?.length ? `: ${a.verbs.map((v) => VERB_BY_INF[v]?.inf ?? v).join(', ')}` : ''} (${a.tense ?? 'present'})`;
    case 'grammar': return a.mode ? `${GRAMMAR_MODE_BY_ID[a.mode].label} drill` : 'Grammar practice in the verb gym';
    case 'story': { const sc = a.sceneId ? SCENE_BY_ID[a.sceneId] : undefined; return `Story chapter: ${sc ? (sc.titleEs === sc.title ? sc.title : `${sc.titleEs} — ${sc.title}`) : a.sceneId ?? ''}`; }
    case 'listening': return `Listening game: ${{ metro: 'Metro Rush', order: 'Order Up!', swipe: '¿Sí o no?', serestar: 'Ser o Estar', penalty: 'Penalty Shoot-out', derbi: 'The Derby Quiz', lineup: 'Line-up' }[a.game ?? 'order']}`;
    case 'vocabulary': return a.game ? `Vocabulary game: ${a.game}` : a.pack && PACK_BY_ID[a.pack] ? `Word pack: ${PACK_BY_ID[a.pack].title} (${PACK_BY_ID[a.pack].level})` : 'Memory review of the vocabulary deck';
    case 'speaking': return 'Speaking challenge (record yourself)';
    case 'written': {
      if (!a.files?.length) return `Written homework${a.minWords ? ` (${a.minWords}+ words)` : ''}`;
      const n = (role: 'learning' | 'questions') => a.files!.filter((f) => f.role === role).length;
      const part = (count: number, one: string, many: string) => (count ? `${count} ${count === 1 ? one : many}` : '');
      return `From your teacher: ${[part(n('learning'), 'explanation to read', 'explanations to read'), part(n('questions'), 'file of questions', 'files of questions')].filter(Boolean).join(' and ') || 'a task to answer'}`;
    }
    case 'material': if (a.material && a.files?.length) return `${a.material.items.length} question${a.material.items.length === 1 ? '' : 's'} from your teacher${a.files.some((f) => f.role === 'learning') ? ', with an explanation to read first' : ''}`;
      return a.material ? `${a.material.items.length} exercise${a.material.items.length === 1 ? '' : 's'} from “${a.material.title}”` : 'Exercises from your material';
  }
}

/** Activities Dina can assign, grouped for the assignment form. */
export const HOMEWORK_TEMPLATES: { kind: HomeworkKind; label: string; build: (p: { verbs?: string[]; sceneId?: string; game?: HomeworkActivity['game']; prompt?: string; title?: string; pack?: string }) => HomeworkActivity }[] = [
  { kind: 'verbs', label: 'Verb conjugation (verb gym)', build: (p) => ({ kind: 'verbs', title: p.title ?? `Verb practice: ${p.verbs?.join(', ') || 'app’s choice'}`, verbs: p.verbs ?? [], tense: 'present' }) },
  ...GRAMMAR_MODES.map((m) => ({ kind: 'grammar' as const, label: `Grammar: ${m.label} (from ${m.minLevel})`, build: (p: { title?: string }) => ({ kind: 'grammar' as const, title: p.title ?? `${m.label} drill`, mode: m.id, ...(m.id === 'ser-estar' ? { verbs: ['ser', 'estar'] } : {}) }) })),
  { kind: 'vocabulary', label: 'Vocabulary: a word pack by level', build: (p) => { const pack = VOCAB_PACKS.find((x) => x.id === p.pack) ?? VOCAB_PACKS[0]; return { kind: 'vocabulary', title: p.title ?? `Word pack: ${pack.title}`, pack: pack.id }; } },
  { kind: 'vocabulary', label: 'Vocabulary: memory review', build: (p) => ({ kind: 'vocabulary', title: p.title ?? 'Review your vocabulary deck', review: true }) },
  { kind: 'listening', label: 'Listening: Order Up! game', build: (p) => ({ kind: 'listening', title: p.title ?? 'Order Up! — listen and serve', game: 'order' }) },
  { kind: 'listening', label: 'Listening: Line-up (football commentary)', build: (p) => ({ kind: 'listening', title: p.title ?? 'Line-up — listen and order the commentary', game: 'lineup' }) },
  { kind: 'verbs', label: 'Verbs: Penalty Shoot-out game', build: (p) => ({ kind: 'verbs', title: p.title ?? `Penalty Shoot-out${p.verbs?.length ? `: ${p.verbs.join(', ')}` : ''}`, game: 'penalty', verbs: p.verbs ?? [] }) },
  { kind: 'vocabulary', label: 'Vocabulary: The Derby Quiz (football words)', build: (p) => ({ kind: 'vocabulary', title: p.title ?? 'The Derby Quiz — football words of your city', game: 'derbi' }) },
  { kind: 'listening', label: 'Listening: Metro Rush game', build: (p) => ({ kind: 'listening', title: p.title ?? `Metro Rush${p.verbs?.length ? `: ${p.verbs.join(', ')}` : ''}`, game: 'metro', verbs: p.verbs ?? [] }) },
  { kind: 'story', label: 'Storyline chapter', build: (p) => ({ kind: 'story', title: p.title ?? (p.sceneId && SCENE_BY_ID[p.sceneId] ? `${SCENE_BY_ID[p.sceneId].titleEs} chapter` : 'Story chapter'), sceneId: p.sceneId }) },
  { kind: 'speaking', label: 'Speaking challenge', build: (p) => ({ kind: 'speaking', title: p.title ?? 'Speaking challenge', prompt: p.prompt ?? 'Preséntate en español: quién eres, de dónde eres y qué te gusta hacer.' }) },
  { kind: 'written', label: 'Written homework', build: (p) => ({ kind: 'written', title: p.title ?? 'Written homework', prompt: p.prompt ?? 'Escribe 6 frases sobre tu día de hoy.', minWords: 40 }) },
  // Exam-style writing tasks, set as written homework so the teacher marks them with corrections on the student's words.
  ...DELE_TASKS.filter((t) => t.part === 'writing').map((t) => ({ kind: 'written' as const, label: `Exam practice: ${t.level} writing (${t.writing!.minWords} to ${t.writing!.maxWords} words)`, build: (p: { title?: string; prompt?: string }) => ({ kind: 'written' as const, title: p.title ?? `Exam practice ${t.level} · ${t.title}`, prompt: p.prompt ?? `${t.instructions} ${t.writing!.points.join(' ')} (${t.writing!.minWords}–${t.writing!.maxWords} palabras)`, minWords: t.writing!.minWords }) })),
  { kind: 'material', label: 'From a document or text (your own material)', build: (p) => ({ kind: 'material', title: p.title ?? 'Exercises from your material' }) },
];

/**
 * Used by activity screens: if the current URL carries ?hw=<id>, finishing the
 * activity submits the homework. Safe to call on screens without homework.
 */
export function useHomeworkCompletion() {
  const route = useRoute();
  const { backend, bump } = usePlatform();
  const id = route.params.get('hw');
  const done = useRef<string | null>(null);
  const submit = useCallback(async (result: Omit<HomeworkResult, 'completedAt'> & { completedAt?: string }) => {
    if (!id || !backend || done.current === id) return false;
    done.current = id;
    try {
      await backend.submitHomework(id, { completedAt: new Date().toISOString(), ...result });
      bump();
      return true;
    } catch (e) {
      console.warn('homework submit failed', e);
      done.current = null;
      return false;
    }
  }, [id, backend, bump]);
  /** Records a learning event (chapter, game, practice, review) in the student's activity feed, which the teacher and admin see. No-op for guests, the teacher and homework runs (submit already logs those). */
  const log = useCallback((type: ActivityType, label: string) => {
    if (!backend || backend.actor.role !== 'student' || id) return;
    backend.logActivity(type, label).then(() => bump()).catch(() => undefined);
  }, [backend, id, bump]);
  return { homeworkId: id, isHomework: !!id && !!backend, submit, log, backToHomework: () => navigate('student/homework') };
}
