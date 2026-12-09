import { describe, expect, it } from 'vitest';
import { kindSlip, spellingMarks } from '../src/lib/answer';


describe('kind spelling', () => {
  it('counts a typing slip in a longer word as right', () => {
    expect(kindSlip('tienses', 'tienes')).toBe(true);
    expect(kindSlip('hablamso', 'hablamos', 'spelling')).toBe(true);
    expect(kindSlip('Quiieres', 'Quieres')).toBe(true); // a key pressed twice
    expect(kindSlip('tienes que estudair', 'tienes que estudiar')).toBe(true); // two letters swapped
  });
  it('never forgives another real form or a short word', () => {
    expect(kindSlip('hablo', 'habla', 'person-agreement')).toBe(false);
    expect(kindSlip('tuve', 'tube')).toBe(false);
    expect(kindSlip('xyzzyq', 'tienes')).toBe(false);
    expect(kindSlip('hablábamos', 'hablamos')).toBe(false); // another tense
    expect(kindSlip('comemos', 'comimos')).toBe(false);
    expect(kindSlip('comiendo', 'comido')).toBe(false); // gerund for participle
  });
  it('never forgives a changed vowel, which is how Spanish marks person, tense and stem', () => {
    expect(kindSlip('pieden', 'piden')).toBe(false);
    expect(kindSlip('quieremos', 'queremos')).toBe(false);
    expect(kindSlip('hermana', 'hermano')).toBe(false);
  });
  it('gives each word its own allowance, so a short word or an article does not stretch it', () => {
    expect(kindSlip('Ha terminado', 'He terminado')).toBe(false);
    expect(kindSlip('Está estudiando', 'Estás estudiando')).toBe(false);
    expect(kindSlip('el huevo', 'el queso')).toBe(false);
    expect(kindSlip('la pastilla', 'la pantalla')).toBe(false);
    expect(kindSlip('tengo que', 'tengoque')).toBe(false);
  });
  it('marks the letters that differ', () => {
    expect(spellingMarks('tienses', 'tienes')).toEqual([false, false, false, false, false, false]);
    expect(spellingMarks('tines', 'tienes')).toEqual([false, false, true, false, false, false]);
    expect(spellingMarks('estas', 'estás')).toEqual([false, false, false, true, false]);
  });
});
