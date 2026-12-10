// ───────────────────────────────────────────────────────────────
// VIVA domain model. Everything persisted lives in `AppState`.
// ───────────────────────────────────────────────────────────────

export type Cefr = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
export const CEFR_LEVELS: Cefr[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

export type Skill = 'vocabulary' | 'grammar' | 'reading' | 'listening' | 'speaking' | 'verbs';
export const SKILLS: Skill[] = ['vocabulary', 'grammar', 'reading', 'listening', 'speaking', 'verbs'];

export type Region = 'spain' | 'mexico' | 'argentina' | 'colombia';

export type Activity = 'visual' | 'audio' | 'speaking' | 'writing' | 'stories' | 'games';

export type Interest =
  | 'food'
  | 'football'
  | 'fitness'
  | 'music'
  | 'art'
  | 'tech'
  | 'travel'
  | 'nightlife'
  | 'reading'
  | 'cinema'
  | 'nature'
  | 'golf'
  | 'tennis'
  | 'classic-cars';

export type Difficulty =
  | 'verbs'
  | 'listening'
  | 'speaking'
  | 'ser-estar'
  | 'genders'
  | 'vocabulary'
  | 'pronunciation'
  | 'confidence';

export type Reason = 'relocation' | 'career' | 'partner' | 'friends' | 'travel' | 'heritage' | 'challenge';

export interface VoiceNote {
  id: string; // key in the recordings store
  questionId: string;
  transcript?: string;
  createdAt: number;
}

export interface LearnerProfile {
  name: string;
  /** Grammatical agreement Spanish should use for the learner (cansado / cansada). 'x' shows both. */
  gender: 'm' | 'f' | 'x';
  proficiencySelf: 'none' | 'few-words' | 'basic' | 'conversational' | 'advanced';
  destinationCountry: string;
  destinationCity: string;
  relocation: 'moving-soon' | 'within-year' | 'someday' | 'already-there' | 'not-moving';
  interests: Interest[];
  /** What the learner is into, in their own words. Their practice sentences follow it where the app has a matching topic. */
  likes?: string;
  /** Topics the learner picked for themselves (ids from data/topics.ts). */
  topics?: string[];
  career: string;
  socialGoals: ('friends' | 'dating' | 'colleagues' | 'neighbours' | 'family')[];
  reasons: Reason[];
  dailyMinutes: number;
  activities: Activity[];
  difficulties: Difficulty[];
  hasTeacher: boolean;
  region: Region;
  /** The city the learner is living in (drives theme, story and variety). */
  city: import('./data/storyTypes').CityId;
  /** Cities the learner has lived in (passport stamps). */
  citiesVisited: import('./data/storyTypes').CityId[];
  /** Free-text notes the learner gave in typed / voice answers, keyed by question. */
  notes: Record<string, string>;
  voiceNotes: VoiceNote[];
  levels: Record<Skill, Cefr>;
  levelSource: 'zero' | 'self-selected' | 'assessment';
  levelOverridden: boolean;
  createdAt: number;
}

export interface TeacherInfo {
  name: string;
  email: string;
}

/**
 * Learning support: ways the app can make reading, spelling and timing easier. Each can be switched on by the
 * learner in Settings, or by the teacher for a student (the learner's own choice wins). See src/lib/support.tsx.
 */
export interface LearningSupport {
  /** A "Read aloud" button on each question and instruction, and a reading pen for any text. */
  readAloud?: boolean;
  /** Each new question is read out by itself. */
  autoRead?: boolean;
  /** Larger text with more space between letters, words and lines; no italics. */
  easyRead?: boolean;
  /** A soft colour behind the page (absent = none). */
  tint?: 'none' | 'cream' | 'blue' | 'yellow' | 'green' | 'peach';
  /** Timed games and quick questions give half as much time again. */
  moreTime?: boolean;
  /** A small spelling slip counts as right, with the right spelling shown and the letters that differ marked. */
  kindSpelling?: boolean;
  /** Verb answers show their ending in colour; a typed answer wrong only at the end of a word gets one more look. */
  endings?: boolean;
  /** More choosing and saying, less typing, in practice sessions. */
  lessTyping?: boolean;
  /** Shorter practice sets (8 questions instead of 12). */
  shortSets?: boolean;
}

export interface Settings {
  streaksEnabled: boolean;
  guideVoice: boolean;
  showTranslations: 'always' | 'on-tap';
  speechRate: number; // 0.6–1.1
  sound: boolean;
  /** voiceURI of a voice the learner picked for Spanish (empty = best available). */
  voiceURI?: string;
  /** How much of the app's own wording is in Spanish (absent = automatic, following the learner's level). */
  appLanguage?: 'auto' | 'en' | 'some' | 'most' | 'all';
  /** The learner's own learning-support choices. A value set here wins over the teacher's. */
  support?: LearningSupport;
}

/** Spaced-repetition card. Keys: `verb:hablar|present|0` or `vocab:cafe`. */
export interface SrsCard {
  key: string;
  ease: number;
  intervalDays: number;
  due: number; // epoch ms
  reps: number;
  lapses: number;
  attempts: number;
  correct: number;
  lastSeen: number;
  introducedAt: number;
  /** Last memory technique the learner used on this card (for delayed-recall tracking). */
  pendingTechnique?: { technique: MemoryTechnique; at: number };
}

export type MemoryTechnique =
  | 'first-letters'
  | 'association'
  | 'mnemonic'
  | 'origin'
  | 'visual'
  | 'story'
  | 'personal';

export interface TechniqueStats {
  used: number;
  delayedAttempts: number;
  delayedRecalled: number;
}

export type ErrorCategory =
  | 'accents'
  | 'person-agreement'
  | 'stem-change'
  | 'irregular-yo'
  | 'irregular-verb'
  | 'ser-estar'
  | 'register'
  | 'vocabulary'
  | 'spelling'
  | 'auxiliary'
  | 'voseo'
  | 'other';

export interface MistakeRecord {
  at: number;
  key: string;
  expected: string;
  given: string;
  category: ErrorCategory;
  context: string;
}

export interface DayStats {
  date: string; // YYYY-MM-DD (local)
  activeSeconds: number;
  listeningSeconds: number;
  speakingAttempts: number;
  exercisesAttempted: number;
  exercisesCorrect: number;
  lessonsCompleted: number;
  scenesCompleted: string[];
  verbsPracticed: string[];
  tensesPracticed: string[];
  newVocab: string[];
  reviewsDue: number;
  retentionAttempts: number;
  retentionCorrect: number;
  techniquesUsed: MemoryTechnique[];
  mistakes: MistakeRecord[];
}

export interface StoryState {
  completedScenes: string[];
  relationships: Record<string, number>; // characterId → 0..100
  flags: Record<string, boolean | string>;
  /** Scene id → best performance (0..1). */
  sceneScores: Record<string, number>;
}

export interface AchievementUnlock {
  id: string;
  at: number;
}

export interface AppState {
  version: number;
  profile: LearnerProfile | null;
  onboardingDone: boolean;
  teacher: TeacherInfo;
  settings: Settings;
  srs: Record<string, SrsCard>;
  days: Record<string, DayStats>;
  story: StoryState;
  achievements: AchievementUnlock[];
  techniqueStats: Record<MemoryTechnique, TechniqueStats>;
  /** Exercise-type performance, used to adapt practice mix. */
  exerciseStats: Record<string, { attempts: number; correct: number }>;
  seenRecapWeek?: string;
  /** Learner-written personal memory associations, keyed by card key. */
  associations: Record<string, string>;
  /** When each editable section last changed (used to merge devices safely). */
  meta?: { profileAt?: number; settingsAt?: number; teacherAt?: number; changedAt?: number };
  /** Last learning activity, for "Continue learning". */
  resume?: { route: string; label: string; at: number };
  /** Set on a device's guest progress once it has been copied into an account. */
  linkedTo?: string;
  /** Arcade records per game id. */
  games: Record<string, { best: number; plays: number; lastAt: number; bestCombo: number }>;
}

export const STATE_VERSION = 1;
