import type { LessonPlan, LessonWork } from '../../../supabase/functions/_shared/lesson';
import type { Availability, LessonRequest } from '../../../supabase/functions/_shared/availability';
export type { Availability, LessonFormat, LessonRequest, RequestStatus, Slot, WeeklyHours, BlockedTime } from '../../../supabase/functions/_shared/availability';
export type { LessonBlock, LessonPlan, LessonWork, LessonAnswer, BlockType } from '../../../supabase/functions/_shared/lesson';
// ───────────────────────────────────────────────────────────────
// Learning with Dina — teaching platform data model.
// Shared by the local demo workspace (IndexedDB) and the cloud backend.
// All timestamps are ISO-8601 strings in UTC; `tz` records the IANA
// zone a lesson was scheduled in, so it can be shown as intended.
// ───────────────────────────────────────────────────────────────

import type { Cefr, LearningSupport } from '../../types';
import type { Tense } from '../../data/verbs';
import type { MaterialSet } from '../material';
import type { GrammarMode } from '../../data/grammar';

export type Role = 'student' | 'teacher' | 'admin';

export interface Person {
  id: string;
  username: string;
  firstName: string;
  role: Role;
  /** True for the prototype's fictional people (Dina, Sam, Anneka). */
  demo?: boolean;
}

export type BookingFormat = 'online' | 'in-person';
export type BookingStatus = 'scheduled' | 'cancelled' | 'completed';

export interface Booking {
  id: string;
  teacherId: string;
  studentId: string;
  startsAt: string;
  durationMin: number;
  tz: string;
  format: BookingFormat;
  /** Meeting link (online) or address (in person). */
  location: string;
  topic: string;
  prepNotes: string;
  status: BookingStatus;
  createdAt: string;
  updatedAt: string;
}

export type BookingInput = Omit<Booking, 'id' | 'teacherId' | 'status' | 'createdAt' | 'updatedAt'>;

export type HomeworkKind = 'vocabulary' | 'verbs' | 'grammar' | 'speaking' | 'listening' | 'story' | 'written' | 'material';

/** What the student actually does — maps onto an existing activity in the app. */
export interface HomeworkActivity {
  kind: HomeworkKind;
  title: string;
  /** verbs / grammar: infinitives to drill (empty = let the app choose). */
  verbs?: string[];
  tense?: Tense;
  /** grammar: which drill (ser vs estar, por vs para, preterite vs imperfect, subjunctive, if-sentences). */
  mode?: GrammarMode;
  /** story: a scene id (e.g. 'piso', 'val-piso'). */
  sceneId?: string;
  /** listening / vocabulary: an arcade game. */
  game?: 'metro' | 'order' | 'swipe' | 'serestar' | 'penalty' | 'derbi' | 'lineup';
  /** vocabulary: review the memory deck. */
  review?: boolean;
  /** vocabulary: a level word pack to add to the deck and review (VOCAB_PACKS id). */
  pack?: string;
  /** written / speaking: the prompt the student answers. */
  prompt?: string;
  /** written: minimum words; speaking: expect a recording. */
  minWords?: number;
  /** material: exercises built from the teacher's own document or text. */
  material?: MaterialSet;
  /** The teacher's own files (PDFs, photos of a page): explanations to learn from and the questions to answer. */
  files?: HomeworkFile[];
}

/** A file the teacher uploaded. The file itself lives in the file store; this is what points at it. */
export interface FileRef { id: string; name: string; mime: string; size: number }
/** 'learning' explains something and stays in the student's learning bank; 'questions' is the work to do. */
export type FileRole = 'learning' | 'questions';
export interface HomeworkFile extends FileRef { role: FileRole }
/** What the teacher can upload: PDFs, photos, Word, PowerPoint and Excel files, and plain text. */
export const FILE_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/msword', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel', 'text/plain'];
export const FILE_MAX_BYTES = 20 * 1024 * 1024;
const BY_ENDING: Record<string, string> = { pdf: FILE_TYPES[0], jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', heif: 'image/heif', docx: FILE_TYPES[7], doc: 'application/msword', pptx: FILE_TYPES[9], ppt: 'application/vnd.ms-powerpoint', xlsx: FILE_TYPES[11], xls: 'application/vnd.ms-excel', txt: 'text/plain' };
/** The kind of a chosen file. Some devices give no type (or a vague one) for Word files and iPad photos, so the name's ending decides. */
export function fileMime(file: { name: string; type: string }): string {
  const byName = BY_ENDING[file.name.toLowerCase().split('.').pop() ?? ''];
  return byName ?? (FILE_TYPES.includes(file.type) ? file.type : '');
}
/** How a file is shown in the page: drawn (pdf, image, word, text) or offered as a download only. */
export function fileKind(mime: string): 'pdf' | 'image' | 'word' | 'text' | 'other' {
  if (mime === 'application/pdf') return 'pdf';
  if (mime.startsWith('image/')) return 'image';
  if (mime === FILE_TYPES[7]) return 'word';
  if (mime === 'text/plain') return 'text';
  return 'other';
}
export const FILE_KIND_LABEL: Record<string, string> = { 'application/pdf': 'PDF', 'application/msword': 'Word', [FILE_TYPES[7]]: 'Word', [FILE_TYPES[9]]: 'PowerPoint', 'application/vnd.ms-powerpoint': 'PowerPoint', [FILE_TYPES[11]]: 'Excel', 'application/vnd.ms-excel': 'Excel', 'text/plain': 'Text' };
export const FILE_ID = /^f-[A-Za-z0-9-]{8,60}$/;

/** One item in a student's learning bank: an explanation from the teacher that stays there to come back to. */
export interface Resource {
  id: string;
  teacherId: string;
  studentId: string;
  title: string;
  file: FileRef;
  createdAt: string;
}

export type HomeworkStatus = 'assigned' | 'submitted' | 'reviewed';

/** One answer the student gave inside an activity, kept so the teacher can go through the work item by item. */
export interface ResultItem {
  /** What was asked: a pronoun and verb, a sentence with a gap, a word to recall, a line to reply to. */
  prompt: string;
  /** The right answer, when the activity knows it. */
  expected?: string;
  /** What the student answered. */
  given: string;
  correct: boolean;
  /** The app's diagnosis of the slip (an ErrorCategory) when wrong. */
  category?: string;
}

export interface HomeworkResult {
  completedAt: string;
  /** 0..1 when the activity scores itself. */
  score?: number;
  attempts?: number;
  correct?: number;
  /** Short machine-made summary, e.g. "9/12 correct · mixed up ser/estar twice". */
  summary?: string;
  /** Written answer (written / speaking homework). */
  text?: string;
  /** Recording id in the device's IndexedDB (speaking homework; stays on the device). */
  recordingId?: string;
  /** The answers, in order (capped at 60), for the teacher's marking. */
  items?: ResultItem[];
}

/** The teacher's note on one answer in the result's item list. */
export interface MarkedItem {
  /** Index into HomeworkResult.items. */
  index: number;
  /** Overrides the app's verdict when set (the teacher accepts an answer the app rejected, or the reverse). */
  ok?: boolean;
  comment?: string;
}

/** A correction to a passage of written or spoken work. */
export interface Correction {
  /** The student's words, quoted exactly. */
  quote: string;
  /** What it should be (empty for a highlight with no correction, such as "well done" in green). */
  correction: string;
  note?: string;
  category?: FocusTag;
  /** The highlight colour the teacher chose (red when not set). */
  colour?: import('./marking').HighlightColour;
  /** An emoji the teacher put on it. */
  emoji?: string;
}

/** The teacher's marking of one piece of homework. */
export interface Marking {
  at: string;
  /** The teacher's mark, 0..1 (shown as a percentage). */
  score?: number;
  /** A free grade label such as "B+" or "8/10". */
  grade?: string;
  items?: MarkedItem[];
  corrections?: Correction[];
}

export interface Homework {
  id: string;
  teacherId: string;
  studentId: string;
  activity: HomeworkActivity;
  instructions: string;
  assignedAt: string;
  dueAt: string;
  status: HomeworkStatus;
  result?: HomeworkResult;
  feedback?: { body: string; at: string };
  /** The teacher's marking (score or grade, per-answer notes, corrections). */
  marking?: Marking;
  /** The student sent this in on their own (exam practice writing); the teacher did not set it. */
  selfSet?: boolean;
  /** Set when the item belongs to a generated weekly plan; `adaptive` marks items the app added from results. */
  plan?: { week: string; goal?: string; day?: number; adaptive?: 'retry' | 'stretch'; sourceId?: string };
}

export type FeedbackKind = 'comment' | 'correction' | 'recommendation' | 'debrief';

/** Things a lesson can surface that the week's work should target. */
export type FocusTag = 'person-agreement' | 'accents' | 'stem-change' | 'irregular-verbs' | 'ser-estar' | 'vocabulary' | 'listening' | 'speaking' | 'pronunciation' | 'spelling' | 'confidence' | 'gender-agreement' | 'tense-choice' | 'prepositions' | 'word-order' | 'punctuation';
export const FOCUS_TAG_LABEL: Record<FocusTag, string> = {
  'person-agreement': 'Verb endings (person agreement)', accents: 'Accents', 'stem-change': 'Stem changes (e→ie, o→ue)', 'irregular-verbs': 'Irregular verbs', 'ser-estar': 'Ser vs estar',
  vocabulary: 'Vocabulary', listening: 'Listening', speaking: 'Speaking', pronunciation: 'Pronunciation', spelling: 'Spelling / writing', confidence: 'Confidence',
  'gender-agreement': 'Gender and number agreement', 'tense-choice': 'Choosing the right tense', prepositions: 'Prepositions (a, de, en, por, para)', 'word-order': 'Word order', punctuation: 'Punctuation and capitals',
};

/** The teacher's notes after a lesson. Drives the generated weekly plan. */
export interface LessonDebrief {
  lessonDate: string; // YYYY-MM-DD
  covered: { tenses: Tense[]; verbs: string[]; themes: string[]; sceneId?: string };
  wentWell: string;
  toFix: FocusTag[];
  goals: string[];
  minutesPerDay: number;
  /** Week the plan was generated for (YYYY-MM-DD of its Monday). */
  planWeek: string;
}

export interface Feedback {
  id: string;
  teacherId: string;
  studentId: string;
  kind: FeedbackKind;
  body: string;
  createdAt: string;
  /** Present when kind = 'debrief'. */
  debrief?: LessonDebrief;
}

export type ActivityType = 'chapter' | 'practice' | 'game' | 'review' | 'homework' | 'lesson' | 'login';

/** A line in "recent student activity". */
export interface ActivityEvent {
  id: string;
  studentId: string;
  at: string;
  type: ActivityType;
  label: string;
}

// ── Invoicing ────────────────────────────────────────────────────

export type InvoiceStatus = 'draft' | 'sent' | 'paid' | 'void';

export interface InvoiceLine {
  description: string;
  qty: number;
  /** In the invoice currency, per unit. */
  unitPrice: number;
  /** The lesson this line bills, if any (prevents double billing). */
  bookingId?: string;
}

export interface Invoice {
  id: string;
  teacherId: string;
  studentId: string;
  /** e.g. "LWD-2026-0007". */
  number: string;
  issuedAt: string; // YYYY-MM-DD
  dueAt: string; // YYYY-MM-DD
  currency: string; // ISO 4217, e.g. GBP, EUR
  lines: InvoiceLine[];
  /** Absolute discount in the invoice currency. */
  discount: number;
  total: number;
  status: InvoiceStatus;
  paidAt?: string; // YYYY-MM-DD
  paymentMethod?: string;
  notes?: string;
  paymentInstructions?: string;
  /** The student has told the teacher they paid (awaiting the teacher's confirmation). Cleared by nothing: it stays as a record once the invoice is marked paid. */
  paymentReported?: PaymentReport;
  /** The teacher said this invoice did not pay for lessons (so it is not offered for the lesson count). */
  noLessons?: boolean;
  createdAt: string;
  updatedAt: string;
}

/** A student's "I've paid this" notice on an invoice. */
export interface PaymentReport { at: string; method?: string; note?: string }

/** A lesson package the teacher sells: N lessons of M minutes for a price. */
export interface LessonPackage {
  id: string;
  name: string;
  lessons: number;
  minutesPerLesson: number;
  price: number;
  /** Months the package stays valid after purchase (0 = no expiry). */
  validMonths: number;
}

/** A package bought by a student: credits that taught lessons consume. */
export interface Credit {
  id: string;
  teacherId: string;
  studentId: string;
  packageId?: string;
  name: string;
  lessons: number;
  minutesPerLesson: number;
  price: number;
  currency: string;
  purchasedAt: string; // YYYY-MM-DD
  expiresAt?: string; // YYYY-MM-DD
  invoiceId?: string;
  note?: string;
  createdAt: string;
}

/** The teacher's invoicing settings (one row, hers). */
export interface TeacherConfig {
  businessName: string;
  address: string;
  currency: string;
  /** Default rate for a 60-minute lesson. */
  hourlyRate: number;
  /** Days until an invoice is due. */
  dueDays: number;
  invoicePrefix: string;
  nextNumber: number;
  paymentInstructions: string;
  footer: string;
  /** Packages the teacher offers. */
  packages: LessonPackage[];
  /** When students may ask for lessons (weekly hours, blocked dates, lesson length…). */
  availability?: Availability;
}

export const DEFAULT_TEACHER_CONFIG: TeacherConfig = { businessName: 'Learning with Dina', address: '', currency: 'GBP', hourlyRate: 35, dueDays: 14, invoicePrefix: 'LWD', nextNumber: 1, paymentInstructions: '', footer: 'Thank you — ¡gracias!', packages: [] };

/** What a student may open on their own, set by the teacher from the student's profile. One row per student. */
export interface StudentSettings {
  /** `student-<studentId>` */
  id: string;
  studentId: string;
  teacherId?: string;
  /** Highest CEFR level of work the student can open by themselves (null = no ceiling). Homework the teacher assigns is always available. */
  maxLevel: Cefr | null;
  /** Lowest level ("from"): the student's own practice, word packs and games start here. Unset (or A1) = no lowest level. */
  minLevel?: Cefr;
  note?: string;
  /** Gradual release: when true the student's own practice only uses the verb and word blocks in `unlocked` (see data/blocks.ts). */
  stepped?: boolean;
  /** Released block ids. */
  unlocked?: string[];
  /** Verbs the teacher has released one by one, from blocks she has not released whole. */
  verbs?: string[];
  /** The level the teacher last confirmed the student is working at (set when she approves a move up). */
  verified?: { level: Cefr; at: string };
  /** The teacher said "not yet" to the app's suggestion to move up from this level; it is not suggested again for a while. */
  notYet?: { level: Cefr; at: string };
  /** How long the sentences in the student's practice get, 1 to 5. Unset = follows their level. */
  sentence?: number;
  /** What the student loves (ids from data/topics.ts): their practice sentences and some new words come from these. */
  topics?: string[];
  /** Learning support the teacher has switched on for this student (they can still change each one in Settings). */
  support?: LearningSupport;
  /** Reminders for the teacher about how this student learns best (ids from SUPPORT_TIPS in lib/support.tsx). Shown on her lesson notes. */
  supportTips?: string[];
  updatedAt: string;
}

/** Everything the teaching side stores (besides each learner's own AppState). */
export interface PlatformData {
  version: 1;
  people: Person[];
  bookings: Booking[];
  homework: Homework[];
  feedback: Feedback[];
  activity: ActivityEvent[];
  invoices?: Invoice[];
  config?: TeacherConfig;
  credits?: Credit[];
  students?: StudentSettings[];
  lessons?: LessonPlan[];
  library?: LibraryPlan[];
  groups?: LessonGroup[];
  classes?: StudentGroup[];
  lessonWork?: LessonWork[];
  resources?: Resource[];
  requests?: LessonRequest[];
  messages?: import('../../../supabase/functions/_shared/messages').Message[];
  notices?: import('../../../supabase/functions/_shared/messages').Notice[];
  contentRequests?: import('../../../supabase/functions/_shared/contentRequests').ContentRequest[];
}

/**
 * A lesson plan in the teacher's library: filed by level, not yet tied to a student. An uploaded plan arrives here
 * as "to review"; once the teacher has checked it she marks it ready and uses it for any student at that level.
 */
export interface LibraryPlan {
  id: string;
  teacherId: string;
  title: string;
  level: import('../../types').Cefr;
  /** What the lesson is about ("Greetings", "Food", "Preterite"), for finding it again. */
  topic?: string;
  status: 'review' | 'ready';
  blocks: import('../../../supabase/functions/_shared/lesson').LessonBlock[];
  /** The teacher's own notes: timings and steps from the plan. */
  notes: string;
  /** Planned length, when the plan gave timings. */
  minutes?: number;
  /** The language of the instructions in `blocks`: English, both, or Spanish. */
  wording: 'en' | 'both' | 'es';
  /** The file it came from. */
  source?: string;
  /** Saved from a plan kept by another teaching account (that plan's id): this account's own copy of it. */
  copyOf?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * A lesson taught to several students at once. Each student has their own copy of the lesson (and so their own
 * answers); the teacher's screen drives all the copies together and shows everyone's answers side by side.
 */
export interface LessonGroup {
  id: string;
  teacherId: string;
  /** The copies, the first being the one the teacher opens. Every copy has the same parts with the same ids. */
  members: { lessonId: string; studentId: string }[];
  createdAt: string;
}

/** A named group of students the teacher teaches together ("Tuesday beginners"), to pick in one tap. */
export interface StudentGroup { id: string; teacherId: string; name: string; studentIds: string[]; createdAt: string; /** Saved from another teaching account's group (its id). */ copyOf?: string }

export const DEMO_TEACHER_ID = 'demo-dina';
export const DEMO_STUDENT_IDS = { sam: 'demo-sam', anneka: 'demo-anneka' } as const;

export const HOMEWORK_KIND_LABEL: Record<HomeworkKind, string> = {
  vocabulary: 'Vocabulary practice',
  verbs: 'Verb conjugation',
  grammar: 'Grammar exercise',
  speaking: 'Speaking challenge',
  listening: 'Listening comprehension',
  story: 'Storyline chapter',
  written: 'Written homework',
  material: 'From your lesson material',
};
