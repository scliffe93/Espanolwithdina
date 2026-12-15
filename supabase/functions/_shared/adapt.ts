// ───────────────────────────────────────────────────────────────
// Adaptation rules shared by the server (Edge Function) and the app.
// Pure functions over plain JSON, no imports, so the same rule runs
// wherever a homework result is recorded.
//
// When a plan item is submitted:
//  • score < 0.6 → a shorter "re-try" of the same activity two days later
//    (once per item, never for a re-try itself);
//  • score ≥ 0.9 and the item is a verb drill → a "stretch" item: the next
//    tense (present → progressive → perfect) with the same verbs;
//  • anything else → nothing.
//
// Also the check on a student's level range (levelRangeProblem), so the
// server and the app accept the same "from" and "up to" levels.
// ───────────────────────────────────────────────────────────────

export interface AdaptHomework {
  id: string;
  teacherId: string;
  studentId: string;
  activity: { kind: string; title: string; verbs?: string[]; tense?: string; [k: string]: unknown };
  instructions: string;
  assignedAt: string;
  dueAt: string;
  status: string;
  result?: { score?: number; completedAt?: string; [k: string]: unknown };
  plan?: { week: string; goal?: string; day?: number; adaptive?: 'retry' | 'stretch'; sourceId?: string };
}

// The order follows the Instituto Cervantes curriculum plan: A2 past tenses, then the B1 set, then the B2 set.
const NEXT_TENSE: Record<string, string | undefined> = { present: 'progressive', progressive: 'perfect', perfect: 'preterite', preterite: 'imperfect', imperfect: 'future', imperative: 'negative-imperative', future: 'conditional', conditional: 'subjunctive', subjunctive: 'pluperfect', pluperfect: 'imperfect-subjunctive', 'negative-imperative': undefined, 'imperfect-subjunctive': 'perfect-subjunctive', 'perfect-subjunctive': 'pluperfect-subjunctive', 'pluperfect-subjunctive': 'conditional-perfect', 'conditional-perfect': 'future-perfect', 'future-perfect': undefined };
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const CMD = ['imperative', 'negative-imperative'];
/** Tenses a verb does not have (mirrors `noTenses` in src/data/verbUsage.ts; a test keeps them the same). */
export const NOT_SAID: Record<string, string[] | undefined> = {
  estar: ['progressive'], saber: ['progressive'], querer: ['progressive'], preferir: ['progressive'], poseer: ['progressive'],
  poder: ['progressive', ...CMD], necesitar: ['progressive', ...CMD], deber: ['progressive', ...CMD], valer: ['progressive', ...CMD],
  pertenecer: ['progressive', ...CMD], carecer: ['progressive', ...CMD],
  soler: ['progressive', 'future', 'conditional', 'future-perfect', 'conditional-perfect', ...CMD, 'preterite', 'perfect', 'pluperfect', 'perfect-subjunctive', 'pluperfect-subjunctive'],
  ocurrir: CMD, sobrevenir: CMD, surgir: CMD, costar: CMD, fluir: CMD, zozobrar: CMD, llover: CMD, nevar: CMD,
  nacer: CMD, perecer: CMD, parecer: CMD, funcionar: CMD, doler: CMD,
};
/** The only persons some verbs have: "it" for weather, "it" and "they" for events (mirrors `persons` in src/data/verbUsage.ts). */
export const ONLY_PERSONS: Record<string, number[] | undefined> = {
  llover: [2], nevar: [2], ocurrir: [2, 5], sobrevenir: [2, 5], surgir: [2, 5], fluir: [2, 5], zozobrar: [2, 5],
};
/** Gerunds of the verbs with no present progressive, to spot an old saved answer such as "estoy sabiendo". */
export const NO_PROGRESSIVE_GERUNDS = ['estando', 'sabiendo', 'queriendo', 'prefiriendo', 'poseyendo', 'pudiendo', 'necesitando', 'debiendo', 'valiendo', 'perteneciendo', 'careciendo', 'soliendo'];
/** gustar-type verbs: every form has its pronoun (me duele). Mirrors `pronominal` in src/data (a test keeps them the same). */
export const PRONOMINAL = ['doler', 'gustar'];
/** Lowest level each tense is recommended from (mirrors TENSES in src/data/verbs.ts; a test keeps them the same). */
export const TENSE_MIN_LEVEL: Record<string, string> = { present: 'A1', progressive: 'A1', perfect: 'A2', preterite: 'A2', imperfect: 'A2', imperative: 'A2', future: 'A2', conditional: 'B1', subjunctive: 'B1', pluperfect: 'B1', 'negative-imperative': 'B1', 'perfect-subjunctive': 'B1', 'future-perfect': 'B1', 'imperfect-subjunctive': 'B2', 'pluperfect-subjunctive': 'B2', 'conditional-perfect': 'B2' };

/**
 * Returns the follow-up homework to create for a submitted item, or null. `id` must be supplied by the caller.
 * `opts.maxLevel` is the student's level ceiling set by the teacher: no stretch task is created above it.
 */
export function followUpFor(h: AdaptHomework, nowIso: string, id: string, opts: { maxLevel?: string | null } = {}): AdaptHomework | null {
  if (!h.plan || h.plan.adaptive === 'retry') return null;
  const score = typeof h.result?.score === 'number' ? h.result.score : null;
  if (score === null) return null;
  const due = (days: number) => new Date(Date.parse(nowIso) + days * 86_400_000).toISOString();
  if (score < 0.6) {
    const verbs = Array.isArray(h.activity.verbs) ? h.activity.verbs.slice(0, 3) : undefined;
    return {
      id, teacherId: h.teacherId, studentId: h.studentId, status: 'assigned', assignedAt: nowIso, dueAt: due(2),
      activity: { ...h.activity, title: `Re-try: ${h.activity.title}`, ...(verbs ? { verbs } : {}) },
      instructions: `A shorter go at this one: ${Math.round(score * 100)}% last time. Take it slowly and use "Help me remember" when you are unsure.`,
      plan: { week: h.plan.week, goal: h.plan.goal, adaptive: 'retry', sourceId: h.id },
    };
  }
  if (score >= 0.9 && h.plan.adaptive !== 'stretch' && h.activity.kind === 'verbs') {
    let next = NEXT_TENSE[String(h.activity.tense ?? 'present')];
    // Same verbs, next tense: a verb without that tense is left out, and a drill of only such verbs moves on one more.
    const given = Array.isArray(h.activity.verbs) ? h.activity.verbs : undefined;
    const lacks = (v: string, t: string) => !!NOT_SAID[v]?.includes(t);
    while (next && given?.length && given.every((v) => lacks(v, next!))) next = NEXT_TENSE[next];
    if (!next) return null;
    const tense = next;
    if (opts.maxLevel && LEVELS.indexOf(TENSE_MIN_LEVEL[tense] ?? 'A1') > LEVELS.indexOf(opts.maxLevel)) return null;
    // The title names the verbs ("Verb gym: estar, querer, hablar"): the ones left out go from it too.
    const kept = given?.filter((v) => !lacks(v, tense));
    let title = h.activity.title.replace(/\(([a-z -]+)\)\s*$/i, '').trim();
    if (given && kept && kept.length < given.length) title = title.replace(given.join(', '), kept.join(', '));
    return {
      id, teacherId: h.teacherId, studentId: h.studentId, status: 'assigned', assignedAt: nowIso, dueAt: due(3),
      activity: { ...h.activity, tense, ...(kept ? { verbs: kept } : {}), title: `Stretch: ${title} (${tense})` },
      instructions: `${Math.round(score * 100)}% — excellent. Same verbs, next tense.`,
      plan: { week: h.plan.week, goal: h.plan.goal, adaptive: 'stretch', sourceId: h.id },
    };
  }
  return null;
}

/**
 * A student's level range as the teacher sets it: the ceiling (`maxLevel`, "up to") and the lowest level (`minLevel`,
 * "from") are each a level from A1 to C2 or none, and "from" is not above "up to". Returns what is wrong, or null.
 */
export function levelRangeProblem(minLevel: unknown, maxLevel: unknown): string | null {
  const ok = (l: unknown) => l === undefined || l === null || LEVELS.includes(l as string);
  if (!ok(minLevel) || !ok(maxLevel)) return 'Levels go from A1 to C2.';
  if (minLevel && maxLevel && LEVELS.indexOf(minLevel as string) > LEVELS.indexOf(maxLevel as string)) return '“From” cannot be above “Up to”.';
  return null;
}
