import { eventSubject, isImpersonal } from '../../data/verbUsage';
import { REVIEW_IO_LABELS, TENSE_BY_ID, VERB_BY_INF, conjugate, personShort, pronominalThing, type Tense } from '../../data/verbs';
import type { AppState } from '../../types';
import { focusAreas } from '../focus';
import { uid } from './backend';
import type { LessonBlock } from './types';

const bid = () => `b-${uid().slice(0, 8)}`;

/** A blank block of each kind, with a sensible starting text. */
export function newBlock(type: LessonBlock['type']): LessonBlock {
  switch (type) {
    case 'text': return { id: bid(), type, title: 'Explanation', body: '' };
    case 'question': return { id: bid(), type, title: 'Question', body: '' };
    case 'choice': return { id: bid(), type, title: 'Choose', body: '', options: ['', ''], answer: '' };
    case 'gap': return { id: bid(), type, title: 'Fill the gap', body: 'Ayer yo ___ (ir) al mercado.', answer: '' };
    case 'vocab': return { id: bid(), type, title: 'Words', body: '', pairs: [] };
  }
}

/**
 * A first draft of a lesson from what the student has actually been doing: a warm-up, the thing they find hardest
 * explained with their own mistakes, gap exercises on the exact forms they missed, the verbs to recycle, and a
 * wrap-up. The teacher edits it from there. Nothing is opened to the student until she opens it.
 */
export function draftLesson(state: AppState | null, name: string, now = Date.now()): LessonBlock[] {
  const blocks: LessonBlock[] = [];
  const areas = state ? focusAreas(state, now, 3) : [];
  blocks.push({ id: bid(), type: 'question', title: 'Para empezar', body: `¿Qué tal la semana, ${name}? Cuéntame tres cosas que hiciste.` });
  if (areas.length) blocks.push({ id: bid(), type: 'text', title: 'Hoy', body: `Today we will work on:\n${areas.map((a) => `• ${a.title}`).join('\n')}` });
  const top = areas.find((a) => a.id.startsWith('err-') || a.id.startsWith('tense-'));
  if (top) blocks.push({ id: bid(), type: 'text', title: top.title, body: `${top.explain}${top.examples.length ? `\n\nFrom your answers:\n${top.examples.map((e) => `• ${e.wrong} → ${e.right}`).join('\n')}` : ''}` });

  // Gap exercises on the exact verb forms missed in the last four weeks, most recent first, one per form.
  const recent = state ? Object.values(state.days).flatMap((d) => d.mistakes).filter((m) => m.at >= now - 28 * 86_400_000).sort((a, b) => b.at - a.at) : [];
  const seen = new Set<string>(); const verbs = new Set<string>();
  for (const m of recent) {
    const k = m.key.match(/^verb:([^|]+)\|([^|]+)\|(\d)$/);
    if (!k || seen.has(m.key) || !VERB_BY_INF[k[1]] || !m.expected) continue;
    const verb = VERB_BY_INF[k[1]]; const person = Number(k[3]);
    // A gap needs the form itself: a whole sentence (from building one) or a form the app no longer teaches (an old
    // "duelo" from before doler worked like gustar) is not asked. Capitals do not count ("¿Tienes…?" saves "Tienes").
    const want = m.expected.trim().toLowerCase();
    if (!(['spain', 'mexico', 'argentina', 'colombia'] as const).some((v) => conjugate(verb, k[2] as Tense, person, v).toLowerCase() === want)) continue;
    seen.add(m.key); verbs.add(k[1]);
    const tense = TENSE_BY_ID[k[2] as Tense]?.es.toLowerCase() ?? k[2];
    // "a mí ___ la cabeza (doler)", "el accidente ___ (ocurrir)", "___ (llover)", "yo ___ (tener)".
    const body = verb.pronominal ? `${REVIEW_IO_LABELS[person].replace('/', ' / ')} ___ ${pronominalThing(verb)} (${k[1]})`
      : isImpersonal(k[1]) ? `___ (${k[1]})`
      : `${eventSubject(k[1], person) ?? personShort(person)} ___ (${k[1]})`;
    blocks.push({ id: bid(), type: 'gap', title: `${k[1]} · ${tense}`, body, answer: want });
    if (seen.size >= 5) break;
  }
  if (verbs.size) blocks.push({ id: bid(), type: 'vocab', title: 'Verbos de hoy', body: '', pairs: [...verbs].map((v) => ({ es: v, en: VERB_BY_INF[v].en.split(' (')[0] })) });
  blocks.push({ id: bid(), type: 'question', title: 'Para terminar', body: verbs.size ? `Escribe una frase con cada verbo: ${[...verbs].join(', ')}.` : 'Escribe tres frases sobre lo que vas a hacer esta semana.' });
  return blocks;
}

export const BLOCK_LABEL: Record<LessonBlock['type'], string> = { text: 'Explanation', question: 'Open question', choice: 'Multiple choice', gap: 'Fill the gap', vocab: 'Word list' };

/** A finished example lesson, so the room can be tried before a real one has been planned. */
export function exampleLesson(name: string): LessonBlock[] {
  return [
    { id: bid(), type: 'question', title: 'Para empezar', body: `¿Qué hiciste el fin de semana, ${name}? Cuéntame dos cosas.` },
    { id: bid(), type: 'text', title: 'Hoy: el pretérito de ir y ser', body: 'Ir and ser share the same forms in the preterite:\n\nyo fui · tú fuiste · él / ella fue\nnosotros fuimos · vosotros fuisteis · ellos / ellas fueron\n\nThe rest of the sentence tells you which verb it is: "Fui al mercado" (I went), "Fue un día genial" (it was).' },
    { id: bid(), type: 'gap', title: 'ir · pretérito', body: 'Ayer yo ___ (ir) al mercado.', answer: 'fui' },
    { id: bid(), type: 'gap', title: 'ser · pretérito', body: 'La película ___ (ser) muy buena.', answer: 'fue' },
    { id: bid(), type: 'choice', title: '¿Ir o ser?', body: 'El sábado fuimos a la playa.', options: ['ir: we went', 'ser: we were'], answer: 'ir: we went' },
    { id: bid(), type: 'vocab', title: 'Palabras de hoy', body: '', pairs: [{ es: 'ayer', en: 'yesterday' }, { es: 'el fin de semana', en: 'the weekend' }, { es: 'la semana pasada', en: 'last week' }, { es: 'anoche', en: 'last night' }] },
    { id: bid(), type: 'question', title: 'Para terminar', body: 'Escribe tres frases sobre tus últimas vacaciones. Usa fui, fue y fuimos.' },
  ];
}
