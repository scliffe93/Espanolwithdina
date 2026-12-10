import { describe, expect, it } from 'vitest';
import { endingSlip, endingSlipWord } from '../src/lib/answer';
import { endingStart } from '../src/lib/endings';
import { cleanSupport, effectiveSupport, SUPPORT_SWITCHES } from '../src/lib/supportOptions';

describe('endingSlip (Check the endings)', () => {
  it('catches a missing or changed last letter or two', () => {
    expect(endingSlip('habla', 'hablan')).toBe(true);
    expect(endingSlip('comemo', 'comemos')).toBe(true);
    expect(endingSlip('tiene', 'tienen')).toBe(true);
    expect(endingSlip('hablas', 'hablan')).toBe(true);
    expect(endingSlip('perr', 'perro')).toBe(true);
    expect(endingSlip('hablaban', 'hablaba')).toBe(true);
  });
  it('ignores accents and capitals, and looks at one word of a phrase', () => {
    expect(endingSlip('comi', 'comió')).toBe(true);
    expect(endingSlip('Comíamo', 'comíamos')).toBe(true);
    expect(endingSlip('he hablad', 'he hablado')).toBe(true);
    expect(endingSlip('el perr', 'el perro | perro')).toBe(true);
  });
  it('leaves other mistakes to be marked', () => {
    expect(endingSlip('hablo', 'hablamos')).toBe(false); // four letters differ
    expect(endingSlip('vas', 'voy')).toBe(false); // the start differs
    expect(endingSlip('es', 'eres')).toBe(false);
    expect(endingSlip('hablan', 'hablan')).toBe(false); // nothing wrong
    expect(endingSlip('', 'hablan')).toBe(false);
    expect(endingSlip('ha hablad', 'he hablado')).toBe(false); // two words wrong
    expect(endingSlip('hablan', 'ellos hablan')).toBe(false); // a word missing
    expect(endingSlip('com', 'comemos')).toBe(false); // less than half the word
    expect(endingSlip('repete', 'repite')).toBe(false); // a missed stem change, not the ending
  });
});

describe('the endings switch', () => {
  it('is a learning-support switch that is kept when saved and can be turned off by the learner', () => {
    expect(SUPPORT_SWITCHES.some((s) => s.key === 'endings')).toBe(true);
    expect(cleanSupport({ endings: true })).toEqual({ endings: true });
    expect(effectiveSupport({ endings: true }, { endings: false }).endings).toBe(false);
  });
});

describe('endingStart (where the ending of a form begins)', () => {
  const split = (w: string) => { const k = endingStart(w); return k < 0 ? w : `${w.slice(0, k)}|${w.slice(k)}`; };
  it('marks only the ending, also on stem-changing and irregular forms', () => {
    expect(['pierdes', 'hablamos', 'hablaremos', 'comieron', 'dijeron', 'pudo', 'tienen', 'quiero', 'comería', 'hablado', 'diciendo', 'Hablo'].map(split))
      .toEqual(['pierd|es', 'habl|amos', 'hablar|emos', 'com|ieron', 'dij|eron', 'pud|o', 'tien|en', 'quier|o', 'comer|ía', 'habl|ado', 'dic|iendo', 'Habl|o']);
  });
  it('uses the endings of the tense, so the mark never reaches into the stem', () => {
    const t = (w: string, tense: string) => { const k = endingStart(w, tense); return k < 0 ? w : `${w.slice(0, k)}|${w.slice(k)}`; };
    expect([t('queremos', 'present'), t('esperas', 'present'), t('aprendo', 'present'), t('pido', 'present'), t('entiendo', 'present'), t('acaba', 'present'), t('asiste', 'present')])
      .toEqual(['quer|emos', 'esper|as', 'aprend|o', 'pid|o', 'entiend|o', 'acab|a', 'asist|e']);
    expect([t('quería', 'imperfect'), t('hablábamos', 'imperfect'), t('esperé', 'preterite'), t('comieron', 'preterite'), t('hablamos', 'preterite'), t('leyó', 'preterite')])
      .toEqual(['quer|ía', 'habl|ábamos', 'esper|é', 'com|ieron', 'habl|amos', 'le|yó']);
    expect([t('hablaremos', 'future'), t('tendré', 'future'), t('comería', 'conditional'), t('miremos', 'subjunctive'), t('quisiera', 'imperfect-subjunctive')])
      .toEqual(['hablar|emos', 'tendr|é', 'comer|ía', 'mir|emos', 'quis|iera']);
    expect([t('he leído', 'perfect'), t('estoy leyendo', 'progressive'), t('he hecho', 'perfect')]).toEqual(['he le|ído', 'estoy le|yendo', 'he hecho']);
  });
  it('leaves forms with no regular ending plain', () => {
    expect(['soy', 'voy', 'es', 'fui'].map(split)).toEqual(['soy', 'voy', 'es', 'fui']);
  });
});

describe('endingSlipWord', () => {
  it('names the word with the slip, so the cursor can go there', () => {
    expect(endingSlipWord('hemo comido', 'hemos comido')).toBe(0);
    expect(endingSlipWord('esta comiendo', 'estás comiendo')).toBe(0);
    expect(endingSlipWord('he hablad', 'he hablado')).toBe(1);
    expect(endingSlipWord('he hablado', 'he hablado')).toBe(-1);
  });
});
