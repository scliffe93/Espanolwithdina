import { describe, expect, it } from 'vitest';
import { searchVerbs } from '../src/screens/teach/ReleaseBlocks';

describe('finding a verb to release', () => {
  it('finds by the start of the infinitive first, most common first', () => {
    const r = searchVerbs('vol');
    expect(r[0]).toBe('volver');
    expect(r).toContain('volar');
  });
  it('finds by a conjugated form', () => {
    expect(searchVerbs('tengo')[0]).toBe('tener');
    expect(searchVerbs('fuimos')).toEqual(expect.arrayContaining(['ir', 'ser']));
  });
  it('finds by the English meaning, without accents mattering', () => {
    expect(searchVerbs('to sleep')).toContain('dormir');
    expect(searchVerbs('to go').slice(0, 3)).toContain('ir');
    expect(searchVerbs('oir')[0]).toBe('oír');
    expect(searchVerbs('despues')).toEqual([]);
  });
  it('needs at least two letters, and keeps the list short', () => {
    expect(searchVerbs('a')).toEqual([]);
    expect(searchVerbs('ar').length).toBeLessThanOrEqual(30);
  });
});
