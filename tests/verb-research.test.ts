import { describe, expect, it } from 'vitest';
import { LEXICON } from '../src/data/lexicon';
import { TENSES, VERBS, VERB_BY_INF, bootRule, conjugate, hasTense, personEnglish, type Tense } from '../src/data/verbs';
import { VERB_USAGE, notSaidRecord, onlyPersonsNote } from '../src/data/verbUsage';
import { buildSession, pronounFor } from '../src/lib/exercises';
import { defaultState } from '../src/lib/state';

// The verb review of December 2026: every form, person and tense of the 376 verbs checked against the RAE's grammar and
// dictionaries, each finding checked again by a second reader. These tests keep what it fixed.

const VARIETIES = ['spain', 'argentina'] as const;
const form = (inf: string, tense: Tense, person: number, variety: (typeof VARIETIES)[number] = 'spain') => conjugate(VERB_BY_INF[inf], tense, person, variety);
const allForms = function* () {
  for (const v of VERBS) for (const t of TENSES) for (const variety of VARIETIES) for (let p = 0; p < 6; p++) {
    const f = conjugate(v, t.id, p, variety);
    if (f) yield { v, t: t.id, p, variety, f };
  }
};

describe('forms the review found wrong', () => {
  it('-guir verbs: the u is silent, so no -y- and no u before a or o', () => {
    for (const [inf, pre] of [['seguir', 'sig'], ['conseguir', 'consig'], ['perseguir', 'persig']] as const) {
      expect(form(inf, 'preterite', 2)).toBe(`${pre}uió`);
      expect(form(inf, 'preterite', 5)).toBe(`${pre}uieron`);
      expect(form(inf, 'subjunctive', 3)).toBe(`${pre}amos`);
      expect(form(inf, 'subjunctive', 4)).toBe(`${pre}áis`);
      expect(form(inf, 'imperative', 3)).toBe(`${pre}amos`);
      expect(form(inf, 'negative-imperative', 4)).toBe(`no ${pre}áis`);
      expect(form(inf, 'imperfect-subjunctive', 3)).toBe(`${pre}uiéramos`);
      expect(form(inf, 'perfect', 0)).toBe(`he ${inf.replace(/ir$/, 'ido')}`);
    }
    expect(form('distinguir', 'preterite', 2)).toBe('distinguió');
    expect(form('distinguir', 'imperfect-subjunctive', 0)).toBe('distinguiera');
    expect(form('distinguir', 'perfect', 2)).toBe('ha distinguido');
  });

  it('-uir participles take no accent (construido), but leído and oído keep theirs', () => {
    for (const inf of ['construir', 'contribuir', 'destruir', 'huir', 'incluir', 'concluir', 'constituir', 'disminuir', 'fluir', 'influir', 'sustituir', 'imbuir', 'obstruir', 'recluir', 'restituir']) {
      expect(VERB_BY_INF[inf].participle, inf).toBe(inf.replace(/ir$/, 'ido'));
    }
    expect(VERB_BY_INF.leer.participle).toBe('leído');
    expect(VERB_BY_INF.oír.participle).toBe('oído');
    expect(VERB_BY_INF.caer.participle).toBe('caído');
  });

  it('-ger and -gir verbs keep the j sound in nosotros and vosotros', () => {
    for (const [inf, stem] of [['elegir', 'elij'], ['corregir', 'corrij'], ['colegir', 'colij'], ['escoger', 'escoj'], ['dirigir', 'dirij']] as const) {
      expect(form(inf, 'subjunctive', 3), inf).toBe(`${stem}amos`);
      expect(form(inf, 'subjunctive', 4), inf).toBe(`${stem}áis`);
    }
  });

  it('enviar, esquiar, confiar and atenuar lose the written accent when the stress moves to the ending', () => {
    for (const [inf, stem] of [['enviar', 'envi'], ['esquiar', 'esqui'], ['confiar', 'confi'], ['atenuar', 'atenu']] as const) {
      expect(form(inf, 'subjunctive', 3)).toBe(`${stem}emos`);
      expect(form(inf, 'subjunctive', 4)).toBe(`${stem}éis`);
      expect(form(inf, 'subjunctive', 0)).toMatch(/[íú]e$/); // envíe, atenúe
    }
  });

  it('one-syllable forms take no accent: da, ve, hui, huis, flui, fluis', () => {
    expect(form('dar', 'imperative', 1, 'argentina')).toBe('da');
    expect(form('ver', 'imperative', 1, 'argentina')).toBe('ve');
    expect(form('huir', 'present', 4)).toBe('huis');
    expect(form('huir', 'preterite', 0)).toBe('hui');
    expect(form('huir', 'present', 1, 'argentina')).toBe('huis');
    expect(form('huir', 'imperative', 1, 'argentina')).toBe('hui');
    expect(form('fluir', 'present', 5)).toBe('fluyen');
    expect(VERB_BY_INF.fluir.present[4]).toBe('fluis');
    // Two syllables keep the accent.
    expect(form('leer', 'preterite', 0)).toBe('leí');
    expect(form('oír', 'present', 4)).toBe('oís');
    expect(form('hablar', 'imperative', 1, 'argentina')).toBe('hablá');
    expect(form('construir', 'preterite', 0)).toBe('construí');
    expect(form('construir', 'present', 4)).toBe('construís');
  });

  it('no form anywhere has the spelling slips the review found', () => {
    for (const { v, t, p, variety, f } of allForms()) {
      const where = `${v.inf} ${t} ${p} ${variety}: ${f}`;
      for (const word of f.split(' ')) expect((word.match(/[áéíóú]/g) ?? []).length, where).toBeLessThan(2); // envíéis
      expect(f, where).not.toMatch(/[gq]uy/); // siguyó
      expect(f, where).not.toMatch(/uído$/); // construído
      if (/guir$/.test(v.inf)) expect(f, where).not.toMatch(/gu[aoáó]/); // siguamos
      if (/(ger|gir)$/.test(v.inf)) expect(f, where).not.toMatch(/g[aoáó]/); // eligamos
    }
  });
});

describe('forms Spanish does not use are not taught', () => {
  it('verbs with no present progressive have none, and no other form is built from their gerund', () => {
    const none = ['estar', 'saber', 'querer', 'preferir', 'poseer', 'poder', 'necesitar', 'deber', 'valer', 'pertenecer', 'carecer', 'soler'];
    const gerunds = new Set(none.map((inf) => VERB_BY_INF[inf].gerund));
    for (const inf of none) expect(hasTense(VERB_BY_INF[inf], 'progressive'), inf).toBe(false);
    for (const { f } of allForms()) expect(gerunds.has(f.split(' ').pop()!), f).toBe(false);
    // Verbs the review kept: the progressive is common with them.
    for (const inf of ['ser', 'tener', 'conocer', 'merecer', 'desear', 'entender', 'creer', 'gustar']) expect(hasTense(VERB_BY_INF[inf], 'progressive'), inf).toBe(true);
  });

  it('soler only names habits: present, imperfect and the two subjunctives', () => {
    const kept = TENSES.filter((t) => hasTense(VERB_BY_INF.soler, t.id)).map((t) => t.id).sort();
    expect(kept).toEqual(['imperfect', 'imperfect-subjunctive', 'present', 'subjunctive']);
    expect(form('soler', 'present', 0)).toBe('suelo');
    expect(form('soler', 'imperfect', 2)).toBe('solía');
  });

  it('verbs nobody can be told to do have no commands', () => {
    for (const inf of ['poder', 'necesitar', 'deber', 'valer', 'pertenecer', 'carecer', 'soler', 'costar', 'ocurrir', 'sobrevenir', 'surgir', 'fluir', 'zozobrar', 'nacer', 'perecer', 'parecer', 'funcionar', 'llover', 'nevar', 'doler']) {
      for (const t of ['imperative', 'negative-imperative'] as const) expect(hasTense(VERB_BY_INF[inf], t), `${inf} ${t}`).toBe(false);
    }
    // Commands the review kept.
    for (const inf of ['faltar', 'pasar', 'quedar', 'querer', 'saber', 'morir', 'crecer']) expect(hasTense(VERB_BY_INF[inf], 'imperative'), inf).toBe(true);
  });

  it('events have only "it" and "they", with no subject pronoun', () => {
    for (const inf of ['ocurrir', 'sobrevenir', 'surgir', 'costar', 'fluir', 'zozobrar']) {
      const v = VERB_BY_INF[inf];
      for (const t of TENSES) for (let p = 0; p < 6; p++) {
        const f = conjugate(v, t.id, p);
        if (p !== 2 && p !== 5) expect(f, `${inf} ${t.id} ${p}`).toBe('');
      }
      expect(form(inf, 'present', 2)).toBe(v.present[2]);
      expect(form(inf, 'present', 5)).toBe(v.present[5]);
      expect(personEnglish(v, 2)).toBe('it');
      expect(personEnglish(v, 5)).toBe('they');
      expect(pronounFor(v, 2)).toBe('');
      expect(v.trick).toContain('Only "it" and "they"');
      expect(v.trick).not.toContain(v.present[0]); // never "ocurro" in the memory trick
      expect(bootRule(v)).not.toContain(v.present[0]);
    }
    expect(form('ocurrir', 'preterite', 5)).toBe('ocurrieron');
    expect(form('costar', 'present', 2)).toBe('cuesta');
    expect(personEnglish(VERB_BY_INF.llover, 2)).toBe('it');
  });

  it('doler is like gustar: me duele, me está doliendo, me dolió', () => {
    const v = VERB_BY_INF.doler;
    expect(v.pronominal).toBe(true);
    expect(v.present).toEqual(['me duele', 'te duele', 'le duele', 'nos duele', 'os duele', 'les duele']);
    expect(form('doler', 'progressive', 0)).toBe('me está doliendo');
    expect(form('doler', 'perfect', 1)).toBe('te ha dolido');
    expect(form('doler', 'preterite', 2)).toBe('le dolió');
    expect(form('doler', 'subjunctive', 3)).toBe('nos duela');
    expect(form('doler', 'imperfect-subjunctive', 5)).toBe('les doliera');
    for (const { v: w, f } of allForms()) if (w.inf === 'doler') expect(f, f).not.toMatch(/^(duelo|dueles|dolemos|doléis|duelen)$|estoy doliendo/);
    expect(bootRule(v)).toContain('Like gustar');
  });

  it('sessions and old progress never bring back a form that is not used', () => {
    const state = defaultState();
    for (const t of TENSES) {
      const s = buildSession({ state, tense: t.id, focus: ['ocurrir', 'soler', 'poder', 'doler', 'costar'] });
      for (const ex of s) {
        if (!('verb' in ex) || !('tense' in ex) || !('person' in ex)) continue;
        const f = conjugate(VERB_BY_INF[ex.verb], ex.tense as Tense, ex.person as number);
        expect(f, `${ex.verb} ${ex.tense} ${ex.person}`).not.toBe('');
      }
    }
    expect(notSaidRecord('verb:ocurrir|present|0')).toBe(true);
    expect(notSaidRecord('verb:ocurrir|present|5')).toBe(false);
    expect(notSaidRecord('verb:soler|future|2')).toBe(true);
    expect(notSaidRecord(undefined, 'estoy pudiendo')).toBe(true);
    expect(notSaidRecord(undefined, 'está lloviendo')).toBe(false);
  });

  it('every rule names a verb in the bank, and the notes never list a form that is not used', () => {
    for (const [inf, u] of Object.entries(VERB_USAGE)) {
      const v = VERB_BY_INF[inf];
      expect(v, inf).toBeTruthy();
      if (u.gerund) expect(u.gerund).toBe(v.gerund);
      if (u.persons) expect(onlyPersonsNote(inf, v.present)).toBeTruthy();
    }
  });
});

describe('glosses and pattern notes', () => {
  it('the wider bank says what the verb on its own means', () => {
    const en = (inf: string) => VERB_BY_INF[inf].en;
    expect(en('preocupar')).toContain('(someone)');
    expect(en('preocupar')).toContain('preocuparse');
    expect(en('faltar')).not.toContain('to lack');
    expect(en('quedar')).toContain('quedarse');
    expect(en('mover')).toContain('moverse');
    expect(en('detener')).toContain('detenerse');
    expect(en('sentir')).toContain('sentirse');
  });

  it('no pattern note claims "the rest is regular" or points at a base verb that is not there', () => {
    for (const l of LEXICON) {
      expect(l.trick, l.inf).not.toContain('The rest is regular');
      expect(l.trick, l.inf).not.toContain('pattern of its base verb');
    }
    expect(VERB_BY_INF.construir.trick).toContain('construyo, construyes, construye, construyen');
    expect(VERB_BY_INF.enviar.trick).toContain('envío');
    expect(VERB_BY_INF.escoger.trick).toContain('g → j');
    expect(VERB_BY_INF.conocer?.trick ?? '').not.toContain('The rest is regular');
    expect(VERB_BY_INF.hacer.note).toContain('In the present, only the yo form');
    expect(VERB_BY_INF.empezar.level).toBe('A1');
  });
});

describe('verb families', () => {
  it('never drill a verb in a person it does not have', async () => {
    const { FAMILIES } = await import('../src/data/families');
    const { formUsed } = await import('../src/data/verbUsage');
    for (const f of FAMILIES) for (const v of f.verbs) for (let p = 0; p < 6; p++) expect(formUsed(v.inf, 'present', p), `${f.id} ${v.inf} ${p}`).toBe(true);
    for (const f of FAMILIES) for (const v of f.verbs) expect(VERB_BY_INF[v.inf]?.pronominal ?? false, v.inf).toBe(false);
  });
});
