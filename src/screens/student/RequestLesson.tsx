import { useMemo, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/ui';
import { usePlatform, usePlatformQuery, useRefresh } from '../../lib/platform/context';
import { browserZone, fmtDateTime, fmtTime, utcIsoToZoned } from '../../lib/platform/time';
import type { Booking, LessonFormat, LessonRequest } from '../../lib/platform/types';
import { navigate } from '../../lib/router';
import { useStore } from '../../lib/store';

// Asking Dina for a lesson: a short card on the home page, and a week-by-week calendar of her free times on the
// student's calendar page. Nothing is booked until she accepts.

const STATUS: Record<LessonRequest['status'], { label: string; cls: string }> = {
  pending: { label: 'Waiting for Dina', cls: 'bg-saffron-50 text-ink ring-1 ring-saffron/50' },
  accepted: { label: 'Booked', cls: 'bg-olive-50 text-olive ring-1 ring-olive/30' },
  declined: { label: 'Not possible', cls: 'bg-terracotta-50 text-terracotta-dark ring-1 ring-terracotta/30' },
  cancelled: { label: 'Cancelled', cls: 'bg-white text-ink-mute ring-1 ring-ink/10' },
};
const FORMAT_LABEL: Record<LessonFormat, string> = { online: 'Online', 'in-person': 'Face to face' };

/** Free times, the student's own requests, and their lessons: what both the card and the calendar need. */
function useBookingData() {
  const slots = usePlatformQuery((b) => b.lessonSlots().catch(() => null));
  const mine = usePlatformQuery((b) => b.lessonRequests().catch(() => [] as LessonRequest[]));
  useRefresh(() => { mine.reload(); slots.reload(); });
  // Recent requests only: anything still waiting, and answers from the last two weeks.
  const recent = (mine.data ?? []).filter((r) => r.status === 'pending' || Date.now() - Date.parse(r.updatedAt) < 14 * 86_400_000).slice(0, 6);
  return { slots, mine, recent, reload: () => { slots.reload(); mine.reload(); } };
}

function MyRequests({ recent, onChange }: { recent: LessonRequest[]; onChange: () => void }) {
  const { backend } = usePlatform();
  const { notify } = useStore();
  const zone = browserZone();
  if (!recent.length) return null;
  const cancel = async (r: LessonRequest) => {
    if (!backend) return;
    try { await backend.cancelLessonRequest(r.id); onChange(); } catch (e) { notify('Could not cancel', (e as Error).message); }
  };
  return (
    <ul className="mt-3 grid gap-1.5" data-testid="my-requests">
      {recent.map((r) => (
        <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-cream-100 px-3 py-2 text-sm" data-testid="my-request" data-status={r.status}>
          <span className="min-w-0 flex-1">{fmtDateTime(r.startsAt, zone)}{r.format && <span className="text-ink-mute"> · {FORMAT_LABEL[r.format]}</span>}{r.topic && <span className="text-ink-mute"> · {r.topic}</span>}{r.reply && <span className="block text-ink-soft">Dina: “{r.reply}”</span>}</span>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS[r.status].cls}`}>{STATUS[r.status].label}</span>
          {r.status === 'pending' && <button type="button" className="ctrl !py-1 !text-xs" onClick={() => void cancel(r)} data-testid="request-cancel">Cancel</button>}
        </li>
      ))}
    </ul>
  );
}

/** On the home page: how many free times there are, a way to the calendar, and the student's recent requests. */
export function RequestLesson({ className = '' }: { className?: string }) {
  const { slots, recent, reload } = useBookingData();
  if (!slots.data?.open && !recent.length) return null;
  return (
    <section className={`card p-5 ${className}`} data-testid="request-lesson">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-saffron/25"><Icon name="calendar" size={18} /></span>
        <p className="min-w-0 flex-1"><b className="block">Book a lesson with Dina</b><span className="text-sm text-ink-soft">{slots.data?.open ? `${slots.data.slots.length} free time${slots.data.slots.length === 1 ? '' : 's'} in the next ${slots.data.weeksAhead} week${slots.data.weeksAhead === 1 ? '' : 's'}${(slots.data.formats ?? []).length > 1 ? ', online or face to face' : ''}.` : 'Dina is not taking requests at the moment.'}</span></p>
        {slots.data?.open && slots.data.slots.length > 0 && <button type="button" className="btn-primary !py-2" onClick={() => navigate('student/calendar')} data-testid="request-open">See her calendar</button>}
      </div>
      <MyRequests recent={recent} onChange={reload} />
    </section>
  );
}

const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const mondayOf = (date: string) => { const d = new Date(`${date}T12:00:00Z`).getUTCDay(); return addDays(date, d === 0 ? -6 : 1 - d); };
const dayHead = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/** On the calendar page: Dina's free times week by week, with the student's own lessons and requests marked. */
export function BookingCalendar({ className = '' }: { className?: string }) {
  const { backend } = usePlatform();
  const { notify } = useStore();
  const zone = browserZone();
  const { slots, recent, reload } = useBookingData();
  const lessons = usePlatformQuery((b) => b.bookings().catch(() => [] as Booking[]));
  const today = utcIsoToZoned(new Date().toISOString(), zone).date;
  const [week, setWeek] = useState(() => mondayOf(today));
  const [pick, setPick] = useState<string | null>(null);
  const [format, setFormat] = useState<LessonFormat>('online');
  const [location, setLocation] = useState('');
  const [topic, setTopic] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const info = slots.data;
  const formats = info?.formats;
  const lastWeek = useMemo(() => { const last = info?.slots[info.slots.length - 1]; return last ? mondayOf(utcIsoToZoned(last.startsAt, zone).date) : mondayOf(today); }, [info, zone, today]);
  // What sits on each day of the shown week, in the student's own time zone.
  const days = useMemo(() => {
    const out = Array.from({ length: 7 }, (_, i) => ({ date: addDays(week, i), items: [] as { at: string; kind: 'free' | 'lesson' | 'requested'; label?: string }[] }));
    const put = (at: string, kind: 'free' | 'lesson' | 'requested', label?: string) => { const d = out.find((x) => x.date === utcIsoToZoned(at, zone).date); if (d) d.items.push({ at, kind, label }); };
    for (const s of info?.slots ?? []) put(s.startsAt, 'free');
    for (const b of lessons.data ?? []) if (b.status === 'scheduled') put(b.startsAt, 'lesson', b.topic);
    for (const r of recent) if (r.status === 'pending') put(r.startsAt, 'requested');
    for (const d of out) d.items.sort((a, b) => a.at.localeCompare(b.at));
    return out;
  }, [week, info, lessons.data, recent, zone]);
  if (!info?.open && !recent.length) return null;
  const open = (at: string) => { setPick(at); setError(null); setFormat(formats?.[0] ?? 'online'); };
  const send = async () => {
    if (!backend || !pick || !info) return;
    setBusy(true); setError(null);
    try {
      await backend.requestLesson({ startsAt: pick, durationMin: info.slotMin, tz: zone, note, ...(formats ? { format, topic, ...(format === 'in-person' ? { location } : {}) } : {}) });
      notify('Request sent', `Dina will see it and answer. Asked for ${fmtDateTime(pick, zone)}.`);
      setPick(null); setLocation(''); setTopic(''); setNote(''); reload(); lessons.reload();
    } catch (e) { setError((e as Error).message); reload(); } finally { setBusy(false); }
  };
  const freeThisWeek = days.reduce((n, d) => n + d.items.filter((i) => i.kind === 'free').length, 0);
  return (
    <section className={`card p-5 ${className}`} data-testid="booking-calendar">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-[15rem] flex-1">
          <h2 className="text-lg font-semibold">Book a lesson</h2>
          <p className="text-sm text-ink-soft">{info?.open ? <>Tap a free time to ask Dina for it. Lessons are {info.slotMin} minutes{formats && formats.length > 1 ? ', online or face to face' : formats?.[0] === 'in-person' ? ', face to face' : ''}. Nothing is booked until she accepts.</> : 'Dina is not taking requests at the moment.'}</p>
        </div>
        {info?.open && (
          <div className="flex w-full items-center justify-between gap-1 sm:w-auto" role="group" aria-label="Choose the week">
            <button type="button" className="ctrl !px-2.5" disabled={week <= mondayOf(today)} onClick={() => setWeek(addDays(week, -7))} aria-label="Previous week" data-testid="cal-week-prev"><Icon name="arrowLeft" size={14} /></button>
            <span className="min-w-[9rem] text-center text-sm font-semibold" data-testid="cal-week-label">{week === mondayOf(today) ? 'This week' : `Week of ${dayHead(week)}`}</span>
            <button type="button" className="ctrl !px-2.5" disabled={week >= lastWeek} onClick={() => setWeek(addDays(week, 7))} aria-label="Next week" data-testid="cal-week-next"><Icon name="arrowRight" size={14} /></button>
          </div>
        )}
      </div>
      {info?.open && (
        <>
          <div className="mt-4 grid gap-2 sm:grid-cols-7" data-testid="cal-grid">
            {days.map((d) => (
              <div key={d.date} className={`rounded-2xl p-2 ${d.date === today ? 'bg-saffron-50 ring-1 ring-saffron/40' : 'bg-cream-100'} ${d.items.length ? '' : 'hidden sm:block'}`}>
                <p className="mb-1.5 text-xs font-bold uppercase tracking-wider text-ink-mute">{dayHead(d.date)}</p>
                <div className="flex flex-wrap gap-1 sm:flex-col">
                  {d.items.map((it) => it.kind === 'free'
                    ? <button key={it.at} type="button" onClick={() => open(it.at)} className="rounded-lg bg-white px-2 py-1 text-sm font-medium ring-1 ring-ink/15 transition hover:bg-ink hover:text-cream" data-testid="cal-slot">{fmtTime(it.at, zone)}</button>
                    : <span key={it.at + it.kind} className={`rounded-lg px-2 py-1 text-xs font-semibold ${it.kind === 'lesson' ? 'bg-olive text-white' : 'bg-saffron/60 text-ink'}`} title={it.label} data-testid={it.kind === 'lesson' ? 'cal-mine' : 'cal-requested'}>{fmtTime(it.at, zone)} · {it.kind === 'lesson' ? 'Your lesson' : 'Asked'}</span>)}
                  {!d.items.length && <span className="text-xs text-ink-mute">—</span>}
                </div>
              </div>
            ))}
          </div>
          {freeThisWeek === 0 && <p className="mt-2 text-sm text-ink-mute">No free times this week. Try the next one.</p>}
        </>
      )}
      <MyRequests recent={recent} onChange={reload} />
      <Sheet open={!!pick} onClose={() => setPick(null)} title={pick ? `Ask for ${fmtDateTime(pick, zone)}` : 'Ask for a lesson'}>
        <div className="grid gap-4 text-sm" data-testid="request-sheet">
          {formats && formats.length > 0 && (
            <div>
              <p className="mb-1.5 font-semibold">How would you like the lesson?</p>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Online or face to face">
                {formats.map((f) => <button key={f} type="button" role="radio" aria-checked={format === f} onClick={() => setFormat(f)} className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 ring-1 transition ${format === f ? 'bg-ink text-cream ring-ink' : 'bg-white ring-ink/15'}`} data-testid={`request-format-${f}`}><Icon name={f === 'online' ? 'video' : 'pin'} size={14} /> {FORMAT_LABEL[f]}</button>)}
              </div>
            </div>
          )}
          {formats && format === 'in-person' && (
            <label className="grid gap-1 font-medium">Where would you like to meet?
              {info?.inPersonNote && <span className="font-normal text-ink-mute">Dina teaches face to face in: {info.inPersonNote}</span>}
              <input className="input" value={location} onChange={(e) => setLocation(e.target.value)} maxLength={120} placeholder="An address, a café or an area" data-testid="request-location" /></label>
          )}
          {formats && (
            <label className="grid gap-1 font-medium">What would you like to work on?
              <input className="input" value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={120} placeholder="For example: speaking for a job interview, the past tenses" data-testid="request-topic" /></label>
          )}
          <label className="grid gap-1 font-medium">Anything else Dina should know? <span className="font-normal text-ink-mute">(optional)</span>
            <textarea className="input min-h-[64px]" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="For example: I’m travelling to Madrid next month" data-testid="request-note" /></label>
          {error && <p role="alert" className="rounded-xl bg-terracotta-50 px-3 py-2 text-terracotta-dark">{error}</p>}
          <button type="button" className="btn-primary w-full justify-center" disabled={busy || (!!formats && format === 'in-person' && location.trim().length < 3)} onClick={() => void send()} data-testid="request-send">{busy ? 'Sending…' : 'Send request'}</button>
        </div>
      </Sheet>
    </section>
  );
}
