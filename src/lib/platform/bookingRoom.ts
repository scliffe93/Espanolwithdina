import { bookingDay } from './invoicing';
import { withNotes, partsOf } from './lessonExtras';
import type { Booking, LessonPlan } from './types';
import type { LessonInput } from './backend';

// ───────────────────────────────────────────────────────────────
// Every booked lesson has a lesson room. If the teacher planned a lesson
// for that student on that day, the room is that lesson; otherwise a blank
// one is made the first time it is opened, with just the whiteboard and
// notes. Its id comes from the booking, so it is the same room every time.
// ───────────────────────────────────────────────────────────────

export const roomIdFor = (bookingId: string) => `lesson-bk-${bookingId}`.slice(0, 64);

/** The lesson that is this booking's room, if there is one yet. */
export function roomFor(b: Pick<Booking, 'id' | 'studentId' | 'startsAt' | 'tz'>, lessons: LessonPlan[]): LessonPlan | null {
  const own = lessons.find((l) => l.id === roomIdFor(b.id));
  if (own) return own;
  const day = bookingDay(b);
  // A lesson planned for this student on this day (with parts to teach) is the room.
  return lessons.filter((l) => l.studentId === b.studentId && l.date === day && partsOf(l.blocks).length > 0).sort((x, y) => y.updatedAt.localeCompare(x.updatedAt))[0] ?? null;
}

/** A blank room for a booking: no parts, a place for the student's notes, ready for the whiteboard. */
export function blankRoom(b: Pick<Booking, 'id' | 'studentId' | 'startsAt' | 'tz' | 'topic'>, studentName: string): LessonInput {
  return { id: roomIdFor(b.id), studentId: b.studentId, title: b.topic?.trim() || `Lesson with ${studentName}`, date: bookingDay(b), notes: '', blocks: withNotes([]), live: { on: false, current: null } };
}

/** Opens (and if needed makes) the room for a booking. Returns the lesson id to open. */
export async function openRoom(backend: { lessons(studentId?: string): Promise<LessonPlan[]>; saveLesson(input: LessonInput): Promise<LessonPlan> }, b: Booking, studentName: string): Promise<string> {
  const found = roomFor(b, await backend.lessons(b.studentId));
  if (found) return found.id;
  return (await backend.saveLesson(blankRoom(b, studentName))).id;
}
