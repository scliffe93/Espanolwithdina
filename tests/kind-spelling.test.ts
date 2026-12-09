import { describe, expect, it } from 'vitest';
import { classifyVerbError, kindSlip, spellingMarks } from '../src/lib/answer';
import { VERB_BY_INF } from '../src/data/verbs';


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
  it('a vowel mistake stays a mistake even with a typo beside it or the vowel typed twice', () => {
    expect(kindSlip('quieremoz', 'queremos', 'spelling')).toBe(false);
    expect(kindSlip('piensamoz', 'pensamos', 'spelling')).toBe(false);
    expect(kindSlip('quiieremos', 'queremos', 'spelling')).toBe(false);
    expect(kindSlip('piiensamos', 'pensamos', 'spelling')).toBe(false);
    expect(kindSlip('puueden', 'pueden', 'spelling')).toBe(true); // the right vowel, pressed twice
  });
  it('a plural for a singular is a number mistake', () => {
    expect(kindSlip('ventanas', 'ventana', 'vocabulary')).toBe(false);
    expect(kindSlip('la ventanas', 'la ventana', 'vocabulary')).toBe(false);
  });
  it('a typo in the participle or gerund of an irregular verb is a slip; the made-regular form is not', () => {
    const cat = (inf: string, tense: Parameters<typeof classifyVerbError>[1], person: number, given: string) => classifyVerbError(VERB_BY_INF[inf], tense, person, given);
    expect(cat('estar', 'perfect', 0, 'he esttado')).toBe('spelling');
    expect(kindSlip('he esttado', 'he estado', cat('estar', 'perfect', 0, 'he esttado'))).toBe(true);
    expect(cat('tener', 'progressive', 0, 'estoy teneindo')).toBe('spelling');
    expect(cat('hacer', 'perfect', 0, 'he hacido')).toBe('irregular-verb');
    expect(cat('dormir', 'progressive', 0, 'estoy dormiendo')).toBe('stem-change');
  });
  it('a form built straight from the infinitive is the irregular verb not known, not a slip', () => {
    const cat = (inf: string, tense: Parameters<typeof classifyVerbError>[1], person: number, given: string) => classifyVerbError(VERB_BY_INF[inf], tense, person, given);
    expect(cat('tener', 'subjunctive', 3, 'tenamos')).toBe('irregular-verb');
    expect(kindSlip('tenamos', 'tengamos', cat('tener', 'subjunctive', 3, 'tenamos'))).toBe(false);
    expect(cat('tener', 'future', 0, 'teneré')).toBe('irregular-verb');
    expect(cat('hacer', 'preterite', 0, 'hací')).toBe('irregular-verb');
  });
  it('marks the letters that differ', () => {
    expect(spellingMarks('tienses', 'tienes')).toEqual([false, false, false, false, false, false]);
    expect(spellingMarks('tines', 'tienes')).toEqual([false, false, true, false, false, false]);
    expect(spellingMarks('estas', 'estás')).toEqual([false, false, false, true, false]);
  });
});
