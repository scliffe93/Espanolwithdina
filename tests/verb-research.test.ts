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

  it('events have only "it" and "they", asked with a noun for a subject, never a pronoun', () => {
    for (const inf of ['ocurrir', 'sobrevenir', 'surgir', 'fluir', 'zozobrar']) {
      const v = VERB_BY_INF[inf];
      for (const t of TENSES) for (let p = 0; p < 6; p++) {
        const f = conjugate(v, t.id, p);
        if (p !== 2 && p !== 5) expect(f, `${inf} ${t.id} ${p}`).toBe('');
      }
      expect(form(inf, 'present', 2)).toBe(v.present[2]);
      expect(form(inf, 'present', 5)).toBe(v.present[5]);
      expect(personEnglish(v, 2)).toBe('it');
      expect(personEnglish(v, 5)).toBe('they');
      // The subject says which form is wanted (el accidente → ocurrió, los accidentes → ocurrieron), in every drill and game.
      expect(pronounFor(v, 2)).toMatch(/^(el|la) /);
      expect(pronounFor(v, 5)).toMatch(/^(los|las) /);
      expect(v.trick).toContain('Only "it" and "they"');
      expect(v.trick).not.toContain(v.present[0]); // never "ocurro" in the memory trick
      expect(bootRule(v)).not.toContain(v.present[0]);
    }
    expect(form('ocurrir', 'preterite', 5)).toBe('ocurrieron');
    expect(personEnglish(VERB_BY_INF.llover, 2)).toBe('it');
    expect(pronounFor(VERB_BY_INF.llover, 2)).toBe('');
    // costar is said of people too ("me has costado mucho"): every person, but no command.
    expect([0, 1, 2, 3, 4, 5].map((p) => form('costar', 'present', p))).toEqual(['cuesto', 'cuestas', 'cuesta', 'costamos', 'costáis', 'cuestan']);
    expect(hasTense(VERB_BY_INF.costar, 'imperative')).toBe(false);
    expect(VERB_BY_INF.surgir.group).toBe('regular'); // its only irregular form was "surjo", which is not used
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
    // Old command cards from before doler worked like gustar are dropped on load.
    expect(notSaidRecord('verb:doler|imperative|1')).toBe(true);
    expect(notSaidRecord('verb:doler|present|0')).toBe(false);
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

describe('what the second review of the change found', () => {
  it('a verb with only "it" and "they" can be mastered on those two forms', async () => {
    const { verbMastery } = await import('../src/lib/analytics');
    const state = defaultState();
    for (const p of [2, 5]) {
      const key = `verb:ocurrir|present|${p}`;
      state.srs[key] = { key, ease: 2.6, interval: 30, due: Date.now() + 30 * 86_400_000, attempts: 8, correct: 8, lastSeen: Date.now(), reps: 8, intervalDays: 30 } as never;
    }
    const m = verbMastery(state, 'ocurrir', 'present', 'spain');
    expect(m.score).toBeGreaterThan(0.5);
    expect(['familiar', 'mastered']).toContain(m.level);
    expect(verbMastery(state, 'estar', 'progressive', 'spain')).toMatchObject({ level: 'new', score: 0, attempts: 0 });
  });

  it('the lesson draft asks doler like gustar, an event with its noun, and never an old form', async () => {
    const { draftLesson } = await import('../src/lib/platform/lessonDraft');
    const state = defaultState(); const now = Date.now(); const day = new Date(now).toISOString().slice(0, 10);
    const mistake = (key: string, expected: string, at: number) => ({ at, key, expected, given: 'x', category: 'other', context: 'Verb gym' });
    state.days[day] = { ...(state.days[day] ?? {}), date: day, mistakes: [
      mistake('verb:doler|present|0', 'me duele', now - 1000),
      mistake('verb:ocurrir|preterite|5', 'ocurrieron', now - 2000),
      mistake('verb:doler|present|1', 'dueles', now - 3000), // from before doler worked like gustar
    ] } as never;
    // Saved progress is always loaded through migrate, which drops the old "dueles" everywhere, not only from the gaps.
    const { migrate } = await import('../src/lib/state');
    const blocks = draftLesson(migrate(state), 'Sam', now);
    expect(blocks.filter((b) => b.type === 'gap').map((g) => g.body)).toEqual(['a mí ___ la cabeza (doler)', 'los accidentes ___ (ocurrir)']);
    expect(JSON.stringify(blocks)).not.toContain('dueles');
  });

  it('a teacher\'s text still finds doler in "le duelen las rodillas" and "me dolió"', async () => {
    const { formIndex } = await import('../src/lib/material');
    for (const f of ['duelen', 'duele', 'dolió', 'dolía', 'me duele']) expect(formIndex().get(f)?.some((h) => h.inf === 'doler'), f).toBe(true);
    expect(formIndex().get('duelo')?.some((h) => h.inf === 'doler') ?? false).toBe(false);
  });

  it('the weekly plan does not name a verb that has no form in the tense', async () => {
    const { generatePlan } = await import('../src/lib/platform/plan');
    const items = generatePlan({ lessonDate: '2026-12-07', covered: { tenses: ['progressive'], verbs: ['querer', 'poder', 'hablar'], themes: [] }, wentWell: '', toFix: ['person-agreement'], goals: ['x'], minutesPerDay: 15, planWeek: '2026-12-07' } as never, defaultState());
    for (const it of items) {
      expect(it.activity.title, it.activity.title).not.toMatch(/querer|poder/);
      expect((it.activity as { verbs?: string[] }).verbs ?? []).not.toContain('poder');
    }
    expect(items.some((it) => /hablar/.test(it.activity.title))).toBe(true);
  });

  it('the grid and the notes say the right thing for doler and contradecir', async () => {
    const { verbKind } = await import('../src/screens/VerbGrid');
    expect(verbKind(VERB_BY_INF.doler).label).toBe('Like gustar');
    expect(verbKind(VERB_BY_INF.doler).hint).not.toMatch(/nosotros|vosotros/);
    expect(VERB_BY_INF.contradecir.trick).toContain('contradice');
    expect(VERB_BY_INF.surgir.trick).not.toMatch(/surjo|irregular/i);
  });
});

describe('fixes from the third check', () => {
  const sentence = async (text: string) => {
    const { analyseText, buildMaterialItems } = await import('../src/lib/material');
    return buildMaterialItems(analyseText(text), { kinds: ['cloze'], count: 6, rng: () => 0.3 } as never).filter((i) => i.kind === 'cloze') as { answer: string; inf: string; tense: string; options: string[] }[];
  };

  it('a teacher\'s text never makes a gap of a bare gustan or duelen (its person is who likes, which the word does not say)', async () => {
    for (const t of ['Me gustan mucho los perros de mi vecino.', 'Siempre me duelen los pies después de correr.', 'Ayer nos gustaron mucho las películas.', 'A mis abuelos les han gustado mucho las fotos.']) {
      for (const c of await sentence(t)) expect(['gustar', 'doler'], `${t} → ${c.answer}`).not.toContain(c.inf);
    }
    // With its pronoun it is still a gap, three-word forms too, and every option keeps the pronoun.
    for (const [t, answer] of [['A mi hermana le duele mucho la cabeza.', 'le duele'], ['Me ha gustado mucho la película de anoche.', 'Me ha gustado'], ['A mi hermano le ha dolido la espalda toda la semana.', 'le ha dolido']]) {
      const [c] = await sentence(t);
      expect(c, t).toMatchObject({ inf: /gust/.test(answer) ? 'gustar' : 'doler', answer });
      expect(c.options.every((o) => /^(me|te|le|nos|os|les) /i.test(o)), c.options.join(', ')).toBe(true);
    }
  });

  it('the tense buttons for a teacher\'s text count only forms that can be gaps, and say why when none can', async () => {
    const { analyseText, noTenseNote } = await import('../src/lib/material');
    const only = analyseText('A mis hijos les gustan los perros. A mi abuela le duelen las rodillas.');
    expect(only.tenses).toEqual([]);
    expect(only.verbs.map((v) => v.inf).sort()).toEqual(['doler', 'gustar']);
    expect(noTenseNote(only)).toContain('“gustan”');
    const mixed = analyseText('A mis hijos les gustan los perros. Ayer mi hermano encontró un gato en la calle.');
    expect(mixed.tenses.map((t) => t.id)).toEqual(['preterite']);
  });

  it('gustar has no command, so "no guste" is not read as one and no gap has an empty option', async () => {
    const { formIndex } = await import('../src/lib/material');
    expect(formIndex().get('no guste')?.some((h) => h.inf === 'gustar') ?? false).toBe(false);
    for (const t of ['Guste o no guste, mañana vamos todos al médico.', 'No gusten de nada, por favor, que esto es para ustedes.']) {
      for (const c of await sentence(t)) { expect(c.inf).not.toBe('gustar'); expect(c.options).not.toContain(''); }
    }
  });

  it('a gap made from a bare form before this fix goes to no memory card', async () => {
    const { clozeReading } = await import('../src/lib/material');
    expect(clozeReading({ kind: 'cloze', before: 'Me', after: 'mucho los perros.', answer: 'gustan', options: [], inf: 'gustar', tense: 'present', person: 5, en: '' })).toBeNull();
    expect(clozeReading({ kind: 'cloze', before: 'A mi hermana', after: 'la cabeza.', answer: 'le duele', options: [], inf: 'doler', tense: 'present', person: 2, en: '' })).toMatchObject({ inf: 'doler', person: 2 });
  });

  it('the lesson draft keeps mistakes saved with a capital ("¿Tienes…?") and leaves out whole sentences', async () => {
    const { draftLesson } = await import('../src/lib/platform/lessonDraft');
    const state = defaultState(); const now = Date.now(); const day = new Date(now).toISOString().slice(0, 10);
    const mistake = (key: string, expected: string, at: number) => ({ at, key, expected, given: 'x', category: 'other', context: 'Verb gym' });
    state.days[day] = { ...(state.days[day] ?? {}), date: day, mistakes: [
      mistake('verb:tener|present|1', 'Tienes', now - 1000),
      mistake('verb:ser|present|5', 'Son', now - 2000),
      mistake('verb:gustar|present|1', 'Te gusta', now - 3000),
      mistake('verb:hablar|present|0', 'Hablo español en casa.', now - 4000),
    ] } as never;
    const gaps = draftLesson(state, 'Sam', now).filter((b) => b.type === 'gap') as { body: string; answer: string }[];
    expect(gaps.map((g) => g.answer)).toEqual(['tienes', 'son', 'te gusta']);
  });

  it('saved progress drops an answer that is no longer the verb\'s form, and keeps every real one', async () => {
    const { migrate } = await import('../src/lib/state');
    const { staleVerbAnswer } = await import('../src/data/verbs');
    const { SER_ESTAR } = await import('../src/lib/exercises');
    const { parseExample } = await import('../src/data/verbs');
    expect(staleVerbAnswer('verb:doler|present|0', 'duelo')).toBe(true);
    expect(staleVerbAnswer('verb:construir|perfect|0', 'he construído')).toBe(true);
    for (const { v, t, p, f } of allForms()) if (staleVerbAnswer(`verb:${v.inf}|${t}|${p}`, f[0].toUpperCase() + f.slice(1))) throw new Error(`${v.inf} ${t} ${p} ${f}`);
    for (const v of VERBS) for (const ex of v.examples) {
      const pe = parseExample(ex);
      expect(staleVerbAnswer(`verb:${v.inf}|present|${ex.person}`, pe.answer), pe.plain).toBe(false);
      expect(staleVerbAnswer(`verb:${v.inf}|present|${ex.person}`, pe.plain), pe.plain).toBe(false);
    }
    for (const it of SER_ESTAR) expect(staleVerbAnswer(`verb:${it.verb}|present|${it.person}`, it.answer)).toBe(false);
    const day = '2026-12-09';
    const m = (key: string, expected: string) => ({ at: 1, key, expected, given: 'x', category: 'other', context: 'x' });
    const out = migrate({ ...defaultState(), days: { [day]: { date: day, mistakes: [m('verb:doler|present|0', 'duelo'), m('verb:tener|present|0', 'Tengo dos hermanos.'), m('verb:tener|present|1', 'Tienes'), m('verb:gustar|present|5', 'gustan')] } } } as never);
    expect(out.days[day].mistakes.map((x) => x.expected)).toEqual(['Tengo dos hermanos.', 'Tienes']);
  });

  it('the lesson brief on the server leaves out old doler answers too, and agrees with the app on every real form', async () => {
    const { lessonBrief, staleKeyAnswer } = await import('../supabase/functions/_shared/brief');
    const { PRONOMINAL } = await import('../supabase/functions/_shared/adapt');
    expect([...PRONOMINAL].sort()).toEqual(VERBS.filter((v) => v.pronominal).map((v) => v.inf).sort());
    for (const { v, t, p, f } of allForms()) if (v.pronominal) expect(staleKeyAnswer(`verb:${v.inf}|${t}|${p}`, f), f).toBe(false);
    expect(staleKeyAnswer('verb:doler|present|0', 'duelo')).toBe(true);
    expect(staleKeyAnswer('verb:gustar|present|0', 'A mí me gusta el café.')).toBe(false);
    const at = Date.parse('2026-12-05T10:00:00Z');
    const days = (expected: [string, string]) => ({ '2026-12-05': { date: '2026-12-05', exercisesAttempted: 4, exercisesCorrect: 1, mistakes: [
      { at, key: 'verb:doler|present|0', expected: expected[0], category: 'stem-change' }, { at, key: 'verb:doler|present|1', expected: expected[1], category: 'stem-change' },
    ] } });
    const brief = (e: [string, string]) => JSON.stringify(lessonBrief(days(e), [], Date.parse('2026-12-01T10:00:00Z'), Date.parse('2026-12-09T10:00:00Z')));
    expect(brief(['duelo', 'dueles'])).not.toMatch(/duelo|dueles/);
    expect(brief(['me duele', 'te duele'])).toContain('me duele'); // the check is not simply dropping everything
  });

  it('the weekly plan\'s speaking and writing tasks still name every verb from the lesson', async () => {
    const { generatePlan } = await import('../src/lib/platform/plan');
    const items = generatePlan({ lessonDate: '2026-12-07', covered: { tenses: ['progressive'], verbs: ['estar', 'hablar', 'comer'], themes: ['mi fin de semana'] }, wentWell: '', toFix: ['pronunciation', 'spelling'], goals: ['x'], minutesPerDay: 15, planWeek: '2026-12-07' } as never, defaultState());
    const prompt = (kind: string) => (items.find((i) => i.activity.kind === kind)?.activity as { prompt?: string } | undefined)?.prompt ?? '';
    expect(prompt('speaking')).toContain('estar, hablar, comer');
    expect(prompt('written')).toContain('estar, hablar, comer');
    for (const it of items.filter((i) => i.activity.kind === 'verbs')) expect((it.activity as { verbs?: string[] }).verbs ?? []).not.toContain('estar');
  });

  it('a stretch homework\'s title names only the verbs it keeps', async () => {
    const { followUpFor } = await import('../supabase/functions/_shared/adapt');
    const h = { id: 'h1', teacherId: 't', studentId: 's', status: 'done', activity: { kind: 'verbs', title: 'Verb gym: estar, querer, hablar (present)', verbs: ['estar', 'querer', 'hablar'], tense: 'present' }, plan: { week: '2026-12-07', goal: 'x' }, result: { score: 0.95 } };
    const next = followUpFor(h as never, '2026-12-09T10:00:00Z', 'h2');
    expect(next?.activity).toMatchObject({ title: 'Stretch: Verb gym: hablar (progressive)', verbs: ['hablar'], tense: 'progressive' });
  });
});
