import type { Tense } from './verbs';

/**
 * How Spanish really uses a verb, where that is narrower than what the conjugation rules can build. `conjugate()`
 * gives '' for a form that is not used, which is the app's usual "this verb has no such form" (as gustar has no
 * command), so no drill, game, table, homework or review card shows one, and old progress for it is dropped
 * (`migrate` in `src/lib/state.ts`).
 */
export interface VerbUsage {
  /** Tenses Spanish does not use with this verb ("estoy sabiendo" is not said). */
  noTenses?: readonly Tense[];
  /** The only persons the verb has: a weather verb has the third person singular alone (llueve, nevó). */
  persons?: readonly number[];
  /** No subject is said with it: "llueve", never "él llueve". Shown as "it" in English. */
  impersonal?: boolean;
  /** The gerund, for a verb with no progressive: used to find old saved answers that used it. */
  gerund?: string;
  /** Why, in a line. */
  why: string;
}

const COMMANDS: readonly Tense[] = ['imperative', 'negative-imperative'];
const WEATHER = (why: string): VerbUsage => ({ persons: [2], impersonal: true, noTenses: COMMANDS, why });

export const VERB_USAGE: Readonly<Record<string, VerbUsage>> = {
  estar: { noTenses: ['progressive'], gerund: 'estando', why: 'The present of estar already means "am, right now", so estar + its own gerund is not said.' },
  saber: { noTenses: ['progressive'], gerund: 'sabiendo', why: 'A state of knowing, not an action in progress: "sé", "ya lo sé", not a progressive.' },
  llover: WEATHER('Weather: only "it", with no subject (llueve, llovió, está lloviendo), and no command.'),
  nevar: WEATHER('Weather: only "it", with no subject (nieva, nevó, está nevando), and no command.'),
};

/** Whether Spanish uses this verb in this tense and person. */
export function formUsed(inf: string, tense: string, person: number): boolean {
  const u = VERB_USAGE[inf];
  if (!u) return true;
  if (u.noTenses?.includes(tense as Tense)) return false;
  return !u.persons || u.persons.includes(person);
}

/** Whether the whole tense is unused for this verb. */
export function notSaid(inf: string, tense: string): boolean {
  return !!VERB_USAGE[inf]?.noTenses?.includes(tense as Tense);
}

/**
 * For a verb used in some persons only, a line that names just those forms (llover: 'Only "it", with no subject:
 * llueve.'); null for any other verb. Memory tricks and the "boot" use it, so they never show "lluevo".
 */
export function onlyPersonsNote(inf: string, present: readonly string[]): string | null {
  const u = VERB_USAGE[inf];
  if (!u?.persons) return null;
  const forms = u.persons.map((p) => present[p]).filter(Boolean).join(', ');
  return u.impersonal ? `Only "it", with no subject: ${forms}.` : `Only the third person: ${forms}.`;
}

/** A weather verb: no subject is said with it. */
export function isImpersonal(inf: string): boolean {
  return !!VERB_USAGE[inf]?.impersonal;
}

const VERB_KEY = /^verb:(.+)\|([\w-]+)\|(\d)$/;
const L = 'a-záéíóúñü';
// A progressive that is not said, in a saved answer: estar in any person + one of the gerunds above.
const PROGRESSIVE = new RegExp(`(^|[^${L}])est(?:oy|ás|as|á|a|amos|áis|ais|án|an)\\s+(?:${Object.values(VERB_USAGE).map((u) => u.gerund).filter(Boolean).join('|')})(?![${L}])`, 'i');

/**
 * A memory card (by its key) or a saved mistake (by its key or its right answer) for a form that is not used, from
 * before the app stopped teaching it.
 */
export function notSaidRecord(key?: string, expected?: string): boolean {
  const m = key?.match(VERB_KEY);
  if (m && !formUsed(m[1], m[2], Number(m[3]))) return true;
  return !!expected && PROGRESSIVE.test(expected);
}
