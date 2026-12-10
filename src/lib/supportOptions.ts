import type { LearningSupport } from '../types';

// The learning-support switches and the teacher's reminders: wording and the rules for storing them.
// Plain data, so the backends can use it without loading any of the app's screens.

export type SupportSwitch = 'readAloud' | 'autoRead' | 'easyRead' | 'moreTime' | 'kindSpelling' | 'endings' | 'lessTyping' | 'shortSets';

export const SUPPORT_SWITCHES: { key: SupportSwitch; label: string; help: string }[] = [
  { key: 'readAloud', label: 'Read aloud', help: 'A “Read aloud” button on each question. Press and hold any text, then tap Read aloud to hear it.' },
  { key: 'autoRead', label: 'Read questions out', help: 'Each new question is read out by itself.' },
  { key: 'easyRead', label: 'Easier reading', help: 'Bigger text with more space between letters, words and lines.' },
  { key: 'kindSpelling', label: 'Kind spelling', help: 'A small spelling slip still counts as right. The right spelling is shown, with the letters that differ marked.' },
  { key: 'endings', label: 'Check the endings', help: 'The ending of each verb answer is shown in colour. If only the end of a typed word is wrong, you get one more look before it is marked.' },
  { key: 'lessTyping', label: 'Less typing', help: 'Practice uses more choosing, tapping and saying, and less typing.' },
  { key: 'shortSets', label: 'Shorter sets', help: 'Practice comes in sets of 8 questions instead of 12.' },
  { key: 'moreTime', label: 'More time', help: 'Timed games and quick questions give half as much time again.' },
];

export const TINTS: { value: Exclude<LearningSupport['tint'], 'none' | undefined>; label: string; color: string }[] = [
  { value: 'cream', label: 'Cream', color: '#FBF3DC' },
  { value: 'yellow', label: 'Yellow', color: '#FDF6C3' },
  { value: 'peach', label: 'Peach', color: '#FCE6D6' },
  { value: 'blue', label: 'Blue', color: '#E3EEF9' },
  { value: 'green', label: 'Green', color: '#E4F2E1' },
];

/** Reminders the teacher can tick for a student. They show on her lesson notes, never as marks. */
export const SUPPORT_TIPS: { id: string; label: string }[] = [
  { id: 'warn', label: 'Give a heads-up before asking for an answer on the spot' },
  { id: 'steps', label: 'One instruction at a time, in short sentences' },
  { id: 'materials', label: 'Share the lesson’s material before the lesson' },
  { id: 'record', label: 'Offer a recording or written summary after the lesson' },
  { id: 'visual', label: 'Use pictures, colour and mind maps for new words' },
  { id: 'typing', label: 'Let them type instead of writing by hand; spelling is not marked down' },
  { id: 'time', label: 'Allow extra time; keep timed tasks optional' },
];

/** Keeps only switches that are on, a known tint and known tips. Returns undefined when nothing is on. */
export function cleanSupport(s: LearningSupport | undefined | null): LearningSupport | undefined {
  if (!s) return undefined;
  const out: LearningSupport = {};
  for (const { key } of SUPPORT_SWITCHES) if (s[key] === true) out[key] = true;
  if (s.tint && TINTS.some((t) => t.value === s.tint)) out.tint = s.tint;
  return Object.keys(out).length ? out : undefined;
}

export function cleanTips(tips: string[] | undefined | null): string[] {
  return [...new Set(tips ?? [])].filter((t) => SUPPORT_TIPS.some((x) => x.id === t));
}

/** What applies: the teacher's switches, with the learner's own choices on top (theirs win, on or off). */
export function effectiveSupport(teacher: LearningSupport | undefined, own: LearningSupport | undefined): LearningSupport {
  const out: LearningSupport = { ...(teacher ?? {}) };
  for (const [k, v] of Object.entries(own ?? {})) {
    if (v === undefined) continue;
    (out as Record<string, unknown>)[k] = v;
  }
  if (out.tint === 'none') delete out.tint;
  return out;
}

/** How many switches are on (the tint counts as one). */
export function supportCount(s: LearningSupport | undefined): number {
  if (!s) return 0;
  return SUPPORT_SWITCHES.filter(({ key }) => s[key] === true).length + (s.tint ? 1 : 0);
}
