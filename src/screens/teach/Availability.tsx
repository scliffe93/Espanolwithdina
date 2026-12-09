import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/ui';
import { usePlatform, usePlatformQuery, useRefresh } from '../../lib/platform/context';
import { COMMON_ZONES, browserZone, fmtDateTime, utcIsoToZoned, zoneLabel } from '../../lib/platform/time';
import type { Availability, BlockedTime, Booking, LessonRequest, Person, WeeklyHours } from '../../lib/platform/types';
import { LESSON_LENGTHS, START_STEPS, cleanAvailability, freeWindows } from '../../../supabase/functions/_shared/availability';
import { useStore } from '../../lib/store';
import { BookingForm } from './BookingForm';
import { useAction } from './shared';

// The teacher's hours (when students may ask for a lesson) and the requests that come in.

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const orList = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} or ${xs[xs.length - 1]}` : xs[0] ?? '');
const lengthLabel = (m: number) => (m === 60 ? '1 hour' : m === 90 ? '1½ hours' : m === 120 ? '2 hours' : `${m} min`);
const NOTICE = [{ h: 2, label: '2 hours' }, { h: 12, label: '12 hours' }, { h: 24, label: '1 day' }, { h: 48, label: '2 days' }, { h: 72, label: '3 days' }];

/** Her hours: weekly times, blocked dates, lesson length, notice and how far ahead students can ask. */
export function AvailabilityEditor({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { backend } = usePlatform();
  const { notify } = useStore();
  const { run, busy, error } = useAction();
  const cfg = usePlatformQuery((b) => b.teacherConfig(), [open]);
  const bookings = usePlatformQuery((b) => b.bookings({ from: new Date().toISOString() }), [open]);
  const [av, setAv] = useState<Availability>(() => cleanAvailability({ tz: browserZone() }));
  useEffect(() => { if (open && cfg.data) setAv(cleanAvailability(cfg.data.availability ?? { tz: browserZone() })); }, [open, cfg.data]);
  const set = (patch: Partial<Availability>) => setAv((a) => ({ ...a, ...patch }));
  const setRow = (i: number, patch: Partial<WeeklyHours>) => set({ weekly: av.weekly.map((w, k) => (k === i ? { ...w, ...patch } : w)) });
  const setBlock = (i: number, patch: Partial<BlockedTime>) => set({ blocked: av.blocked.map((b, k) => (k === i ? { ...b, ...patch } : b)) });
  const clean = cleanAvailability(av);
  // What students will see: her free time over the coming weeks, in hours and days.
  const preview = useMemo(() => {
    const w = freeWindows({ ...clean, open: true }, (bookings.data ?? []).filter((b) => b.status === 'scheduled'), Date.now());
    const hours = Math.round(w.reduce((n, x) => n + (Date.parse(x.endsAt) - Date.parse(x.startsAt)), 0) / 3_600_000);
    return { hours, days: new Set(w.map((x) => utcIsoToZoned(x.startsAt, clean.tz).date)).size, first: w[0]?.startsAt };
  }, [JSON.stringify(clean), bookings.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const dropped = av.weekly.length - clean.weekly.length;
  const save = async () => {
    if (!backend || !cfg.data) return;
    const saved = await run(() => backend.saveTeacherConfig({ ...cfg.data!, availability: clean }));
    if (saved) { notify('Hours saved', clean.open ? `Students can now choose from ${preview.hours} hour${preview.hours === 1 ? '' : 's'} of free time in the next ${clean.weeksAhead} week${clean.weeksAhead === 1 ? '' : 's'}.` : 'Students cannot ask for lessons until you switch it on.'); onClose(); }
  };
  const today = utcIsoToZoned(new Date().toISOString(), clean.tz).date;
  return (
    <Sheet open={open} onClose={onClose} title="Your hours for lessons" wide>
      <div className="grid gap-5 text-sm" data-testid="availability-editor">
        <label className="flex items-center justify-between gap-3 rounded-2xl bg-white p-3 ring-1 ring-ink/10">
          <span><b className="block">Students can ask for lessons</b><span className="text-ink-mute">They see your free times and send a request. Nothing is booked until you accept.</span></span>
          <input type="checkbox" className="h-5 w-5 accent-terracotta" checked={av.open} onChange={(e) => set({ open: e.target.checked })} data-testid="availability-open" />
        </label>

        <section>
          <p className="mb-2 font-semibold">Weekly hours <span className="font-normal text-ink-mute">· in {zoneLabel(av.tz)}</span></p>
          {av.weekly.length === 0 && <p className="mb-2 text-ink-mute">No hours yet. Add the times you teach each week.</p>}
          <ul className="grid gap-2">
            {av.weekly.map((w, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2" data-testid="availability-row">
                <select className="input !w-40 !py-2" value={w.day} onChange={(e) => setRow(i, { day: Number(e.target.value) })} aria-label="Day">{DAYS.map((d, k) => <option key={d} value={k + 1}>{d}</option>)}</select>
                <input type="time" className="input !w-36 !py-2" value={w.start} onChange={(e) => setRow(i, { start: e.target.value })} aria-label="From" step={900} />
                <span>to</span>
                <input type="time" className="input !w-36 !py-2" value={w.end} onChange={(e) => setRow(i, { end: e.target.value })} aria-label="Until" step={900} />
                <button type="button" className="ctrl !px-2" aria-label="Remove these hours" onClick={() => set({ weekly: av.weekly.filter((_, k) => k !== i) })}><Icon name="x" size={13} /></button>
              </li>
            ))}
          </ul>
          {dropped > 0 && <p className="mt-1 text-terracotta-dark">Check the times: each must end after it starts.</p>}
          <button type="button" className="ctrl mt-2" onClick={() => { const last = av.weekly[av.weekly.length - 1]; set({ weekly: [...av.weekly, { day: last ? (last.day % 7) + 1 : 1, start: last?.start ?? '09:00', end: last?.end ?? '12:00' }] }); }} data-testid="availability-add"><Icon name="plus" size={13} /> Add hours</button>
        </section>

        <section>
          <p className="mb-2 font-semibold">Blocked out <span className="font-normal text-ink-mute">· holidays, appointments: no lessons offered</span></p>
          <ul className="grid gap-2">
            {av.blocked.map((b, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2" data-testid="blocked-row">
                <input type="date" className="input !w-40 !py-2" value={b.from} min={today} onChange={(e) => setBlock(i, { from: e.target.value, to: b.to < e.target.value ? e.target.value : b.to })} aria-label="From date" />
                <span>to</span>
                <input type="date" className="input !w-40 !py-2" value={b.to} min={b.from} onChange={(e) => setBlock(i, { to: e.target.value })} aria-label="To date" />
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!b.start} onChange={(e) => setBlock(i, e.target.checked ? { start: '09:00', end: '13:00' } : { start: undefined, end: undefined })} /> part of the day</label>
                {b.start && <><input type="time" className="input !w-28 !py-2" value={b.start} onChange={(e) => setBlock(i, { start: e.target.value })} aria-label="Blocked from" /><span>to</span><input type="time" className="input !w-28 !py-2" value={b.end} onChange={(e) => setBlock(i, { end: e.target.value })} aria-label="Blocked until" /></>}
                <input className="input !w-40 !py-2" value={b.note ?? ''} onChange={(e) => setBlock(i, { note: e.target.value })} placeholder="Note (only you see it)" aria-label="Note" />
                <button type="button" className="ctrl !px-2" aria-label="Remove" onClick={() => set({ blocked: av.blocked.filter((_, k) => k !== i) })}><Icon name="x" size={13} /></button>
              </li>
            ))}
          </ul>
          <button type="button" className="ctrl mt-2" onClick={() => set({ blocked: [...av.blocked, { from: today, to: today }] })} data-testid="blocked-add"><Icon name="plus" size={13} /> Block out time</button>
        </section>

        <section>
          <p className="mb-2 font-semibold">Lessons you offer</p>
          <div className="flex flex-wrap gap-4">
            {([['online', 'Online'], ['in-person', 'Face to face']] as const).map(([f, label]) => (
              <label key={f} className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-terracotta" checked={av.formats.includes(f)} onChange={(e) => set({ formats: e.target.checked ? [...new Set([...av.formats, f])] : av.formats.filter((x) => x !== f) })} data-testid={`availability-format-${f}`} /> {label}</label>
            ))}
          </div>
          {av.formats.length === 0 && <p className="mt-1 text-terracotta-dark">Tick at least one, or students will only be offered online lessons.</p>}
          {av.formats.includes('in-person') && <input className="input mt-2 !py-2" value={av.inPersonNote ?? ''} onChange={(e) => set({ inPersonNote: e.target.value })} maxLength={160} placeholder="Where you teach face to face, shown to students: e.g. Leeds city centre, or your home nearby" data-testid="availability-inperson-note" />}
        </section>

        <section>
          <p className="mb-2 font-semibold">Lesson lengths students can choose</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Lesson lengths">
            {LESSON_LENGTHS.map((m) => {
              const on = av.lengths.includes(m);
              return <button key={m} type="button" aria-pressed={on} onClick={() => set({ lengths: on ? av.lengths.filter((x) => x !== m) : [...av.lengths, m].sort((a, b) => a - b) })} className={`rounded-full px-4 py-2 ring-1 transition ${on ? 'bg-ink text-cream ring-ink' : 'bg-white ring-ink/15 hover:ring-ink/40'}`} data-testid={`availability-length-${m}`}>{lengthLabel(m)}</button>;
            })}
          </div>
          {av.lengths.length === 0 && <p className="mt-1 text-terracotta-dark">Choose at least one, or students will only be offered {lengthLabel(clean.slotMin)}.</p>}
        </section>

        <section className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1"><span className="font-semibold">Lessons can start</span>
            <select className="input !py-2" value={av.stepMin} onChange={(e) => set({ stepMin: Number(e.target.value) })} data-testid="availability-step">{START_STEPS.map((m) => <option key={m} value={m}>{m === 15 ? 'Every quarter hour (9:00, 9:15…)' : m === 30 ? 'On the hour and half hour' : 'On the hour only'}</option>)}</select></label>
          <label className="grid gap-1"><span className="font-semibold">Notice you need</span>
            <select className="input !py-2" value={av.noticeHours} onChange={(e) => set({ noticeHours: Number(e.target.value) })}>{NOTICE.map((n) => <option key={n.h} value={n.h}>{n.label}</option>)}</select></label>
          <label className="grid gap-1"><span className="font-semibold">Students can look ahead</span>
            <select className="input !py-2" value={av.weeksAhead} onChange={(e) => set({ weeksAhead: Number(e.target.value) })}>{[1, 2, 3, 4, 6, 8].map((w) => <option key={w} value={w}>{w} week{w === 1 ? '' : 's'}</option>)}</select></label>
          <label className="grid gap-1"><span className="font-semibold">Your time zone</span>
            <select className="input !py-2" value={av.tz} onChange={(e) => set({ tz: e.target.value })}>{[...new Set([av.tz, ...COMMON_ZONES])].map((z) => <option key={z} value={z}>{zoneLabel(z)}</option>)}</select></label>
        </section>

        <p className="rounded-2xl bg-cream-100 p-3" data-testid="availability-preview">{clean.weekly.length ? <>Students will see <b>{preview.hours} hour{preview.hours === 1 ? '' : 's'}</b> of free time on <b>{preview.days} day{preview.days === 1 ? '' : 's'}</b> over the next {clean.weeksAhead} week{clean.weeksAhead === 1 ? '' : 's'}{preview.first ? <>, from <b>{fmtDateTime(preview.first, clean.tz)}</b></> : ''}, and choose lessons of {orList(clean.lengths.map(lengthLabel))}. Times already booked are left out.</> : 'Add some weekly hours to see what students will be offered.'}</p>
        {error && <p role="alert" className="rounded-xl bg-terracotta-50 px-3 py-2 text-terracotta-dark">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-primary" disabled={busy || !cfg.data} onClick={save} data-testid="availability-save"><Icon name="check" size={16} /> Save</button>
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Sheet>
  );
}

/** Requests from students, waiting for an answer: accept (booking the lesson) or decline with a note. */
export function LessonRequests({ people, zone, className = '' }: { people: Person[]; zone: string; className?: string }) {
  const { backend } = usePlatform();
  const { notify } = useStore();
  const { run, busy, error } = useAction();
  const q = usePlatformQuery((b) => b.lessonRequests().catch(() => [] as LessonRequest[]));
  useRefresh(q.reload);
  const [accepting, setAccepting] = useState<LessonRequest | null>(null);
  const [declining, setDeclining] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const waiting = (q.data ?? []).filter((r) => r.status === 'pending').sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  if (!waiting.length && !accepting) return null;
  const nameOf = (id: string) => people.find((p) => p.id === id)?.firstName ?? 'A student';
  const at = accepting ? utcIsoToZoned(accepting.startsAt, zone) : null;
  const accepted = async (b: Booking) => {
    if (!backend || !accepting) return;
    const r = accepting; setAccepting(null);
    const ok = await run(() => backend.answerLessonRequest(r.id, { status: 'accepted', bookingId: b.id }));
    if (ok) { q.reload(); notify('Request accepted', `${nameOf(r.studentId)}’s lesson is booked for ${fmtDateTime(r.startsAt, zone)}.`); }
  };
  // A request to move a lesson: one tap moves it (the student is told it has moved) and marks the request accepted.
  const moveIt = async (r: LessonRequest) => {
    if (!backend || !r.moveOf) return;
    const ok = await run(async () => {
      const lesson = (await backend.bookings({ studentId: r.studentId, includeCancelled: true })).find((b) => b.id === r.moveOf);
      if (!lesson || lesson.status !== 'scheduled') throw new Error('That lesson is no longer booked, so it cannot be moved. Decline the request instead.');
      if (lesson.startsAt !== r.startsAt) await backend.updateBooking(lesson.id, { startsAt: r.startsAt });
      return backend.answerLessonRequest(r.id, { status: 'accepted', bookingId: lesson.id });
    }, people, zone);
    if (ok) { q.reload(); notify('Lesson moved', `${nameOf(r.studentId)}’s lesson is now ${fmtDateTime(r.startsAt, zone)}.`); }
  };
  const decline = async (r: LessonRequest) => {
    if (!backend) return;
    const ok = await run(() => backend.answerLessonRequest(r.id, { status: 'declined', reply }));
    if (ok) { setDeclining(null); setReply(''); q.reload(); notify('Request declined', `${nameOf(r.studentId)} has been told.`); }
  };
  return (
    <section className={`card p-5 ${className}`} data-testid="lesson-requests">
      <h2 className="text-lg font-semibold">Lesson requests <span className="ml-1 rounded-full bg-terracotta px-2 py-0.5 text-xs font-bold text-white">{waiting.length}</span></h2>
      <ul className="mt-3 grid gap-2">
        {waiting.map((r) => (
          <li key={r.id} className="rounded-2xl bg-cream-100 p-3" data-testid="lesson-request">
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1">
                {r.moveOf
                  ? <p><b>{nameOf(r.studentId)}</b> asks to move a lesson to <b>{fmtDateTime(r.startsAt, zone)}</b> · {r.durationMin} min</p>
                  : <p><b>{nameOf(r.studentId)}</b> · {fmtDateTime(r.startsAt, zone)} · {r.durationMin} min</p>}
                <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-ink-soft" data-testid="request-details">
                  {r.moveOf && r.fromStartsAt && <span className="inline-flex items-center gap-1"><Icon name="clock" size={13} /> Booked now for {fmtDateTime(r.fromStartsAt, zone)}</span>}
                  <span className="inline-flex items-center gap-1"><Icon name={r.format === 'in-person' ? 'pin' : 'video'} size={13} /> {r.format === 'in-person' ? `Face to face${r.location ? `: ${r.location}` : ''}` : 'Online'}</span>
                  {r.topic && <span><b className="font-medium text-ink">{r.moveOf ? 'Lesson:' : 'Wants to work on:'}</b> {r.topic}</span>}
                </p>
                {r.note && <p className="mt-0.5 text-sm text-ink-soft">“{r.note}”</p>}
              </div>
              <button type="button" className="btn-dark !py-1.5 !text-sm" disabled={busy} onClick={() => (r.moveOf ? void moveIt(r) : setAccepting(r))} data-testid="request-accept"><Icon name="check" size={14} /> {r.moveOf ? 'Move it' : 'Accept'}</button>
              <button type="button" className="ctrl !py-1.5" disabled={busy} onClick={() => { setDeclining(declining === r.id ? null : r.id); setReply(''); }} data-testid="request-decline">Decline</button>
            </div>
            {declining === r.id && (
              <div className="mt-2 flex flex-wrap gap-2">
                <input className="input min-w-0 flex-1 !py-2" value={reply} onChange={(e) => setReply(e.target.value)} placeholder="A note for them (optional): ¿Te va bien el jueves?" maxLength={300} data-testid="request-reply" />
                <button type="button" className="btn-dark !py-1.5 !text-sm" disabled={busy} onClick={() => void decline(r)} data-testid="request-decline-go">Send</button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="mt-2 rounded-xl bg-terracotta-50 px-3 py-2 text-sm text-terracotta-dark" data-testid="request-error">{error}</p>}
      <BookingForm open={!!accepting} onClose={() => setAccepting(null)} people={people} prefill={accepting && at ? { studentId: accepting.studentId, date: at.date, time: at.time, zone, durationMin: accepting.durationMin, topic: (accepting.topic || accepting.note || 'Lesson').slice(0, 80), format: accepting.format ?? 'online', location: accepting.format === 'in-person' ? accepting.location ?? '' : '', notes: accepting.note ? `From ${nameOf(accepting.studentId)}: ${accepting.note}` : '' } : undefined} viewZone={zone} onSaved={(b) => void accepted(b)} />
    </section>
  );
}
