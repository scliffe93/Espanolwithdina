import { describe, expect, it } from 'vitest';
import { kindSlip, spellingMarks } from '../src/lib/answer';


describe('kind spelling', () => {
  it('counts a one-letter slip in a longer word as right', () => {
    expect(kindSlip('tienses', 'tienes')).toBe(true);
    expect(kindSlip('hablamso', 'hablamos', 'spelling')).toBe(true);
  });
  it('never forgives another real form or a short word', () => {
    expect(kindSlip('hablo', 'habla', 'person-agreement')).toBe(false);
    expect(kindSlip('tuve', 'tube')).toBe(false);
    expect(kindSlip('xyzzyq', 'tienes')).toBe(false);
  });
  it('marks the letters that differ', () => {
    expect(spellingMarks('tienses', 'tienes')).toEqual([false, false, false, false, false, false]);
    expect(spellingMarks('tines', 'tienes')).toEqual([false, false, true, false, false, false]);
    expect(spellingMarks('estas', 'estás')).toEqual([false, false, false, true, false]);
  });
});
