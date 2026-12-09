import { createContext, useContext, useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/ui';
import { withFreeTime, type FreeTimeInfo } from '../../lib/platform/backend';
import { usePlatform, usePlatformQuery, useRefresh } from '../../lib/platform/context';
import { browserZone, fmtDate, fmtDateTime, fmtTime, utcIsoToZoned, zoneLabel, zonedToUtcIso } from '../../lib/platform/time';
import type { Booking, LessonFormat, LessonRequest } from '../../lib/platform/types';
import { startTimes, type FreeWindow } from '../../../supabase/functions/_shared/availability';
import { navigate } from '../../lib/router';
import { useStore } from '../../lib/store';

// Asking Dina for a lesson: a short card on the home page, and on the student's calendar page a week calendar of her
// free time. They tap where they would like the lesson, then choose how long and the exact start. A student can also
// ask to move a lesson already booked. Nothing is booked or moved until she accepts.

const STATUS: Record<LessonRequest['status'], { label: string; cls: string }> = {
  pending: { label: 'Waiting for Dina', cls: 'bg-saffron-50 text-ink ring-1 ring-saffron/50' },
  accepted: { label: 'Booked', cls: 'bg-olive-50 text-olive ring-1 ring-olive/30' },
  declined: { label: 'Not possible', cls: 'bg-terracotta-50 text-terracotta-dark ring-1 ring-terracotta/30' },
  cancelled: { label: 'Cancelled', cls: 'bg-white text-ink-mute ring-1 ring-ink/10' },
};
const FORMAT_LABEL: Record<LessonFormat, string> = { online: 'Online', 'in-person': 'Face to face' };
const lengthLabel = (m: number) => (m === 60 ? '1 hour' : m === 90 ? '1½ hours' : m === 120 ? '2 hours' : `${m} min`);
const iso = (ms: number) => new Date(ms).toISOString();
const span = (a: number, b: number, zone: string) => `${fmtTime(iso(a), zone)}–${fmtTime(iso(b), zone)}`;

/** Free time, the student's own requests: what both the card and the calendar need. */
function useBookingData() {
  const slots = usePlatformQuery((b) => b.lessonSlots().then(withFreeTime).catch(() => null));
  const mine = usePlatformQuery((b) => b.lessonRequests().catch(() => [] as LessonRequest[]));
  useRefresh(() => { mine.reload(); slots.reload(); });
  // Recent requests only: anything still waiting, and answers from the last two weeks.
  const recent = (mine.data ?? []).filter((r) => r.status === 'pending' || Date.now() - Date.parse(r.updatedAt) < 14 * 86_400_000).slice(0, 6);
  return { slots, mine, recent, reload: () => { slots.reload(); mine.reload(); } };
}

/** Stretches with room for at least the shortest lesson on offer. */
const usableFree = (info: FreeTimeInfo) => info.free.filter((w) => startTimes(w, Math.min(...info.lengths), info.stepMin, info.tz, info.align).length > 0);

function MyRequests({ recent, onChange }: { recent: LessonRequest[]; onChange: () => void }) {
  const { backend } = usePlatform();
  const { notify } = useStore();
  const zone = browserZone();
  if (!recent.length) return null;
  const cancel = async (r: LessonRequest) => {
    if (!backend) return;
    try { await backend.cancelLessonRequest(r.id); onChange(); } catch (e) { notify('Could not cancel', (e as Error).message); }
  };
  const end = (r: LessonRequest) => fmtTime(iso(Date.parse(r.startsAt) + r.durationMin * 60_000), zone);
  return (
    <div className="mt-4">
      <p className="eyebrow mb-1.5">Your requests</p>
      <ul className="grid gap-1.5" data-testid="my-requests">
        {recent.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-cream-100 px-3 py-2 text-sm" data-testid="my-request" data-status={r.status}>
            <span className="min-w-0 flex-1">
              {r.moveOf
                ? <><b className="font-semibold">Move to {fmtDateTime(r.startsAt, zone)}–{end(r)}</b>{r.fromStartsAt && <span className="text-ink-mute"> · was {fmtDateTime(r.fromStartsAt, zone)}</span>}</>
                : <><b className="font-semibold">{fmtDateTime(r.startsAt, zone)}–{end(r)}</b>{r.format && <span className="text-ink-mute"> · {FORMAT_LABEL[r.format]}</span>}{r.topic && <span className="text-ink-mute"> · {r.topic}</span>}</>}
              {r.reply && <span className="block text-ink-soft">Dina: “{r.reply}”</span>}
            </span>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS[r.status].cls}`}>{r.moveOf && r.status === 'accepted' ? 'Moved' : STATUS[r.status].label}</span>
            {r.status === 'pending' && <button type="button" className="text-xs font-semibold text-ink-mute underline-offset-2 hover:text-ink hover:underline" onClick={() => void cancel(r)} data-testid="request-cancel">Cancel</button>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** On the home page: on how many days she has free time, a way to the calendar, and the student's recent requests. */
export function RequestLesson({ className = '' }: { className?: string }) {
  const { slots, recent, reload } = useBookingData();
  const info = slots.data;
  const zone = browserZone();
  const days = useMemo(() => (info ? new Set(usableFree(info).map((w) => utcIsoToZoned(w.startsAt, zone).date)).size : 0), [info, zone]);
  if (!info?.open && !recent.length) return null;
  return (
    <section className={`card p-5 ${className}`} data-testid="request-lesson">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-saffron/25"><Icon name="calendar" size={18} /></span>
        <p className="min-w-0 flex-1"><b className="block">Book a lesson with Dina</b><span className="text-sm text-ink-soft">{info?.open ? (days ? `Free time on ${days} day${days === 1 ? '' : 's'} in the next ${info.weeksAhead} week${info.weeksAhead === 1 ? '' : 's'}${(info.formats ?? []).length > 1 ? ', online or face to face' : ''}.` : 'No free time at the moment. Check again soon.') : 'Dina is not taking requests at the moment.'}</span></p>
        {info?.open && days > 0 && <button type="button" className="btn-primary !py-2" onClick={() => navigate('student/calendar')} data-testid="request-open">See her calendar</button>}
      </div>
      <MyRequests recent={recent} onChange={reload} />
    </section>
  );
}

const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const mondayOf = (date: string) => { const d = new Date(`${date}T12:00:00Z`).getUTCDay(); return addDays(date, d === 0 ? -6 : 1 - d); };
const dayName = (date: string, weekday: 'short' | 'long' = 'short') => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday, timeZone: 'UTC' });
const dayNum = (date: string) => Number(date.slice(8, 10));
const monthName = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
const weekLabel = (monday: string) => { const sun = addDays(monday, 6); return monthName(monday) === monthName(sun) ? `${dayNum(monday)}–${dayNum(sun)} ${monthName(sun)}` : `${dayNum(monday)} ${monthName(monday)} – ${dayNum(sun)} ${monthName(sun)}`; };
const minuteOfDay = (ms: number, zone: string) => { const t = utcIsoToZoned(iso(ms), zone).time; return Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)); };

/** A stretch of time cut at local midnights, so each piece sits in one day's column. */
function byDay(a: number, b: number, zone: string) {
  const out: { date: string; startMin: number; endMin: number; a: number; b: number }[] = [];
  for (let s = a; s < b && out.length < 60;) {
    const date = utcIsoToZoned(iso(s), zone).date;
    const midnight = Date.parse(zonedToUtcIso(addDays(date, 1), '00:00', zone));
    const e = midnight > s ? Math.min(b, midnight) : b;
    const startMin = minuteOfDay(s, zone);
    out.push({ date, startMin, endMin: startMin + (e - s) / 60_000, a: s, b: e });
    s = e;
  }
  return out;
}

/**
 * What the calendar page shares between the booking calendar and the lesson list: Dina's free time, the student's
 * lessons and requests, and which lesson (if any) they are choosing a new time for.
 */
function useBookingState() {
  const base = useBookingData();
  const lessons = usePlatformQuery((b) => b.bookings().catch(() => [] as Booking[]));
  const [moveId, setMoveId] = useState<string | null>(null);
  const moveSlots = usePlatformQuery((b) => (moveId ? b.lessonSlots({ moveOf: moveId }).then(withFreeTime) : Promise.resolve(null)), [moveId]);
  const info = base.slots.data;
  const canMove = !!info?.open && info.moves === true;
  const askedMove = useMemo(() => new Set(base.recent.filter((r) => r.status === 'pending' && r.moveOf).map((r) => r.moveOf!)), [base.recent]);
  const startMove = (id: string) => {
    setMoveId(id);
    requestAnimationFrame(() => document.querySelector('[data-testid="booking-calendar"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  return { ...base, lessons, moveId, setMoveId, moveSlots, canMove, askedMove, startMove, reloadAll: () => { base.reload(); lessons.reload(); } };
}
type BookingState = ReturnType<typeof useBookingState>;
const BookingCtx = createContext<BookingState | null>(null);

/** Wraps the calendar page so a lesson in the list can open the calendar to choose a new time. */
export function BookingProvider({ children }: { children: ReactNode }) {
  const state = useBookingState();
  return <BookingCtx.Provider value={state}>{children}</BookingCtx.Provider>;
}

/** On a lesson in the list: ask Dina for another time (once the server allows it, and while the lesson is ahead). */
export function MoveLessonButton({ b }: { b: Booking }) {
  const ctx = useContext(BookingCtx);
  if (!ctx?.canMove || b.status !== 'scheduled' || Date.parse(b.startsAt) <= Date.now()) return null;
  if (ctx.askedMove.has(b.id)) return <span className="ctrl pointer-events-none opacity-70" data-testid="move-asked"><Icon name="clock" size={15} /> New time asked</span>;
  return <button type="button" className="ctrl" onClick={() => ctx.startMove(b.id)} data-testid="lesson-move"><Icon name="calendar" size={15} /> Change the time</button>;
}

/** On the calendar page: Dina's free time week by week, with the student's own lessons and requests marked. */
export function BookingCalendar({ className = '' }: { className?: string }) {
  const ctx = useContext(BookingCtx);
  return ctx ? <CalendarView className={className} ctx={ctx} /> : <BookingProvider><CalendarFromContext className={className} /></BookingProvider>;
}
function CalendarFromContext({ className }: { className: string }) {
  return <CalendarView className={className} ctx={useContext(BookingCtx)!} />;
}

const HOUR_PX = 48;
/** Whether the screen is phone-width (one day at a time). */
function useNarrow() {
  const q = '(max-width: 639px)';
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(q).matches === true);
  useEffect(() => { const m = window.matchMedia?.(q); if (!m) return; const on = () => setNarrow(m.matches); on(); m.addEventListener('change', on); return () => m.removeEventListener('change', on); }, []);
  return narrow;
}
type Block = { key: string; kind: 'free' | 'lesson' | 'moving' | 'requested'; date: string; startMin: number; endMin: number; a: number; b: number; window?: FreeWindow; booking?: Booking; request?: LessonRequest };
interface Pick { window: FreeWindow; start: number; len: number }

function CalendarView({ className, ctx }: { className: string; ctx: BookingState }) {
  const zone = browserZone();
  const { slots, recent, lessons, moveId, setMoveId, moveSlots, canMove, askedMove, startMove, reloadAll } = ctx;
  const today = utcIsoToZoned(iso(Date.now()), zone).date;
  const [week, setWeek] = useState(() => mondayOf(today));
  const [dayPick, setDayPick] = useState<string | null>(null);
  const [pick, setPick] = useState<Pick | null>(null);
  const [hover, setHover] = useState<{ date: string; start: number; len: number } | null>(null);
  const narrow = useNarrow();
  const base = slots.data;
  // Choosing a new time for a lesson: that lesson, and the free time it could move into (its own time counts as free).
  const moving = moveId ? (lessons.data ?? []).find((b) => b.id === moveId) ?? null : null;
  const moveInfo = moveId && moveSlots.data?.moving?.id === moveId ? moveSlots.data : null;
  const info = moveId ? moveInfo : base;
  const free = useMemo(() => (info ? usableFree(info) : []), [info]);
  const usual = info ? (info.lengths.includes(info.slotMin) ? info.slotMin : info.lengths[0]) : 60;
  const lastWeek = free.length ? mondayOf(utcIsoToZoned(free[free.length - 1].startsAt, zone).date) : mondayOf(today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));

  // Everything in the shown week, cut into days in the student's own time zone.
  const blocks = useMemo(() => {
    const out: Block[] = [];
    const end = addDays(week, 7);
    const add = (a: number, b: number, rest: Omit<Block, 'key' | 'date' | 'startMin' | 'endMin' | 'a' | 'b'>) => {
      for (const p of byDay(a, b, zone)) if (p.date >= week && p.date < end) out.push({ ...rest, ...p, key: `${rest.kind}-${p.a}` });
    };
    for (const w of free) add(Date.parse(w.startsAt), Date.parse(w.endsAt), { kind: 'free', window: w });
    for (const b of lessons.data ?? []) if (b.status === 'scheduled') add(Date.parse(b.startsAt), Date.parse(b.startsAt) + b.durationMin * 60_000, { kind: b.id === moveId ? 'moving' : 'lesson', booking: b });
    for (const r of recent) if (r.status === 'pending') add(Date.parse(r.startsAt), Date.parse(r.startsAt) + r.durationMin * 60_000, { kind: 'requested', request: r });
    return out;
  }, [week, free, lessons.data, recent, moveId, zone]);

  if (!base?.open && !recent.length) return null;
  const freeDays = new Set(blocks.filter((b) => b.kind === 'free').map((b) => b.date));
  const day = dayPick && days.includes(dayPick) ? dayPick : days.find((d) => freeDays.has(d)) ?? (days.includes(today) ? today : week);
  // The hours to show: from the earliest thing to the latest (in the week, or on a phone the day shown), at least a few hours.
  const inView = narrow ? blocks.filter((b) => b.date === day) : blocks;
  let startHour = 9, endHour = 18;
  if (inView.length) { startHour = Math.floor(Math.min(...inView.map((b) => b.startMin)) / 60); endHour = Math.ceil(Math.max(...inView.map((b) => b.endMin)) / 60); }
  if (endHour - startHour < 4) endHour = Math.min(24, startHour + 4);
  const height = (endHour - startHour) * HOUR_PX;
  const top = (min: number) => ((min - startHour * 60) / 60) * HOUR_PX;
  const hours = Array.from({ length: endHour - startHour + 1 }, (_, i) => startHour + i);

  // Where a tap or the pointer lands in a stretch of free time: the start on her steps that covers it.
  const snap = (w: FreeWindow, at: number, len: number) => {
    const starts = startTimes(w, len, info!.stepMin, info!.tz, info!.align);
    if (!starts.length) return null;
    let best = starts[0];
    for (const t of starts) if (t <= at) best = t;
    return best;
  };
  const fitLen = (w: FreeWindow) => [usual, ...(info?.lengths ?? [])].find((m) => startTimes(w, m, info!.stepMin, info!.tz, info!.align).length > 0) ?? usual;
  const pointAt = (e: MouseEvent<HTMLElement>, bl: Block) => {
    const r = e.currentTarget.getBoundingClientRect();
    const keyboard = e.type === 'click' && e.detail === 0; // Enter or Space: from the start of the free time
    const frac = keyboard ? 0 : Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    return bl.a + frac * (bl.b - bl.a);
  };
  const choose = (e: MouseEvent<HTMLElement>, bl: Block) => {
    const w = bl.window!, len = moving ? moving.durationMin : fitLen(w);
    const start = snap(w, pointAt(e, bl), len);
    if (start != null) { setHover(null); setPick({ window: w, start, len }); }
  };
  const preview = (e: MouseEvent<HTMLElement>, bl: Block) => {
    const w = bl.window!, len = moving ? moving.durationMin : fitLen(w);
    const start = snap(w, pointAt(e, bl), len);
    setHover(start == null ? null : { date: bl.date, start, len });
  };
  const future = (b?: Booking) => !!b && Date.parse(b.startsAt) > Date.now();
  const nowMin = minuteOfDay(Date.now(), zone);
  const hasFree = freeDays.size > 0;

  return (
    <section className={`card scroll-mt-24 p-4 sm:p-5 ${className}`} data-testid="booking-calendar" data-moving={moveId ? 'true' : undefined}>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-[13rem] flex-1">
          <h2 className="text-lg font-semibold">{moveId ? 'Choose a new time' : 'Book a lesson'}</h2>
          <p className="text-sm text-ink-soft">
            {!base?.open ? 'Dina is not taking requests at the moment.'
              : moveId ? <>For your lesson on {moving ? `${fmtDateTime(moving.startsAt, zone)} (${lengthLabel(moving.durationMin)})` : '…'}. Tap a green time.</>
              : <>Tap a green time to choose your lesson. Times in {zoneLabel(zone)}.</>}
          </p>
        </div>
        {base?.open && (
          <div className="flex items-center gap-1" role="group" aria-label="Choose the week">
            <button type="button" className="ctrl !px-2.5" disabled={week <= mondayOf(today)} onClick={() => { setWeek(addDays(week, -7)); setDayPick(null); }} aria-label="Previous week" data-testid="cal-week-prev"><Icon name="arrowLeft" size={14} /></button>
            <span className="min-w-[8.5rem] text-center text-sm font-semibold" data-testid="cal-week-label">{weekLabel(week)}{week === mondayOf(today) && <span className="block text-[11px] font-medium text-ink-mute">This week</span>}</span>
            <button type="button" className="ctrl !px-2.5" disabled={week >= lastWeek} onClick={() => { setWeek(addDays(week, 7)); setDayPick(null); }} aria-label="Next week" data-testid="cal-week-next"><Icon name="arrowRight" size={14} /></button>
          </div>
        )}
      </header>

      {moveId && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-saffron-50 px-3 py-2 text-sm ring-1 ring-saffron/40" data-testid="move-banner">
          <Icon name="clock" size={15} />
          <span className="min-w-0 flex-1">{moveSlots.error ? moveSlots.error : moveSlots.loading && !moveInfo ? 'Finding the times it could move to…' : 'It stays where it is until Dina agrees.'}</span>
          <button type="button" className="ctrl !py-1 !text-xs" onClick={() => { setMoveId(null); setPick(null); }} data-testid="move-stop">Keep the time</button>
        </div>
      )}

      {base?.open && (
        <>
          {/* Phone: one day at a time. */}
          <div className="mt-4 grid grid-cols-7 gap-1 sm:hidden" role="tablist" aria-label="Day">
            {days.map((d) => (
              <button key={d} type="button" role="tab" aria-selected={d === day} onClick={() => setDayPick(d)} className={`flex flex-col items-center rounded-xl py-1.5 text-xs transition ${d === day ? 'bg-ink text-cream' : d === today ? 'bg-saffron-50' : 'bg-cream-100'}`} data-testid="cal-day">
                <span className="font-semibold">{dayName(d).slice(0, 2)}</span>
                <span className="text-sm font-bold">{dayNum(d)}</span>
                <span className={`mt-0.5 h-1.5 w-1.5 rounded-full ${freeDays.has(d) ? (d === day ? 'bg-olive-light' : 'bg-olive') : 'bg-transparent'}`} />
              </button>
            ))}
          </div>

          {!hasFree && !(moveId && moveSlots.loading) && (
            <p className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-cream-100 px-3 py-2 text-sm text-ink-soft" data-testid="cal-empty">
              No free time this week.
              {week < lastWeek && <button type="button" className="font-semibold text-ink underline underline-offset-2" onClick={() => { setWeek(addDays(week, 7)); setDayPick(null); }}>Next week</button>}
            </p>
          )}

          <div className="mt-3 overflow-hidden rounded-2xl bg-white/70 ring-1 ring-ink/10" data-testid="cal-grid">
            {/* Day names (wider screens). */}
            <div className="hidden grid-cols-[3rem_repeat(7,minmax(0,1fr))] border-b border-ink/10 sm:grid">
              <span />
              {days.map((d) => (
                <span key={d} className={`border-l border-ink/10 py-2 text-center text-xs ${d < today ? 'text-ink-mute/60' : 'text-ink-mute'}`}>
                  <span className="font-semibold uppercase tracking-wider">{dayName(d)}</span>{' '}
                  <span className={`inline-grid h-6 min-w-[1.5rem] place-items-center rounded-full px-1 text-sm font-bold ${d === today ? 'bg-terracotta text-white' : 'text-ink'}`}>{dayNum(d)}</span>
                </span>
              ))}
            </div>
            <div className="grid grid-cols-[3rem_minmax(0,1fr)] sm:grid-cols-[3rem_repeat(7,minmax(0,1fr))]" onMouseLeave={() => setHover(null)}>
              <div className="relative" style={{ height }} aria-hidden>
                {hours.slice(0, -1).map((h) => <span key={h} className="absolute right-2 text-[11px] tabular-nums text-ink-mute" style={{ top: top(h * 60) + 2 }}>{String(h).padStart(2, '0')}:00</span>)}
              </div>
              {days.map((d) => (
                <div key={d} className={`relative border-l border-ink/10 ${d === day ? '' : 'hidden sm:block'} ${d < today ? 'bg-cream-100/60' : ''}`} style={{ height }} data-date={d}>
                  {hours.slice(1, -1).map((h) => <div key={h} className="pointer-events-none absolute inset-x-0 border-t border-ink/[0.07]" style={{ top: top(h * 60) }} />)}
                  {hours.slice(0, -1).map((h) => <div key={`h${h}`} className="pointer-events-none absolute inset-x-0 border-t border-dashed border-ink/[0.04]" style={{ top: top(h * 60 + 30) }} />)}
                  {blocks.filter((bl) => bl.date === d).map((bl) => {
                    const style = { top: top(bl.startMin) + 1, height: Math.max(18, ((bl.endMin - bl.startMin) / 60) * HOUR_PX - 2) };
                    const tall = style.height >= 38;
                    if (bl.kind === 'free') {
                      return (
                        <button key={bl.key} type="button" style={style} onClick={(e) => choose(e, bl)} onMouseMove={(e) => preview(e, bl)}
                          className="absolute inset-x-1 flex flex-col items-start justify-start rounded-lg bg-olive-50 px-1.5 py-1 text-left text-[11px] font-semibold leading-tight text-olive ring-1 ring-inset ring-olive/25 transition hover:ring-olive/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-olive"
                          aria-label={`Free ${dayName(d, 'long')} ${span(bl.a, bl.b, zone)}. Choose a time`} data-testid="cal-free">
                          Free{tall && <span className="block font-medium opacity-80">{span(bl.a, bl.b, zone)}</span>}
                        </button>
                      );
                    }
                    if (bl.kind === 'requested') {
                      return <div key={bl.key} style={style} className="absolute inset-x-1 z-10 overflow-hidden rounded-lg bg-saffron/70 px-1.5 py-1 text-[11px] font-semibold leading-tight text-ink" data-testid="cal-requested">{bl.request?.moveOf ? 'New time asked' : 'Asked'}{tall && <span className="block font-medium opacity-80">{span(bl.a, bl.b, zone)}</span>}</div>;
                    }
                    const b = bl.booking!, asked = askedMove.has(b.id);
                    if (bl.kind === 'moving') {
                      return <div key={bl.key} style={style} className="pointer-events-none absolute inset-x-1 z-10 overflow-hidden rounded-lg border-2 border-dashed border-ink/50 bg-white/60 px-1.5 py-0.5 text-[11px] font-semibold leading-tight text-ink" data-testid="cal-mine">Moving this{tall && <span className="block font-medium opacity-80">{span(bl.a, bl.b, zone)}</span>}</div>;
                    }
                    const label = <>{asked ? 'Move asked' : 'Your lesson'}{tall && <span className="block font-medium opacity-80">{span(bl.a, bl.b, zone)}</span>}</>;
                    return canMove && !asked && future(b)
                      ? <button key={bl.key} type="button" style={style} onClick={() => { setPick(null); startMove(b.id); }} className="absolute inset-x-1 z-10 flex flex-col items-start justify-start overflow-hidden rounded-lg bg-ink px-1.5 py-1 text-left text-[11px] font-semibold leading-tight text-cream transition hover:bg-ink-soft" title={`${b.topic} · tap to ask for another time`} data-testid="cal-mine">{label}</button>
                      : <div key={bl.key} style={style} className="absolute inset-x-1 z-10 overflow-hidden rounded-lg bg-ink px-1.5 py-1 text-[11px] font-semibold leading-tight text-cream" title={b.topic} data-testid="cal-mine">{label}</div>;
                  })}
                  {hover && hover.date === d && (() => {
                    const startMin = minuteOfDay(hover.start, zone);
                    return <div className="pointer-events-none absolute inset-x-1 z-20 rounded-lg bg-ink/85 px-1.5 py-1 text-[11px] font-semibold leading-tight text-cream shadow-lg" style={{ top: top(startMin) + 1, height: (hover.len / 60) * HOUR_PX - 2 }}>{span(hover.start, hover.start + hover.len * 60_000, zone)}</div>;
                  })()}
                  {d === today && nowMin >= startHour * 60 && nowMin <= endHour * 60 && <div className="pointer-events-none absolute inset-x-0 z-20 border-t-2 border-terracotta" style={{ top: top(nowMin) }} aria-hidden />}
                </div>
              ))}
            </div>
          </div>

          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-mute" aria-hidden>
            <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-olive-50 ring-1 ring-inset ring-olive/40" /> Free</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-ink" /> Your lesson</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-saffron/70" /> Asked, waiting for Dina</span>
          </p>
        </>
      )}

      <MyRequests recent={recent} onChange={reloadAll} />
      {info && pick && <RequestSheet key={`${pick.window.startsAt}-${pick.start}`} info={info} pick={pick} moving={moveId ? moving : null} onClose={() => setPick(null)} onSent={() => { setPick(null); if (moveId) setMoveId(null); reloadAll(); }} onFailed={() => { reloadAll(); if (moveId) moveSlots.reload(); }} />}
    </section>
  );
}

/** Choosing the length and exact start within the free time tapped, then what Dina needs to know. */
function RequestSheet({ info, pick, moving, onClose, onSent, onFailed }: { info: FreeTimeInfo; pick: Pick; moving: Booking | null; onClose: () => void; onSent: () => void; onFailed: () => void }) {
  const { backend } = usePlatform();
  const { notify } = useStore();
  const zone = browserZone();
  const formats = info.formats;
  const [len, setLen] = useState(pick.len);
  const [start, setStart] = useState(pick.start);
  const [format, setFormat] = useState<LessonFormat>(formats?.[0] ?? 'online');
  const [location, setLocation] = useState('');
  const [topic, setTopic] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const startsFor = (m: number) => startTimes(pick.window, m, info.stepMin, info.tz, info.align);
  const starts = startsFor(len);
  const lengths = moving ? [moving.durationMin] : info.lengths;
  const pickLen = (m: number) => {
    const next = startsFor(m);
    if (!next.length) return;
    let s = next[0];
    for (const t of next) if (t <= start) s = t;
    setLen(m); setStart(s);
  };
  const end = start + len * 60_000;
  const same = !!moving && start === Date.parse(moving.startsAt);
  const send = async () => {
    if (!backend) return;
    setBusy(true); setError(null);
    try {
      if (moving) {
        await backend.requestLesson({ startsAt: iso(start), durationMin: moving.durationMin, tz: zone, note, moveOf: moving.id });
        notify('Request sent', `Dina will see it and answer. Your lesson stays at ${fmtDateTime(moving.startsAt, zone)} until she agrees.`);
      } else {
        await backend.requestLesson({ startsAt: iso(start), durationMin: len, tz: zone, note, ...(formats ? { format, topic, ...(format === 'in-person' ? { location } : {}) } : {}) });
        notify('Request sent', `Dina will see it and answer. You asked for ${fmtDateTime(iso(start), zone)}.`);
      }
      onSent();
    } catch (e) { setError((e as Error).message); onFailed(); } finally { setBusy(false); }
  };
  return (
    <Sheet open onClose={onClose} title={moving ? 'Move your lesson' : 'Ask for a lesson'}>
      <div className="grid gap-4 text-sm" data-testid="request-sheet">
        <div className="rounded-2xl bg-cream-100 px-4 py-3">
          <p className="text-xs font-bold uppercase tracking-wider text-ink-mute">{fmtDate(iso(start), zone, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <p className="font-display text-2xl font-semibold tabular-nums" data-testid="request-when">{span(start, end, zone)}</p>
          <p className="text-ink-soft">{lengthLabel(len)}{moving ? ` · now ${fmtDateTime(moving.startsAt, zone)}` : ''}</p>
          {moving && <p className="mt-1 text-ink-mute" data-testid="move-summary">It keeps its length and place, and stays at its time until Dina agrees.</p>}
        </div>
        {lengths.length > 1 && (
          <div>
            <p className="mb-1.5 font-semibold">How long?</p>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Lesson length">
              {lengths.map((m) => {
                const fits = startsFor(m).length > 0;
                return <button key={m} type="button" role="radio" aria-checked={len === m} disabled={!fits} onClick={() => pickLen(m)} className={`rounded-full px-4 py-2 ring-1 transition disabled:opacity-40 ${len === m ? 'bg-ink text-cream ring-ink' : 'bg-white ring-ink/15 hover:ring-ink/40'}`} title={fits ? undefined : 'Not enough free time here'} data-testid={`request-length-${m}`}>{lengthLabel(m)}</button>;
              })}
            </div>
          </div>
        )}
        <label className="grid gap-1 font-semibold">Start time
          <select className="input font-normal" value={start} onChange={(e) => setStart(Number(e.target.value))} data-testid="request-start">
            {starts.map((t) => <option key={t} value={t}>{span(t, t + len * 60_000, zone)}</option>)}
          </select>
        </label>
        {!moving && formats && formats.length > 0 && (
          <div>
            <p className="mb-1.5 font-semibold">Online or face to face?</p>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Online or face to face">
              {formats.map((f) => <button key={f} type="button" role="radio" aria-checked={format === f} onClick={() => setFormat(f)} className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 ring-1 transition ${format === f ? 'bg-ink text-cream ring-ink' : 'bg-white ring-ink/15 hover:ring-ink/40'}`} data-testid={`request-format-${f}`}><Icon name={f === 'online' ? 'video' : 'pin'} size={14} /> {FORMAT_LABEL[f]}</button>)}
            </div>
          </div>
        )}
        {!moving && formats && format === 'in-person' && (
          <label className="grid gap-1 font-semibold">Where would you like to meet?
            {info.inPersonNote && <span className="font-normal text-ink-mute">Dina teaches face to face in: {info.inPersonNote}</span>}
            <input className="input font-normal" value={location} onChange={(e) => setLocation(e.target.value)} maxLength={120} placeholder="An address, a café or an area" data-testid="request-location" /></label>
        )}
        {!moving && formats && (
          <label className="grid gap-1 font-semibold">What would you like to work on?
            <input className="input font-normal" value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={120} placeholder="For example: speaking for a job interview" data-testid="request-topic" /></label>
        )}
        <label className="grid gap-1 font-semibold">{moving ? 'A note for Dina' : 'Anything else Dina should know?'} <span className="-mt-1 font-normal text-ink-mute">Optional</span>
          <textarea className="input min-h-[64px] font-normal" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder={moving ? 'For example: I have to work late on Friday' : 'For example: I’m travelling to Madrid next month'} data-testid="request-note" /></label>
        {error && <p role="alert" className="rounded-xl bg-terracotta-50 px-3 py-2 text-terracotta-dark">{error}</p>}
        <div>
          <button type="button" className="btn-primary w-full justify-center" disabled={busy || same || !starts.includes(start) || (!moving && !!formats && format === 'in-person' && location.trim().length < 3)} onClick={() => void send()} data-testid="request-send">{busy ? 'Sending…' : moving ? 'Ask Dina to move it' : 'Send request'}</button>
          <p className="mt-2 text-center text-xs text-ink-mute">{same ? 'That is the time it has now: choose another start.' : `Nothing is ${moving ? 'moved' : 'booked'} until Dina accepts.`}</p>
        </div>
      </div>
    </Sheet>
  );
}
