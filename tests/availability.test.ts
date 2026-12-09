import { describe, expect, it } from 'vitest';
import { cleanAvailability, freeSlots, isFreeSlot, isFreeTime, requestDetails, type Availability } from '../supabase/functions/_shared/availability';

// Monday 7 December 2026, 08:00 in Madrid (07:00 UTC).
const NOW = Date.UTC(2026, 11, 7, 7, 0);
const av = (over: Partial<Availability> = {}): Availability => ({ open: true, weekly: [{ day: 1, start: '09:00', end: '12:00' }, { day: 3, start: '17:00', end: '19:00' }], blocked: [], slotMin: 60, tz: 'Europe/Madrid', noticeHours: 24, weeksAhead: 2, formats: ['online', 'in-person'], ...over });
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
    expect(c).toMatchObject({ open: true, slotMin: 15, tz: 'Europe/Madrid', noticeHours: 0, weeksAhead: 12 });
    expect(cleanAvailability(null).open).toBe(false);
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
