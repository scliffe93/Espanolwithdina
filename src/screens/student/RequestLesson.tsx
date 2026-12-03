import { useMemo, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/ui';
import { usePlatform, usePlatformQuery, useRefresh } from '../../lib/platform/context';
import { browserZone, fmtDateTime, fmtTime, utcIsoToZoned } from '../../lib/platform/time';
import type { LessonRequest } from '../../lib/platform/types';
import { useStore } from '../../lib/store';

const STATUS: Record<LessonRequest['status'], { label: string; cls: string }> = {
  pending: { label: 'Waiting for Dina', cls: 'bg-saffron-50 text-ink ring-1 ring-saffron/50' },
  accepted: { label: 'Booked', cls: 'bg-olive-50 text-olive ring-1 ring-olive/30' },
  declined: { label: 'Not possible', cls: 'bg-terracotta-50 text-terracotta-dark ring-1 ring-terracotta/30' },
  cancelled: { label: 'Cancelled', cls: 'bg-white text-ink-mute ring-1 ring-ink/10' },
};

/** The student asks for one of Dina's free times; nothing is booked until she accepts. */
export function RequestLesson({ className = '' }: { className?: string }) {
  const { backend } = usePlatform();
  const { notify } = useStore();
  const zone = browserZone();
  const slots = usePlatformQuery((b) => b.lessonSlots().catch(() => null));
  const mine = usePlatformQuery((b) => b.lessonRequests().catch(() => [] as LessonRequest[]));
  useRefresh(() => { mine.reload(); slots.reload(); });
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const byDay = useMemo(() => {
    const days = new Map<string, string[]>();
    for (const s of slots.data?.slots ?? []) { const d = utcIsoToZoned(s.startsAt, zone).date; days.set(d, [...(days.get(d) ?? []), s.startsAt]); }
    return [...days.entries()];
  }, [slots.data, zone]);
  // Recent requests only: anything still waiting, and answers from the last two weeks.
  const recent = (mine.data ?? []).filter((r) => r.status === 'pending' || Date.now() - Date.parse(r.updatedAt) < 14 * 86_400_000).slice(0, 5);
  if (!slots.data?.open && !recent.length) return null;
  const send = async () => {
    if (!backend || !pick || !slots.data) return;
    setBusy(true); setError(null);
    try {
      await backend.requestLesson({ startsAt: pick, durationMin: slots.data.slotMin, note, tz: zone });
      notify('Request sent', `Dina will see it and answer. Asked for ${fmtDateTime(pick, zone)}.`);
      setOpen(false); setPick(null); setNote(''); slots.reload(); mine.reload();
    } catch (e) { setError((e as Error).message); slots.reload(); } finally { setBusy(false); }
  };
  const cancel = async (r: LessonRequest) => {
    if (!backend) return;
    try { await backend.cancelLessonRequest(r.id); mine.reload(); slots.reload(); } catch (e) { notify('Could not cancel', (e as Error).message); }
  };
  const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <section className={`card p-5 ${className}`} data-testid="request-lesson">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-saffron/25"><Icon name="calendar" size={18} /></span>
        <p className="min-w-0 flex-1"><b className="block">Ask Dina for a lesson</b><span className="text-sm text-ink-soft">{slots.data?.open ? `${slots.data.slots.length} free time${slots.data.slots.length === 1 ? '' : 's'} in the next ${slots.data.weeksAhead} week${slots.data.weeksAhead === 1 ? '' : 's'}.` : 'Dina is not taking requests at the moment.'}</span></p>
        {slots.data?.open && slots.data.slots.length > 0 && <button type="button" className="btn-primary !py-2" onClick={() => { setOpen(true); setError(null); }} data-testid="request-open">Choose a time</button>}
      </div>
      {recent.length > 0 && (
        <ul className="mt-3 grid gap-1.5" data-testid="my-requests">
          {recent.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-cream-100 px-3 py-2 text-sm" data-testid="my-request" data-status={r.status}>
              <span className="min-w-0 flex-1">{fmtDateTime(r.startsAt, zone)}{r.reply && <span className="block text-ink-soft">Dina: “{r.reply}”</span>}</span>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS[r.status].cls}`}>{STATUS[r.status].label}</span>
              {r.status === 'pending' && <button type="button" className="ctrl !py-1 !text-xs" onClick={() => void cancel(r)} data-testid="request-cancel">Cancel</button>}
            </li>
          ))}
        </ul>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} title="Choose a time">
        <div data-testid="request-sheet">
          <p className="mb-3 text-sm text-ink-soft">Times are in your time zone. Each lesson is {slots.data?.slotMin} minutes. Nothing is booked until Dina accepts.</p>
          <div className="grid max-h-[46vh] gap-3 overflow-y-auto pr-1">
            {byDay.map(([day, times]) => (
              <div key={day}>
                <p className="mb-1.5 text-sm font-semibold">{dayLabel(day)}</p>
                <div className="flex flex-wrap gap-1.5">
                  {times.map((t) => <button key={t} type="button" aria-pressed={pick === t} onClick={() => setPick(t)} className={`rounded-full px-3 py-1.5 text-sm ring-1 transition ${pick === t ? 'bg-ink text-cream ring-ink' : 'bg-white ring-ink/15 hover:ring-ink/40'}`} data-testid="request-slot">{fmtTime(t, zone)}</button>)}
                </div>
              </div>
            ))}
          </div>
          <label className="mt-4 grid gap-1 text-sm font-medium">Anything Dina should know? <span className="font-normal text-ink-mute">(optional)</span>
            <textarea className="input min-h-[64px]" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="For example: I’d like to practise for my trip" data-testid="request-note" /></label>
          {error && <p role="alert" className="mt-2 rounded-xl bg-terracotta-50 px-3 py-2 text-sm text-terracotta-dark">{error}</p>}
          <button type="button" className="btn-primary mt-3 w-full justify-center" disabled={!pick || busy} onClick={() => void send()} data-testid="request-send">{busy ? 'Sending…' : pick ? `Ask for ${fmtDateTime(pick, zone)}` : 'Choose a time above'}</button>
        </div>
      </Sheet>
    </section>
  );
}
