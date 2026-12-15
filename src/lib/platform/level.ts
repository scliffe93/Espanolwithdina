import { BLOCK_BY_ID, firstVerbBlock } from '../../data/blocks';
import { TENSES, type Tense } from '../../data/verbs';
import { CEFR_LEVELS, type Cefr } from '../../types';

// ───────────────────────────────────────────────────────────────
// Level access: the teacher sets a ceiling (A1…C2) per student; the
// student's own app hides tenses, verbs and self-selected levels above
// it. She can also set a lowest level ("from"): then the student's own
// practice, word packs and games start there. Homework the teacher
// assigns always opens, whatever the levels.
// ───────────────────────────────────────────────────────────────

export const levelIdx = (l: Cefr) => CEFR_LEVELS.indexOf(l);

/** True when `level` is at or below the ceiling and at or above the lowest level (none = no limit on that side). */
export function withinLevel(level: Cefr, maxLevel: Cefr | null | undefined, minLevel?: Cefr | null): boolean {
  return (!maxLevel || levelIdx(level) <= levelIdx(maxLevel)) && (!minLevel || levelIdx(level) >= levelIdx(minLevel));
}

/** A level range in words: "B1 to C1", "B2", "B2 and above", "up to A2" or "every level". */
export function levelRangeText(minLevel: Cefr | null | undefined, maxLevel: Cefr | null | undefined): string {
  const min = minLevel ?? null;
  if (min && maxLevel) return min === maxLevel ? min : `${min} to ${maxLevel}`;
  if (min) return `${min} and above`;
  return maxLevel ? `up to ${maxLevel}` : 'every level';
}

/** The teacher's lowest level for a student, or null when she set none. A1 is a real lowest level: the student starts there. */
export const floorOf = (s: { minLevel?: Cefr | null } | null | undefined): Cefr | null => (s?.minLevel && levelIdx(s.minLevel) >= 0 ? s.minLevel : null);

/**
 * The level a student is working at, as both the student and the teacher see it. Without a lowest level: the
 * teacher's ceiling, else the level she last confirmed, else the student's own. With one, the level she last
 * confirmed (else the student's own) kept inside the range: never below "from", never above "up to". So a new
 * student set to B1–C1 starts at B1, and one placed at B2 with only "from A2" stays at B2.
 */
export function workingLevel(s: { maxLevel?: Cefr | null; minLevel?: Cefr | null; verified?: { level: Cefr } } | null | undefined, own: Record<string, Cefr> | null | undefined): { level: Cefr; from: 'teacher' | 'confirmed' | 'own' } {
  const min = floorOf(s);
  if (!s || !min) return { level: s?.maxLevel ?? s?.verified?.level ?? overallLevel(own), from: s?.maxLevel ? 'teacher' : s?.verified?.level ? 'confirmed' : 'own' };
  const base = s.verified?.level ?? overallLevel(own);
  const level = levelIdx(base) < levelIdx(min) ? min : s.maxLevel && levelIdx(base) > levelIdx(s.maxLevel) ? s.maxLevel : base;
  return { level, from: level !== base ? 'teacher' : s.verified?.level ? 'confirmed' : 'own' };
}

/** With a lowest level, the verb gym opens on the first tense of that level (C1 and C2 have none of their own: the first B2 one). */
export function firstTenseFrom(min: Cefr): Tense {
  // The highest level that has tenses, at or below `min`; then its first tense in the list's teaching order.
  const lv = TENSES.map((t) => t.minLevel).filter((l) => levelIdx(l) <= levelIdx(min)).reduce<Cefr>((a, l) => (levelIdx(l) > levelIdx(a) ? l : a), 'A1');
  return TENSES.find((t) => t.minLevel === lv)!.id;
}

/** One level for a learner from their six skill levels: the middle one. */
export function overallLevel(levels: Record<string, Cefr> | null | undefined): Cefr {
  const sorted = Object.values(levels ?? {}).map(levelIdx).filter((i) => i >= 0).sort((a, b) => a - b);
  return sorted.length ? CEFR_LEVELS[sorted[Math.floor(sorted.length / 2)]] : 'A1';
}

/** The level above, or null at the top. */
export const nextLevel = (l: Cefr): Cefr | null => CEFR_LEVELS[levelIdx(l) + 1] ?? null;

/** The settings row id for a student (one row per student). */
export const settingsId = (studentId: string) => `student-${studentId}`;

// ───────────────────────────────────────────────────────────────
// Gradual release: instead of opening a whole level at once, the
// teacher releases blocks of verbs and words. With it on, the student's
// own practice only draws on released blocks. Assigned homework is
// never restricted.
// ───────────────────────────────────────────────────────────────

export interface ReleaseSettings { stepped?: boolean; unlocked?: string[]; /** Verbs released one by one, from blocks not yet released whole. */ verbs?: string[]; minLevel?: Cefr | null }

/** The verbs a student may practise on their own: null = no restriction. Never empty, so practice always has something to offer (the first block at their lowest level). */
export function allowedVerbs(s: ReleaseSettings | null | undefined): Set<string> | null {
  if (!s?.stepped) return null;
  const blocks = (s.unlocked ?? []).map((id) => BLOCK_BY_ID[id]).filter((b) => b?.kind === 'verbs');
  const one = (s.verbs ?? []).filter(Boolean);
  return new Set([...(blocks.length || one.length ? blocks : [firstVerbBlock(s.minLevel)]).flatMap((b) => b.items), ...one]);
}

/** The word packs a student may add on their own: null = no restriction. */
export function allowedPacks(s: ReleaseSettings | null | undefined): Set<string> | null {
  if (!s?.stepped) return null;
  return new Set((s.unlocked ?? []).filter((id) => BLOCK_BY_ID[id]?.kind === 'words'));
}
