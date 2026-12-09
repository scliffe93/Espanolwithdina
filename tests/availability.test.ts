import { describe, expect, it } from 'vitest';
import { cleanAvailability, freeSlots, freeWindows, isFreeSlot, isFreeTime, onStep, requestDetails, startTimes, type Availability } from '../supabase/functions/_shared/availability';

// Monday 7 December 2026, 08:00 in Madrid (07:00 UTC).
const NOW = Date.UTC(2026, 11, 7, 7, 0);
// Fixed hour-long lessons on the hour (as before students could choose); the flexible tests below override these.
const av = (over: Partial<Availability> = {}): Availability => ({ open: true, weekly: [{ day: 1, start: '09:00', end: '12:00' }, { day: 3, start: '17:00', end: '19:00' }], blocked: [], slotMin: 60, lengths: [60], stepMin: 60, tz: 'Europe/Madrid', noticeHours: 24, weeksAhead: 2, formats: ['online', 'in-person'], ...over });
const madrid = (iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

describe('free lesson slots', () => {
  it('cuts the weekly hours into lessons, in the teacher’s time zone, after the notice period', () => {
    const s = freeSlots(av(), [], NOW);
    // Monday 7 Dec is within 24 hours' notice, so the first slots are Wednesday 9 Dec 17:00 and 18:00.
    expect(s.slice(0, 2).map((x) => madrid(x.startsAt))).toEqual(['Wed 9 Dec, 17:00', 'Wed 9 Dec, 18:00']);
    expect(madrid(s[2].startsAt)).toBe('Mon 14 Dec, 09:00');
    expect(s.every((x) => x.durationMin === 60)).toBe(true);
    // two weeks ahead: Wed 9, Mon 14, Wed 16, Mon 21 → 2 + 3 + 2 + 3
    expect(s.length).toBe(10);
  });
  it('leaves out lessons already booked or requested, and blocked days and hours', () => {
    const busy = [{ startsAt: '2026-12-09T16:30:00Z', durationMin: 45 }]; // 17:30–18:15 Madrid: both Wednesday slots overlap
    const s = freeSlots(av({ blocked: [{ from: '2026-12-14', to: '2026-12-14' }, { from: '2026-12-21', to: '2026-12-21', start: '10:00', end: '11:00' }] }), busy, NOW);
    const shown = s.map((x) => madrid(x.startsAt));
    expect(shown.some((x) => x.startsWith('Wed 9 Dec'))).toBe(false);
    expect(shown.some((x) => x.startsWith('Mon 14 Dec'))).toBe(false);
    expect(shown.filter((x) => x.startsWith('Mon 21 Dec'))).toEqual(['Mon 21 Dec, 09:00', 'Mon 21 Dec, 11:00']);
  });
  it('for moving a longer lesson: the usual start times, each with room for the whole lesson', () => {
    // A 90-minute lesson: Monday 09:00–12:00 fits it at 09:00 and 10:00 (not 11:00); Wednesday 17:00–19:00 at 17:00 only.
    const s = freeSlots(av(), [], NOW, 300, 90);
    expect(s.filter((x) => madrid(x.startsAt).startsWith('Mon 14 Dec')).map((x) => madrid(x.startsAt))).toEqual(['Mon 14 Dec, 09:00', 'Mon 14 Dec, 10:00']);
    expect(s.filter((x) => madrid(x.startsAt).startsWith('Wed 9 Dec')).map((x) => madrid(x.startsAt))).toEqual(['Wed 9 Dec, 17:00']);
    expect(s.every((x) => x.durationMin === 90)).toBe(true);
    // Something at 10:45 rules out 10:00 for 90 minutes but not 09:00.
    const busy = [{ startsAt: '2026-12-14T09:45:00Z', durationMin: 15 }];
    expect(isFreeTime(av(), busy, '2026-12-14T08:00:00.000Z', 90, NOW)).toBe(true);
    expect(isFreeTime(av(), busy, '2026-12-14T09:00:00.000Z', 90, NOW)).toBe(false);
    // Not on her usual steps, or past the end of her hours.
    expect(isFreeTime(av(), [], '2026-12-14T08:30:00.000Z', 90, NOW)).toBe(false);
    expect(isFreeTime(av(), [], '2026-12-14T10:00:00.000Z', 90, NOW)).toBe(false);
    // A new request still has to be her usual length.
    expect(isFreeSlot(av(), [], '2026-12-14T08:00:00.000Z', 90, NOW)).toBe(false);
    expect(isFreeSlot(av(), [], '2026-12-14T08:00:00.000Z', 60, NOW)).toBe(true);
  });
  it('offers nothing when closed or with no hours', () => {
    expect(freeSlots(av({ open: false }), [], NOW)).toEqual([]);
    expect(freeSlots(av({ weekly: [] }), [], NOW)).toEqual([]);
  });
  it('checks a requested time is one of the free slots, with the right length', () => {
    const first = freeSlots(av(), [], NOW)[0];
    expect(isFreeSlot(av(), [], first.startsAt, 60, NOW)).toBe(true);
    expect(isFreeSlot(av(), [], first.startsAt, 90, NOW)).toBe(false);
    expect(isFreeSlot(av(), [], '2026-12-09T16:15:00Z', 60, NOW)).toBe(false); // not on the hour she offers
    expect(isFreeSlot(av(), [first], first.startsAt, 60, NOW)).toBe(false); // already taken
  });
  it('keeps the same local time across the clocks changing', () => {
    // Spring forward in Madrid: Sunday 28 March 2027. Mondays either side stay at 09:00 local.
    const s = freeSlots(av({ weekly: [{ day: 1, start: '09:00', end: '10:00' }], weeksAhead: 3, noticeHours: 0 }), [], Date.UTC(2027, 2, 15, 12));
    expect(s.map((x) => madrid(x.startsAt))).toEqual(['Mon 22 Mar, 09:00', 'Mon 29 Mar, 09:00', 'Mon 5 Apr, 09:00']);
  });
  it('cleans what is saved: bad times, days and zones are dropped or replaced', () => {
    const c = cleanAvailability({ open: true, weekly: [{ day: 9, start: '9:00', end: '10:00' }, { day: 2, start: '10:00', end: '09:00' }, { day: 2, start: '10:00', end: '12:30' }], blocked: [{ from: 'soon' }, { from: '2026-12-24', to: '2026-12-26', note: 'Navidad' }], slotMin: 5, tz: 'Mars/Base', noticeHours: -3, weeksAhead: 99 });
    expect(c.weekly).toEqual([{ day: 2, start: '10:00', end: '12:30' }]);
    expect(c.blocked).toEqual([{ from: '2026-12-24', to: '2026-12-26', note: 'Navidad' }]);
    expect(c).toMatchObject({ open: true, slotMin: 60, lengths: [30, 45, 60, 90], stepMin: 30, tz: 'Europe/Madrid', noticeHours: 0, weeksAhead: 12 });
    expect(cleanAvailability(null).open).toBe(false);
  });
  it('lengths and start steps: only ones on offer, the usual length always one of them', () => {
    expect(cleanAvailability({ lengths: [90, 30, 30, 7, 'x'], stepMin: 15, slotMin: 60 })).toMatchObject({ lengths: [30, 90], stepMin: 15, slotMin: 30 });
    expect(cleanAvailability({ lengths: [45, 60], slotMin: 45 })).toMatchObject({ lengths: [45, 60], slotMin: 45 });
    expect(cleanAvailability({ lengths: [], slotMin: 90 })).toMatchObject({ lengths: [90], slotMin: 90 });
    expect(cleanAvailability({ stepMin: 20 }).stepMin).toBe(30);
  });
});

describe('choosing a time and length freely', () => {
  const flex = (over: Partial<Availability> = {}) => av({ lengths: [30, 45, 60, 90], stepMin: 30, ...over });
  const iso = (madridTime: string) => new Date(Date.parse(`${madridTime}:00+01:00`)).toISOString(); // Madrid is UTC+1 in December
  it('her free time is her hours less what is taken, blocked or too soon; touching hours join up', () => {
    const w = freeWindows(flex({ weekly: [{ day: 1, start: '09:00', end: '12:00' }, { day: 1, start: '12:00', end: '14:00' }, { day: 3, start: '17:00', end: '19:00' }], blocked: [{ from: '2026-12-21', to: '2026-12-21', start: '10:00', end: '11:00' }] }), [{ startsAt: iso('2026-12-14T10:15'), durationMin: 45 }], NOW);
    expect(w.map((x) => `${madrid(x.startsAt)}–${madrid(x.endsAt).slice(-5)}`)).toEqual([
      'Wed 9 Dec, 17:00–19:00',
      'Mon 14 Dec, 09:00–10:15', 'Mon 14 Dec, 11:00–14:00',
      'Wed 16 Dec, 17:00–19:00',
      'Mon 21 Dec, 09:00–10:00', 'Mon 21 Dec, 11:00–14:00',
    ]);
    // The notice period cuts into a day: from Monday 7 Dec 08:00 with 26 hours' notice, Tuesday's hours start at 10:00.
    const cut = freeWindows(flex({ weekly: [{ day: 2, start: '09:00', end: '12:00' }], noticeHours: 26, weeksAhead: 1 }), [], NOW);
    expect(madrid(cut[0].startsAt)).toBe('Tue 8 Dec, 10:00');
  });
  it('a student may pick any length she offers, starting on her half hours, with room to finish', () => {
    expect(isFreeSlot(flex(), [], iso('2026-12-14T09:30'), 30, NOW)).toBe(true);
    expect(isFreeSlot(flex(), [], iso('2026-12-14T10:30'), 90, NOW)).toBe(true); // 10:30–12:00
    expect(isFreeSlot(flex(), [], iso('2026-12-14T11:00'), 90, NOW)).toBe(false); // would end after 12:00
    expect(isFreeSlot(flex(), [], iso('2026-12-14T10:15'), 30, NOW)).toBe(false); // not on her half hours
    expect(isFreeSlot(flex(), [], iso('2026-12-14T09:00'), 120, NOW)).toBe(false); // a length she does not offer
    expect(isFreeSlot(flex(), [{ startsAt: iso('2026-12-14T10:00'), durationMin: 60 }], iso('2026-12-14T09:30'), 45, NOW)).toBe(false); // runs into a lesson
    expect(isFreeSlot(flex(), [{ startsAt: iso('2026-12-14T10:00'), durationMin: 60 }], iso('2026-12-14T09:30'), 30, NOW)).toBe(true); // ends as it starts
    expect(isFreeSlot(flex({ stepMin: 15 }), [], iso('2026-12-14T10:15'), 45, NOW)).toBe(true);
    // A lesson can run from one set of hours into the next when they touch.
    expect(isFreeSlot(flex({ weekly: [{ day: 1, start: '09:00', end: '12:00' }, { day: 1, start: '12:00', end: '14:00' }] }), [], iso('2026-12-14T11:30'), 60, NOW)).toBe(true);
  });
  it('on the half hours even when that leaves a gap too short for another lesson', () => {
    // Tuesday 15 Dec: free from 08:30 to 13:00, with an hour's lesson booked at 08:30.
    const tue = flex({ weekly: [{ day: 2, start: '08:30', end: '13:00' }] });
    const busy = [{ startsAt: iso('2026-12-15T08:30'), durationMin: 60 }];
    expect(isFreeSlot(tue, busy, iso('2026-12-15T10:30'), 60, NOW)).toBe(true); // leaves 09:30–10:30 free
    expect(isFreeSlot(tue, busy, iso('2026-12-15T10:30'), 90, NOW)).toBe(true); // an hour and a half, to 12:00
    expect(isFreeSlot(tue, busy, iso('2026-12-15T09:00'), 60, NOW)).toBe(false); // runs into the 08:30 lesson
    const [w] = freeWindows(tue, busy, NOW).filter((x) => x.startsAt.startsWith('2026-12-15'));
    const hh = (m: number) => startTimes(w, m, 30, 'Europe/Madrid').map((t) => madrid(new Date(t).toISOString()).slice(-5));
    expect(hh(60)).toEqual(['09:30', '10:00', '10:30', '11:00', '11:30', '12:00']);
    expect(hh(90)).toEqual(['09:30', '10:00', '10:30', '11:00', '11:30']);
  });
  it('lists the start times in a stretch for a length, on the clock or from the stretch’s own start', () => {
    const w = { startsAt: iso('2026-12-14T09:10'), endsAt: iso('2026-12-14T11:00') };
    expect(startTimes(w, 45, 30, 'Europe/Madrid').map((t) => madrid(new Date(t).toISOString()).slice(-5))).toEqual(['09:30', '10:00']);
    expect(startTimes(w, 60, 60, 'Europe/Madrid', 'window').map((t) => madrid(new Date(t).toISOString()).slice(-5))).toEqual(['09:10']);
    expect(onStep(Date.parse(iso('2026-12-14T09:30')), 30, 'Europe/Madrid')).toBe(true);
    expect(onStep(Date.parse(iso('2026-12-14T09:30')), 60, 'Europe/Madrid')).toBe(false);
    // In a zone half an hour off, her half hours are still half hours.
    expect(onStep(Date.parse(iso('2026-12-14T09:30')), 30, 'Asia/Kolkata')).toBe(true);
  });
});

describe('what a student says with a request', () => {
  it('online or face to face, only as the teacher offers, with a place to meet for face to face', () => {
    expect(requestDetails({ format: 'online', topic: '  el pasado ', note: 'Hola' }, av())).toEqual({ format: 'online', topic: 'el pasado', note: 'Hola' });
    expect(requestDetails({ format: 'in-person', location: 'Café Nero, Leeds', topic: 'speaking' }, av())).toEqual({ format: 'in-person', location: 'Café Nero, Leeds', topic: 'speaking' });
    expect(requestDetails({ format: 'in-person', location: '' }, av())).toEqual({ error: 'Say where you would like to meet for a face-to-face lesson.' });
    expect('error' in requestDetails({ format: 'in-person', location: 'Leeds' }, av({ formats: ['online'] }))).toBe(true);
    expect('error' in requestDetails({ format: 'online' }, av({ formats: ['in-person'] }))).toBe(true);
    // Nothing chosen: the first kind she offers. A place given for an online lesson is dropped.
    expect(requestDetails({ location: 'Leeds' }, av({ formats: ['online'] }))).toEqual({ format: 'online' });
  });
  it('the teacher’s lesson types are cleaned too: at least one, and a short note on where', () => {
    expect(cleanAvailability({ formats: ['in-person', 'carrier pigeon'], inPersonNote: ' Leeds ' })).toMatchObject({ formats: ['in-person'], inPersonNote: 'Leeds' });
    expect(cleanAvailability({ formats: [] }).formats).toEqual(['online']);
    expect(cleanAvailability({}).formats).toEqual(['online', 'in-person']);
  });
});
