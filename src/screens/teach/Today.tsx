import { LessonRequests } from './Availability';
import { NotificationsCard } from '../../components/NotificationsCard';
import { motion } from 'motion/react';
import { InvoiceNudge } from './InvoiceNudge';
import { SupportReminders } from './StudentSupport';
import { LessonBrief, lastLessonBefore } from './LessonBrief';
import { levelReadiness, shouldSuggest } from '../../lib/levelUp';
import { overallLevel } from '../../lib/platform/level';
import { useMemo, useState } from 'react';
import { DinaArt } from '../../components/Dina';
import { Sheet } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { usePlatform, usePlatformQuery } from '../../lib/platform/context';
import { fmtDate, utcIsoToZoned, zoneLabel } from '../../lib/platform/time';
import type { Booking, Homework } from '../../lib/platform/types';
import { navigate } from '../../lib/router';
import { useStore } from '../../lib/store';
import { BookingForm, type BookingPrefill } from './BookingForm';
import { HomeworkAssignForm } from './HomeworkAssignForm';
import { HomeworkReview } from './HomeworkReview';
import { dayRangeUtc, placeInZone, shiftDate, todayIn } from './calendarMath';
import { studentInsight, studyAgo } from './insights';
import { ActivityList, Avatar, ConfirmButton, DemoChip, ErrorText, HomeworkRow, byHandedIn, useLessonLabel, LessonCard, LessonRow, Loading, Section, nameOf, openStudent, toneFor, useAction, useStudents, useViewZone } from './shared';
import { fmtTime } from '../../lib/platform/time';

function greeting(hour: number): string {
  if (hour < 6) return 'Buenas noches';
  if (hour < 13) return 'Buenos días';
  if (hour < 20) return 'Buenas tardes';
  return 'Buenas noches';
}

/** Dina's home: today's lessons, the week ahead, homework to review, who needs support, what students did. */
export function Today() {
  const { backend, me } = usePlatform();
  const { notify } = useStore();
  const [zone] = useViewZone();
  const nowIso = new Date().toISOString();
  const today = todayIn(zone);
  const range = useMemo(() => dayRangeUtc(today, shiftDate(today, 7), zone), [today, zone]);
  const students = useStudents();
  const bookings = usePlatformQuery((b) => b.bookings({ from: range.from, to: range.to }), [range.from, range.to]);
  const homework = usePlatformQuery((b) => b.homework());
  // Lessons of the last month, to know when each student's previous lesson was (the brief covers the time since).
  const past = usePlatformQuery((b) => b.bookings({ from: new Date(Date.parse(range.from) - 35 * 86_400_000).toISOString(), to: range.from }), [range.from]);
  const briefFor = (b: Booking, open: boolean) => (b.status === 'scheduled' && students.data && homework.data
    ? <>
        <LessonBrief name={people.find((p) => p.id === b.studentId)?.firstName ?? 'them'} state={progress[b.studentId] ?? null} homework={homework.data.filter((h) => h.studentId === b.studentId)} since={lastLessonBefore([...(past.data ?? []), ...(bookings.data ?? [])], b.studentId, Date.parse(b.startsAt))} startOpen={open} />
        <SupportReminders tips={settings.data?.[people.findIndex((p) => p.id === b.studentId)]?.supportTips} className="mt-2" />
      </>
    : null);
  const activity = usePlatformQuery((b) => b.activity({ limit: 12 }));
  const { run, busy, error } = useAction();
  const [booking, setBooking] = useState<{ open: boolean; edit?: Booking; prefill?: BookingPrefill }>({ open: false });
  const [assign, setAssign] = useState<{ open: boolean; ids?: string[] }>({ open: false });
  const [review, setReview] = useState<Homework | null>(null);
  const [shown, setShown] = useState<Booking | null>(null);
  const [helpId, setHelpId] = useState<string | null>(null);
  const lessonOf = useLessonLabel();

  const people = students.data?.people ?? [];
  const progress = students.data?.progress ?? {};
  const todays = (bookings.data ?? []).filter((b) => placeInZone(b.startsAt, zone).date === today);
  const upcoming = (bookings.data ?? []).filter((b) => placeInZone(b.startsAt, zone).date > today && b.status === 'scheduled');
  const awaiting = (homework.data ?? []).filter((h) => h.status === 'submitted').sort((a, b) => (b.result?.completedAt ?? '').localeCompare(a.result?.completedAt ?? ''));
  const insights = people.map((p) => studentInsight(p, progress[p.id] ?? null, homework.data ?? [], bookings.data ?? []));
  const needSupport = insights.filter((i) => i.support.length);
  const hour = Number(utcIsoToZoned(nowIso, zone).time.slice(0, 2));
  // Students the app thinks are ready for the next level. It only suggests: she confirms on the student's page.
  const ids = people.map((p) => p.id).join(',');
  const settings = usePlatformQuery((b) => Promise.all(people.map((p) => b.studentSettings(p.id).catch(() => null))), [ids]);
  const movers = people.map((p, i) => {
    const st = progress[p.id]; const set = settings.data?.[i] ?? null;
    if (!st || !settings.data) return null;
    const r = levelReadiness(st, set?.maxLevel ?? set?.verified?.level ?? overallLevel(st.profile?.levels));
    return shouldSuggest(r, set?.notYet) ? { p, r } : null;
  }).filter((x): x is NonNullable<typeof x> => !!x);

  const setStatus = async (b: Booking, status: Booking['status'], title: string) => {
    if (!backend) return;
    const saved = await run(() => (status === 'cancelled' ? backend.cancelBooking(b.id) : backend.updateBooking(b.id, { status })), people, zone);
    if (saved) { notify(title, saved.topic); setShown(null); }
  };

  const lessonActions = (b: Booking) => (
    <>
      <button type="button" className="ctrl" onClick={() => openStudent(b.studentId)}><Icon name="user" size={14} /> Open student</button>
      {b.status === 'scheduled' && <button type="button" className="ctrl" onClick={() => navigate('teach/room')}><Icon name="video" size={14} /> Lesson room</button>}
      {b.status === 'scheduled' && placeInZone(b.startsAt, zone).date <= today && <button type="button" className="ctrl" disabled={busy} onClick={() => setStatus(b, 'completed', 'Lesson marked as completed')}><Icon name="check" size={14} /> Mark completed</button>}
      {b.status === 'scheduled' && <ConfirmButton confirmLabel="Yes, cancel" disabled={busy} onConfirm={() => setStatus(b, 'cancelled', 'Lesson cancelled')}><Icon name="x" size={14} /> Cancel</ConfirmButton>}
    </>
  );

  return (
    <div>
      <motion.header initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="hidden sm:block"><DinaArt size={64} expression="beam" /></span>
          <div>
            <p className="eyebrow mb-1">{fmtDate(nowIso, zone)} · {zoneLabel(zone)}</p>
            <h1 className="text-[28px] font-semibold leading-[1.05] sm:text-[36px]">{greeting(hour)}, {me?.firstName ?? 'Dina'}</h1>
            <p className="mt-1 text-sm text-ink-soft sm:text-base" aria-live="polite">
              {bookings.data ? `${todays.length} lesson${todays.length === 1 ? '' : 's'} today` : 'Loading your day…'}
              {homework.data ? ` · ${awaiting.length} homework to review` : ''}
              {needSupport.length ? ` · ${needSupport.length} student${needSupport.length === 1 ? '' : 's'} to check on` : ''}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DemoChip />
          <button type="button" className="btn-primary !px-4 !py-2 !text-sm" onClick={() => setBooking({ open: true })} data-testid="book-lesson"><Icon name="calendar" size={16} /> Book a lesson</button>
          <button type="button" className="btn-ghost !px-4 !py-2 !text-sm" onClick={() => setAssign({ open: true })} data-testid="assign-homework"><Icon name="book" size={16} /> Assign homework</button>
        </div>
      </motion.header>
      <NotificationsCard compact />
      <InvoiceNudge />
      <LessonRequests people={people} zone={zone} className="mb-4" />

      <ErrorText error={error} />

      <div className="mt-2 grid gap-4 lg:grid-cols-[1.35fr_1fr]">
        <div className="grid min-w-0 content-start gap-4">
          <Section title="Today’s lessons" eyebrow="Hoy" right={<button type="button" className="ctrl" onClick={() => navigate('teach/calendar')}><Icon name="calendar" size={14} /> Calendar</button>}>
            {!bookings.data ? <Loading /> : todays.length ? (
              <div className="grid grid-cols-1 gap-2">
                {todays.map((b, i) => <div key={b.id}><LessonCard b={b} people={people} zone={zone} onEdit={(x) => setBooking({ open: true, edit: x })} actions={lessonActions(b)} />{briefFor(b, i === todays.findIndex((x) => x.status === 'scheduled' && Date.parse(x.startsAt) + x.durationMin * 60_000 > Date.now()))}</div>)}
              </div>
            ) : (
              <p className="text-sm text-ink-mute">No lessons today. <button type="button" className="-my-2 inline-block py-2 font-semibold text-terracotta underline-offset-2 hover:underline" onClick={() => setBooking({ open: true })}>Book one</button> or enjoy the quiet.</p>
            )}
          </Section>

          <Section title="Next 7 days" eyebrow="Upcoming">
            {!bookings.data ? <Loading /> : upcoming.length ? (
              <div className="grid grid-cols-1 gap-2">
                {upcoming.map((b) => <LessonRow key={b.id} b={b} people={people} zone={zone} onOpen={setShown} />)}
              </div>
            ) : <p className="text-sm text-ink-mute">Nothing booked for the coming week yet.</p>}
          </Section>

          <Section title="Homework awaiting review" eyebrow="Deberes" right={awaiting.length ? <span className="rounded-full bg-saffron px-2.5 py-1 text-xs font-bold text-ink">{awaiting.length}</span> : undefined}>
            {!homework.data ? <Loading /> : awaiting.length ? (
              <div className="grid grid-cols-1 gap-2">{[...awaiting].sort(byHandedIn).map((h) => <HomeworkRow key={h.id} h={h} people={people} zone={zone} onOpen={setReview} lesson={lessonOf(h)} compact />)}</div>
            ) : <p className="text-sm text-ink-mute">All caught up — nothing submitted that you haven’t reviewed. <button type="button" className="font-semibold text-terracotta underline-offset-2 hover:underline" onClick={() => navigate('teach/homework')}>See all homework</button></p>}
          </Section>
        </div>

        <div className="grid min-w-0 content-start gap-4">
          <Section title="Students needing support" eyebrow="Check in">
            {!students.data || !homework.data || !bookings.data ? <Loading /> : needSupport.length ? (
              <ul className="grid grid-cols-1 gap-2" data-testid="support-list">
                {needSupport.map((i) => {
                  const tone = toneFor(people, i.person.id);
                  return (
                    <li key={i.person.id}>
                      <button type="button" className={`flex w-full items-center gap-3 rounded-2xl bg-white px-3 py-2 text-left ring-1 transition hover:ring-ink/20 ${tone.ring}`} onClick={() => setHelpId(i.person.id)} data-testid="support-row">
                        <Avatar name={i.person.firstName} tone={tone} size={32} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold">{i.person.firstName} <span className="text-xs font-medium text-ink-mute">· studied {studyAgo(i.daysSinceStudy)}</span></span>
                          <span className="block truncate text-xs text-ink-soft">{i.support[0]}{i.support.length > 1 ? ` · +${i.support.length - 1} more` : ''}</span>
                        </span>
                        <Icon name="arrowRight" size={14} className="shrink-0 text-ink-mute" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="text-sm text-ink-mute"><Icon name="check" size={14} className="mr-1 inline text-olive" />Everyone is on track: studying regularly, accuracy above 60%, no overdue homework.</p>}
          </Section>

          {movers.length > 0 && (
            <Section title="Ready to move up" eyebrow="Suggested by the app">
              <ul className="grid gap-2" data-testid="ready-to-move">
                {movers.map(({ p, r }) => (
                  <li key={p.id} className="flex items-center gap-3 rounded-2xl bg-olive-50 p-3 ring-1 ring-olive/30">
                    <Avatar name={p.firstName} tone={toneFor(people, p.id)} size={36} />
                    <p className="min-w-0 flex-1 text-sm"><b>{p.firstName}</b> looks ready for <b>{r.next}</b>. <span className="text-ink-soft">Check the evidence and confirm.</span></p>
                    <button type="button" className="ctrl" onClick={() => openStudent(p.id)}>Review <Icon name="arrowRight" size={14} /></button>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <Section title="Recent student activity" eyebrow="Live from the app">
            {!activity.data ? <Loading /> : <ActivityList events={activity.data} people={people} />}
          </Section>
        </div>
      </div>

      <Sheet open={!!shown} onClose={() => setShown(null)} title={shown ? `${nameOf(people, shown.studentId)} · ${fmtTime(shown.startsAt, zone)}` : 'Lesson'}>
        {shown && (
          <div className="grid grid-cols-1 gap-1" data-testid="lesson-sheet">
            <LessonCard b={shown} people={people} zone={zone} onEdit={(x) => { setShown(null); setBooking({ open: true, edit: x }); }} actions={lessonActions(shown)} />
            {briefFor(shown, true)}
          </div>
        )}
      </Sheet>
      {(() => {
        const i = needSupport.find((x) => x.person.id === helpId);
        return (
          <Sheet open={!!i} onClose={() => setHelpId(null)} title={i ? `Check in with ${i.person.firstName}` : 'Check in'}>
            {i && (
              <div className="grid gap-4" data-testid="support-sheet">
                <p className="text-sm text-ink-mute">Last studied {studyAgo(i.daysSinceStudy)}.</p>
                <ul className="grid gap-2 text-sm text-ink-soft">
                  {i.support.map((x) => <li key={x} className="flex gap-2"><Icon name="info" size={15} className="mt-0.5 shrink-0 text-terracotta" /> {x}</li>)}
                </ul>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="ctrl" onClick={() => { setHelpId(null); setAssign({ open: true, ids: [i.person.id] }); }}><Icon name="book" size={14} /> Assign homework</button>
                  <button type="button" className="ctrl" onClick={() => { setHelpId(null); setBooking({ open: true, prefill: { studentId: i.person.id } }); }}><Icon name="calendar" size={14} /> Book a lesson</button>
                  <button type="button" className="ctrl" onClick={() => { setHelpId(null); openStudent(i.person.id); }}><Icon name="user" size={14} /> Open profile</button>
                </div>
              </div>
            )}
          </Sheet>
        );
      })()}
      <BookingForm open={booking.open} onClose={() => setBooking({ open: false })} people={people} booking={booking.edit} prefill={booking.prefill} viewZone={zone} />
      <HomeworkAssignForm open={assign.open} onClose={() => setAssign({ open: false })} people={people} progress={progress} initialStudentIds={assign.ids} viewZone={zone} />
      <HomeworkReview homework={review} people={people} viewZone={zone} onClose={() => setReview(null)} />
    </div>
  );
}
