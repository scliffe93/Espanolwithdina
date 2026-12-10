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
  /** For an event (ocurrir): a subject for "it" and for "they", so a drill can say which it wants (el accidente / los accidentes). */
  subject?: readonly [string, string];
  /** The gerund, for a verb with no progressive: used to find old saved answers that used it. */
  gerund?: string;
  /** Why, in a line. */
  why: string;
}

const COMMANDS: readonly Tense[] = ['imperative', 'negative-imperative'];
const WEATHER = (why: string): VerbUsage => ({ persons: [2], impersonal: true, noTenses: COMMANDS, why });
/** Something that happens, not something a person does: only "it" and "they" (ocurre, ocurren), and no command. */
const EVENT = (subject: readonly [string, string], why: string): VerbUsage => ({ persons: [2, 5], noTenses: COMMANDS, subject, why });

/**
 * Checked verb by verb against the RAE's grammar and dictionaries (December 2026). Only what is clear is listed: a form
 * that Spanish never or hardly ever uses, and that a learner should not drill.
 */
export const VERB_USAGE: Readonly<Record<string, VerbUsage>> = {
  // No present progressive: a state, not an action in progress.
  estar: { noTenses: ['progressive'], gerund: 'estando', why: 'The present of estar already means "am, right now", so estar + its own gerund is not said.' },
  saber: { noTenses: ['progressive'], gerund: 'sabiendo', why: 'A state of knowing, not an action in progress: "sé", "ya lo sé", not a progressive.' },
  querer: { noTenses: ['progressive'], gerund: 'queriendo', why: '"Quiero", not "estoy queriendo".' },
  preferir: { noTenses: ['progressive'], gerund: 'prefiriendo', why: '"Prefiero", not "estoy prefiriendo".' },
  poseer: { noTenses: ['progressive'], gerund: 'poseyendo', why: 'Owning is a state: "poseo", not "estoy poseyendo".' },
  // No progressive and no command either: you cannot tell someone to be able, to need or to belong.
  poder: { noTenses: ['progressive', ...COMMANDS], gerund: 'pudiendo', why: '"Puedo / no puedo", not "estoy pudiendo"; and no command.' },
  necesitar: { noTenses: ['progressive', ...COMMANDS], gerund: 'necesitando', why: '"Necesito", not "estoy necesitando"; and no command.' },
  deber: { noTenses: ['progressive', ...COMMANDS], gerund: 'debiendo', why: '"Debo", not "estoy debiendo"; and no command.' },
  valer: { noTenses: ['progressive', ...COMMANDS], gerund: 'valiendo', why: '"Vale / cuesta", not "está valiendo"; and no command.' },
  pertenecer: { noTenses: ['progressive', ...COMMANDS], gerund: 'perteneciendo', why: 'Belonging is a state: "pertenezco", not "estoy perteneciendo"; and no command.' },
  carecer: { noTenses: ['progressive', ...COMMANDS], gerund: 'careciendo', why: 'Lacking is a state: "carezco de", not "estoy careciendo"; and no command.' },
  // soler only names a habit: suelo, solía, suela, soliera. It has no future, conditional, command or progressive.
  soler: {
    noTenses: ['progressive', 'future', 'conditional', 'future-perfect', 'conditional-perfect', ...COMMANDS, 'preterite', 'perfect', 'pluperfect', 'perfect-subjunctive', 'pluperfect-subjunctive'],
    gerund: 'soliendo', why: 'Only for habits: suelo, solía, suela, soliera. No future, conditional, command or progressive, and its other past forms are hardly used.',
  },
  // Only "it" and "they": things happen, people don't.
  ocurrir: EVENT(['el accidente', 'los accidentes'], 'Things happen: "ocurrió un accidente" (it happened), never "yo ocurro".'),
  sobrevenir: EVENT(['la desgracia', 'las desgracias'], 'Something befalls someone: "le sobrevino una desgracia", never "yo sobrevengo".'),
  surgir: EVENT(['el problema', 'los problemas'], 'Something comes up: "me ha surgido un problema", never "yo surjo".'),
  fluir: EVENT(['el agua', 'las ideas'], 'Water, words or ideas flow: "el agua fluye".'),
  zozobrar: EVENT(['el barco', 'los barcos'], 'A boat or a plan founders: "el barco zozobró".'),
  // Weather: only "it", with no subject.
  llover: WEATHER('Weather: only "it", with no subject (llueve, llovió, está lloviendo), and no command.'),
  nevar: WEATHER('Weather: only "it", with no subject (nieva, nevó, está nevando), and no command.'),
  // No command: nobody can be told to do these.
  nacer: { noTenses: COMMANDS, why: 'Nobody can be told to be born.' },
  // costar is said of people too ("me has costado mucho"), so it keeps every person; only the command is not said.
  costar: { noTenses: COMMANDS, why: 'Nobody is told to cost: "cuesta diez euros", "me cuesta" = I find it hard.' },
  // doler works like gustar (me duele la cabeza), so, like gustar, it has no command. Listed so old command cards go.
  doler: { noTenses: COMMANDS, why: 'Like gustar: what hurts is the subject (me duele la cabeza), so there is no command.' },
  perecer: { noTenses: COMMANDS, why: 'Nobody is told to perish.' },
  parecer: { noTenses: COMMANDS, why: 'Seeming is not something you can be told to do.' },
  funcionar: { noTenses: COMMANDS, why: 'Things work or don\'t: "no funciona", not a command.' },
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
  return u.impersonal ? `Only "it", with no subject: ${forms}.` : `Only "it" and "they": ${forms}.`;
}

/** The English for a person of a verb used in some persons only: "it" (llueve, ocurre) or "they" (ocurren); else null. */
export function onlyPersonsEnglish(inf: string, person: number): string | null {
  const u = VERB_USAGE[inf];
  return u?.persons ? (person === 5 && !u.impersonal ? 'they' : 'it') : null;
}

/** A weather verb: no subject is said with it. */
export function isImpersonal(inf: string): boolean {
  return !!VERB_USAGE[inf]?.impersonal;
}

/** For an event, the subject a drill gives for "it" or "they" (el accidente ___ → ocurrió); null for any other verb. */
export function eventSubject(inf: string, person: number): string | null {
  const s = VERB_USAGE[inf]?.subject;
  return s && (person === 2 || person === 5) ? s[person === 5 ? 1 : 0] : null;
}

/** No subject pronoun is said with it: a weather verb (llueve) or an event (ocurre, never "él ocurre" or "usted ocurre"). */
export function noSubjectPronoun(inf: string): boolean {
  return !!VERB_USAGE[inf]?.persons;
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
