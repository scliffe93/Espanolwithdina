import { RequestLesson } from './RequestLesson';
import { useLevelAccess } from '../../lib/platform/useLevelAccess';
import { NotificationsCard } from '../../components/NotificationsCard';
import { FocusAreas } from '../../components/FocusAreas';
import { MovingUp } from '../../components/MovingUp';
import { RoomCard } from '../room/StudentRoom';
import { focusAreas, lessonPrep } from '../../lib/focus';
import { currentStreak } from '../../lib/analytics';
import { DailyReminder } from '../../components/DailyReminder';
import { motion } from 'motion/react';
import { useState } from 'react';
import { DinaArt } from '../../components/Dina';
import { Icon } from '../../components/Icon';
import { PageHeader, Sheet } from '../../components/ui';
import { totalActiveSeconds } from '../../lib/analytics';
import { levelIndex } from '../../lib/assessmentScore';
import { formatMinutes } from '../../lib/dates';
import { usePlatform, usePlatformQuery } from '../../lib/platform/context';
import { describeActivity, homeworkRoute } from '../../lib/platform/homework';
import { browserZone, fmtTime, relative } from '../../lib/platform/time';
import type { Booking, Feedback, Homework } from '../../lib/platform/types';
import { resumeTarget } from '../../lib/resume';
import { navigate } from '../../lib/router';
import { mastery } from '../../lib/srs';
import { useStore } from '../../lib/store';
import { CEFR_LEVELS, SKILLS, type AppState } from '../../types';
import { downloadIcs, isMeetingLink } from './ics';
import { InvoiceNudge } from '../teach/InvoiceNudge';
import { BalanceCard, useBalance } from '../teach/Packages';
import { DemoChip, ErrorCard, FeedbackItem, LessonDetails, Loading, Section, StudentNav, bookingEnd, buildReminders, homeworkBuckets, nextLesson, useStudentData, type Reminder } from './shared';

// ───────────────────────────────────────────────────────────────
// Student home — "My lessons & homework": reminders, the next lesson,
// continue learning, homework at a glance, Dina's latest feedback and
// the headline numbers of the learner's journey.
// ───────────────────────────────────────────────────────────────


function Reminders({ reminders }: { reminders: Reminder[] }) {
  if (!reminders.length) {
    return <p className="mb-4 text-sm text-ink-mute" data-testid="reminders-empty">Nothing due in the next 24 hours.</p>;
  }
  const tone = (t: Reminder['tone']) => (t === 'now' ? 'bg-terracotta text-white' : t === 'overdue' ? 'bg-terracotta-50 text-terracotta-dark' : 'bg-white text-ink ring-1 ring-ink/10');
  return (
    <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mb-4 rounded-3xl bg-saffron-50 p-4 ring-1 ring-saffron/40" aria-labelledby="reminders-title" data-testid="reminders">
      <p id="reminders-title" className="eyebrow mb-2 !text-ink-soft">Reminders</p>
      <ul className="grid gap-2">
        {reminders.map((r) => (
          <li key={r.id} className="flex items-center gap-3">
            <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${tone(r.tone)}`} aria-hidden><Icon name={r.icon} size={16} /></span>
            <span className="min-w-0 flex-1 text-sm font-medium leading-snug">{r.text}</span>
            <button className="ctrl shrink-0" onClick={r.go}>{r.cta} <Icon name="arrowRight" size={13} /></button>
          </li>
        ))}
      </ul>
    </motion.section>
  );
}

function NextLesson({ b, now }: { b?: Booking; now: number }) {
  const [more, setMore] = useState(false);
  if (!b) {
    return (
      <section className="card flex flex-col p-5" data-testid="next-lesson-empty">
        <p className="eyebrow">My next lesson</p>
        <h2 className="mt-1 text-lg font-semibold">Nothing booked yet</h2>
        <button className="ctrl mt-3 self-start" onClick={() => navigate('student/calendar')}><Icon name="calendar" size={15} /> All lessons</button>
      </section>
    );
  }
  const live = new Date(b.startsAt).getTime() <= now;
  const link = isMeetingLink(b.location);
  const zone = browserZone();
  const day = new Date(b.startsAt).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: zone });
  return (
    <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="relative overflow-hidden rounded-4xl bg-ink p-5 text-cream shadow-lift" aria-labelledby="next-lesson-title" data-testid="next-lesson">
      <div className="pointer-events-none absolute -right-3 -top-3 hidden opacity-90 sm:block" aria-hidden><DinaArt size={80} expression="beam" /></div>
      <p className="eyebrow !text-saffron-light">My next lesson · {live ? 'happening now' : relative(b.startsAt, now)}</p>
      <h2 id="next-lesson-title" className="mt-1 max-w-[24ch] font-display text-2xl font-semibold leading-tight sm:pr-20 sm:text-3xl">{b.topic}</h2>
      <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-cream/80" data-testid="next-lesson-when">
        <span className="inline-flex items-center gap-1.5"><Icon name="calendar" size={14} /> {day} · {fmtTime(b.startsAt, zone)}–{fmtTime(bookingEnd(b), zone)}</span>
        <span className="inline-flex items-center gap-1.5"><Icon name={b.format === 'online' ? 'video' : 'pin'} size={14} /> {b.format === 'online' ? 'Online' : 'Face to face'}</span>
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {link && <a className="btn-primary !py-2" href={b.location.trim()} target="_blank" rel="noopener noreferrer"><Icon name="video" size={16} /> Join</a>}
        <button className="btn-ghost !py-2" onClick={() => setMore(true)} data-testid="next-lesson-details"><Icon name="info" size={16} /> Details</button>
      </div>
      <Sheet open={more} onClose={() => setMore(false)} title="Your next lesson">
        <div className="grid gap-5" data-testid="next-lesson-sheet">
          <LessonDetails b={b} />
          <div className="flex flex-wrap gap-2">
            <button className="ctrl" onClick={() => downloadIcs(b)} data-testid="add-to-calendar"><Icon name="download" size={15} /> Add to my calendar</button>
            <button className="ctrl" onClick={() => { setMore(false); navigate('student/calendar'); }}><Icon name="calendar" size={15} /> All lessons</button>
          </div>
        </div>
      </Sheet>
    </motion.section>
  );
}

function ContinueLearning({ state }: { state: AppState }) {
  const resume = state.onboardingDone ? resumeTarget(state) : null;
  return (
    <section className="card flex flex-col p-5" data-testid="continue-learning">
      <p className="eyebrow">Continue learning</p>
      <h2 className="mt-1 text-lg font-semibold leading-snug">{resume ? resume.label : 'Set up your learner profile'}</h2>
      {!resume && <p className="mt-1 text-sm text-ink-soft">Two minutes, and your city, stories, verbs and games open up.</p>}
      <button className="btn-primary mt-3 self-start !py-2 sm:mt-auto" onClick={() => navigate(resume ? resume.href : 'welcome')}>
        {resume ? <><Icon name="play" size={16} filled /> Continue</> : <>Get started <Icon name="arrowRight" size={16} /></>}
      </button>
    </section>
  );
}

function HomeworkGlance({ buckets, now }: { buckets: ReturnType<typeof homeworkBuckets>; now: number }) {
  const counts = [
    { label: 'overdue', value: buckets.overdue.length, cls: 'bg-terracotta-50 text-terracotta-dark' },
    { label: 'due soon', value: buckets.dueSoon.length, cls: 'bg-saffron-50 text-ink' },
    { label: 'awaiting feedback', value: buckets.submitted.length, cls: 'bg-cream-100 text-ink-soft' },
    { label: 'reviewed', value: buckets.reviewed.length, cls: 'bg-olive-50 text-olive' },
  ].filter((c) => c.value);
  return (
    <Section eyebrow="Deberes" title="My homework" right={<button className="ctrl" onClick={() => navigate('student/homework')}>All <Icon name="arrowRight" size={13} /></button>}>
      {counts.length > 0 && (
        <p className="-mt-1 mb-3 flex flex-wrap gap-1.5" data-testid="homework-counts">
          {counts.map((c) => <span key={c.label} className={`rounded-full px-2.5 py-1 text-xs font-semibold ${c.cls}`}>{c.value} {c.label}</span>)}
        </p>
      )}
      {buckets.todo.length ? (
        <ul className="grid grid-cols-1 gap-2">
          {buckets.todo.slice(0, 3).map((h) => {
            const late = new Date(h.dueAt).getTime() < now;
            return (
              <li key={h.id} className="flex items-center gap-3 rounded-2xl bg-white/70 px-3 py-2.5 ring-1 ring-ink/5">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{h.activity.title}</p>
                  <p className={`truncate text-xs ${late ? 'font-semibold text-terracotta-dark' : 'text-ink-mute'}`}>{describeActivity(h.activity)} · due {relative(h.dueAt, now)}</p>
                </div>
                <button className="btn-primary shrink-0 !px-4 !py-2 text-sm" onClick={() => navigate(homeworkRoute(h))} data-testid={`hw-start-${h.id}`}>Start</button>
              </li>
            );
          })}
          {buckets.todo.length > 3 && <li><button className="text-sm font-semibold text-terracotta" onClick={() => navigate('student/homework')}>+ {buckets.todo.length - 3} more to do</button></li>}
        </ul>
      ) : (
        <p className="text-sm text-ink-mute">Nothing to do right now.</p>
      )}
    </Section>
  );
}

function LatestFeedback({ list, now }: { list: Feedback[]; now: number }) {
  return (
    <Section eyebrow="De Dina" title="Feedback from Dina" right={<button className="ctrl" onClick={() => navigate('student/feedback')}>{list.length > 1 ? `All ${list.length}` : 'All'} <Icon name="arrowRight" size={13} /></button>}>
      {list.length ? <ul className="grid grid-cols-1 gap-2">{list.slice(0, 1).map((f, i) => <FeedbackItem key={f.id} f={f} now={now} index={i} clamp />)}</ul> : <p className="text-sm text-ink-mute">No feedback yet. Dina’s notes appear here after a lesson.</p>}
    </Section>
  );
}

function journeyNumbers(state: AppState, level: string) {
  const p = state.profile;
  const idx = p ? SKILLS.map((s) => levelIndex(p.levels[s])).sort((a, b) => a - b) : [];
  return {
    // The one level shown everywhere: the teacher's when she has set or confirmed it, else the learner's own.
    level: p ? level || CEFR_LEVELS[idx[Math.floor(idx.length / 2)]] : '—',
    active: formatMinutes(totalActiveSeconds(state)),
    lessons: Object.values(state.days).reduce((a, d) => a + d.lessonsCompleted, 0),
    vocab: Object.values(state.srs).filter((c) => c.key.startsWith('vocab:') && mastery(c) === 'mastered').length,
  };
}

/** Hours with one decimal once there is an hour, so the number fits a small tile. */
function shortTime(seconds: number): string {
  const min = Math.round(seconds / 60);
  return min < 60 ? `${min} min` : `${(min / 60).toFixed(1).replace(/\.0$/, '')} h`;
}

function Journey({ state }: { state: AppState }) {
  const access = useLevelAccess();
  const n = journeyNumbers(state, access.level);
  const nums = [
    { label: 'Level', value: n.level },
    { label: 'Active', value: shortTime(totalActiveSeconds(state)), title: n.active },
    { label: 'Lessons', value: String(n.lessons) },
    { label: 'Words', value: String(n.vocab), title: 'Vocabulary mastered' },
  ];
  return (
    <section className="card mt-4 p-5" data-testid="journey-summary">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="eyebrow">Mi camino</p>
          <h2 className="text-lg font-semibold">My learning journey</h2>
        </div>
        <button className="ctrl" onClick={() => navigate('journey')} disabled={!state.onboardingDone}>Open <Icon name="arrowRight" size={14} /></button>
      </div>
      <dl className="mt-3 grid grid-cols-4 gap-2">
        {nums.map((x) => (
          <div key={x.label} className="rounded-2xl bg-cream-100 px-2 py-2.5 text-center" title={x.title}>
            <dd className="font-display text-xl font-semibold tabular-nums leading-tight">{x.value}</dd>
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-ink-mute">{x.label}</dt>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Dina's latest lesson notes and the week's generated tasks, day by day. */
function WeekPlan({ data, now }: { data: { homework: Homework[]; feedback: Feedback[] }; now: number }) {
  const debrief = data.feedback.find((f) => f.kind === 'debrief' && f.debrief);
  const planned = data.homework.filter((h) => h.plan);
  if (!debrief && !planned.length) return null;
  const week = (debrief?.debrief?.planWeek ?? planned.map((h) => h.plan!.week).sort().reverse()[0]) as string;
  const items = planned.filter((h) => h.plan!.week === week).sort((a, b) => (a.plan!.day ?? 9) - (b.plan!.day ?? 9) || a.dueAt.localeCompare(b.dueAt));
  const done = items.filter((h) => h.result).length;
  const DAY = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return (
    <section className="card mb-4 overflow-hidden" data-testid="week-plan">
      <div className="bg-saffron-50 p-5">
        <p className="eyebrow">Esta semana con Dina · This week with Dina</p>
        {debrief && <p className="mt-1 whitespace-pre-line text-sm">{debrief.body}</p>}
        {debrief?.debrief?.goals.length ? <ul className="mt-2 flex flex-wrap gap-2">{debrief.debrief.goals.map((g) => <li key={g} className="rounded-full bg-white px-3 py-1 text-xs font-semibold">{g}</li>)}</ul> : null}
      </div>
      {items.length > 0 && (
        <div className="p-5">
          <div className="mb-2 flex items-center justify-between text-sm"><span className="font-semibold">{done}/{items.length} done</span><span className="text-ink-mute">week of {week}</span></div>
          <ul className="grid gap-2 sm:grid-cols-2">
            {items.map((h) => {
              const overdue = !h.result && new Date(h.dueAt).getTime() < now;
              return (
                <li key={h.id} className={`flex items-center gap-3 rounded-2xl p-3 text-sm ${h.result ? 'bg-olive-50' : overdue ? 'bg-terracotta-50' : 'bg-cream-100'}`}>
                  <span className="w-9 shrink-0 rounded-lg bg-white px-1.5 py-1 text-center text-xs font-bold">{DAY[h.plan!.day ?? 0] || '—'}</span>
                  <div className="min-w-0 flex-1"><p className="truncate font-semibold">{h.activity.title}</p><p className="text-xs text-ink-mute">{h.plan!.adaptive === 'retry' ? 'Added by the app: a shorter re-try' : h.plan!.adaptive === 'stretch' ? 'Added by the app: a stretch task' : h.plan!.goal ?? ''}</p></div>
                  {h.result ? <Icon name="check" size={16} className="text-olive" /> : <button type="button" className="btn-dark !py-1.5 !text-xs" onClick={() => navigate(homeworkRoute(h))} data-testid={`plan-start-${h.id}`}>Start</button>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

/** The student's lesson balance when they have bought a package. */
function StudentBalance() {
  const { me } = usePlatform();
  const { balance } = useBalance(me?.id);
  const config = usePlatformQuery((b) => b.teacherConfig());
  if (!balance || !balance.hasPackages || !config.data) return null;
  return <div className="mb-4"><BalanceCard balance={balance} currency={config.data.currency} /></div>;
}

/** What the student is finding hard, why, and how to fix it: so they walk into the lesson knowing what to ask. */
function Concentrate({ state }: { state: AppState }) {
  const areas = focusAreas(state, Date.now(), 3);
  if (!areas.length) return null;
  return (
    <Section title="What to work on next" className="mt-4" right={state.onboardingDone ? <button type="button" className="ctrl" onClick={() => navigate('journey')}><Icon name="chart" size={14} /> My journey</button> : undefined}>
      <p className="mb-3 text-sm text-ink-soft" data-testid="lesson-prep">{lessonPrep(areas)}</p>
      <FocusAreas areas={areas} />
    </Section>
  );
}

export function Home() {
  const { me } = usePlatform();
  const { state } = useStore();
  const { data, loading, error, reload } = useStudentData();
  const now = Date.now();
  const name = me?.firstName?.trim() || 'there';

  return (
    <div data-testid="student-home">
      <PageHeader eyebrow="Mis clases · My lessons & homework" title={`Hola, ${name}`} right={<span className="flex items-center gap-2">{state.settings.streaksEnabled && <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-3 py-1.5 text-sm ring-1 ring-ink/10" title="Days in a row with practice" data-testid="streak"><Icon name="flame" size={16} className={currentStreak(state) ? 'text-terracotta' : 'text-ink-mute'} /><b>{currentStreak(state)}</b><span className="text-ink-mute">day streak</span></span>}<DemoChip /></span>} />
      <StudentNav page="home" />
      <RoomCard />
      <NotificationsCard compact />
      <DailyReminder compact />
      {error && <ErrorCard error={error} retry={reload} />}
      {!error && loading && !data && <Loading />}
      {data && (
        <>
          <Reminders reminders={buildReminders(data, now)} />
          <InvoiceNudge />
          <StudentBalance />
          <WeekPlan data={data} now={now} />
          <div className="grid gap-4 lg:grid-cols-[1.45fr_1fr]">
            <NextLesson b={nextLesson(data.bookings, now)} now={now} />
            <ContinueLearning state={state} />
          </div>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <HomeworkGlance buckets={homeworkBuckets(data.homework, now)} now={now} />
            <LatestFeedback list={data.feedback} now={now} />
          </div>
          <RequestLesson className="mt-4" />
          <Concentrate state={state} />
          <MovingUp className="mt-4" />
          <Journey state={state} />
        </>
      )}
    </div>
  );
}
