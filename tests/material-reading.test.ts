import { describe, expect, it } from 'vitest';
import { analyseSentence, analyseText, buildMaterialItems, clozeReading, noTenseNote, presentOrPreterite, readingsIn, type MaterialItem } from '../src/lib/material';
import { verbKey, type Tense } from '../src/data/verbs';
import { toItem } from '../src/screens/Review';

// Reported 19 Nov: a past tener exercise for él / ella was labelled present. Forms that are two things at once are now
// read from their sentence: hablamos (present or preterite), viste (ver or vestir), tenía (yo or él / ella), tenga
// (subjunctive or usted command).

const find = (sentence: string, form: string) => {
  const s = analyseSentence(sentence);
  const h = s.hits.findIndex((x) => x.form === form);
  if (h < 0) throw new Error(`"${form}" is not a hit in "${sentence}"`);
  return { s, h };
};
const when = (sentence: string, form: string) => { const { s, h } = find(sentence, form); return presentOrPreterite(s, h); };
const reading = (sentence: string, form: string) => { const { s, h } = find(sentence, form); return readingsIn(s, h).map((x) => `${x.inf} ${x.tense} ${x.person}`); };
type Cloze = Extract<MaterialItem, { kind: 'cloze' }>;
const clozes = (text: string, tenses: Tense[] = []) =>
  buildMaterialItems(analyseText(text), { count: 12, kinds: ['cloze'], tenses, rng: () => 0.42 }).filter((i): i is Cloze => i.kind === 'cloze');

describe('present or preterite, from the sentence (hablamos, cenamos, vivimos)', () => {
  it.each([
    ['Cada día hablamos español en casa.', 'hablamos'],
    ['Los domingos cenamos con mis padres.', 'cenamos'],
    ['Todos los años viajamos a la playa en agosto.', 'viajamos'],
    ['Todas las mañanas desayunamos juntos en la cocina.', 'desayunamos'],
    ['Los fines de semana salimos con unos amigos.', 'salimos'],
    ['Normalmente cenamos a las nueve de la noche.', 'cenamos'],
    ['A menudo compramos el pan en esa panadería.', 'compramos'],
    ['Nunca cenamos tarde entre semana.', 'cenamos'],
    ['Hoy en día compramos casi todo por internet.', 'compramos'],
    ['Ahora vivimos en un piso cerca del centro.', 'vivimos'],
    ['Vivimos aquí desde hace dos años.', 'vivimos'],
    ['Mi familia y yo vivimos en Sevilla desde 2015.', 'vivimos'],
    ['Una vez al mes cenamos en un restaurante.', 'cenamos'],
    ['Mañana cenamos con mis padres en su casa.', 'cenamos'],
    ['Hace mucho calor y hablamos poco.', 'hablamos'], // the weather "hace", not "hace dos años"
  ])('present: %s', (sentence, form) => expect(when(sentence, form)).toBe('present'));

  it.each([
    ['Anoche cenamos en un restaurante.', 'cenamos'],
    ['El verano pasado viajamos a Perú.', 'viajamos'],
    ['La semana pasada trabajamos mucho en la oficina.', 'trabajamos'],
    ['El fin de semana pasado salimos con unos amigos.', 'salimos'],
    ['El lunes pasado compramos un coche nuevo.', 'compramos'],
    ['Hace dos años vivimos en Lima.', 'vivimos'],
    ['Hace poco viajamos a Perú con unos amigos.', 'viajamos'],
    ['En 2019 viajamos a México con mis primos.', 'viajamos'],
    ['Una vez encontramos un perro en la calle.', 'encontramos'],
    ['De repente escuchamos un ruido muy fuerte.', 'escuchamos'],
    ['Ayer por la mañana compramos pan en la panadería.', 'compramos'],
    ['Ayer, cuando llegamos a casa, cenamos pronto.', 'cenamos'],
    ['Ayer, cuando llegamos a casa, cenamos pronto.', 'llegamos'],
    ['Llegamos a Madrid y fuimos directamente al hotel.', 'llegamos'], // fuimos: a clear preterite
    ['Cuando éramos pequeños, vivimos un año en Lima.', 'vivimos'],
    ['Hablamos de lo que pasó ayer.', 'hablamos'],
  ])('preterite: %s', (sentence, form) => expect(when(sentence, form)).toBe('preterite'));

  it.each([
    ['Compramos fruta, pan y un poco de queso.', 'compramos'], // nothing says when
    ['El lunes compramos fruta en el mercado.', 'compramos'], // last Monday or next Monday
    ['Hace dos años que vivimos aquí.', 'vivimos'], // "hace … que" can go with either
    ['El año pasado cada día hablamos con él.', 'hablamos'], // the time words disagree
    ['Desde 2015 hasta 2018 vivimos en Sevilla.', 'vivimos'], // a stretch that may be over
    ['Mi madre dice que hablamos demasiado.', 'hablamos'], // after "que" the tense can differ ("dice que hablamos ayer")
    ['Creo que ganamos el partido por dos goles.', 'ganamos'], // "creo" says nothing about "ganamos"
    ['No recuerdo dónde dejamos las llaves del coche.', 'dejamos'],
    ['Hoy trabajamos en casa, pero ayer trabajamos en la oficina.', 'trabajamos'], // its own clause has "hoy"
    ['Este año vivimos en Madrid, pero el año pasado vivimos en Lima.', 'vivimos'], // "este año": either
    ['Esta noche cenamos en casa porque anoche cenamos fuera.', 'cenamos'],
    ['En 2099 viajamos a Japón con toda la familia.', 'viajamos'], // a year still to come
  ])('cannot say: %s', (sentence, form) => expect(when(sentence, form)).toBeNull());

  it('reads the form’s own clause first: "Siempre hablamos de lo que pasó ayer" is present', () => {
    // "siempre" goes with hablamos; "ayer" and "pasó" belong to "lo que pasó ayer".
    expect(when('Siempre hablamos de lo que pasó ayer.', 'hablamos')).toBe('present');
    expect(when('Ahora vivimos en Madrid, pero el año pasado vivimos en Lima.', 'vivimos')).toBe('present');
    const s = analyseSentence('Ahora vivimos en Madrid, pero el año pasado vivimos en Lima.');
    expect(s.hits.filter((x) => x.form === 'vivimos').map((x) => presentOrPreterite(s, s.hits.indexOf(x)))).toEqual(['present', 'preterite']);
  });
});

describe('the reading drives the gap, the tense counts and the ticked tenses', () => {
  it('makes gaps from present and past texts, labelled by the sentence', () => {
    const present = 'Cada día hablamos español en casa con los niños. Los domingos cenamos con mis padres en su piso.';
    expect(analyseText(present).tenses).toEqual([{ id: 'present', label: 'Present', count: 2 }]);
    expect(clozes(present, ['present']).map((c) => [c.answer, c.tense])).toEqual(expect.arrayContaining([['hablamos', 'present'], ['cenamos', 'present']]));
    expect(clozes(present, ['preterite'])).toEqual([]);
    const past = 'El verano pasado viajamos a Perú con mis primos. Anoche cenamos en un restaurante del barrio.';
    expect(analyseText(past).tenses).toEqual([{ id: 'preterite', label: 'Preterite', count: 2 }]);
    expect(clozes(past, ['present'])).toEqual([]);
    for (const c of clozes(past)) expect(c, c.answer).toMatchObject({ tense: 'preterite', person: 3 });
    expect(clozes(past).find((c) => c.answer === 'cenamos')).toMatchObject({ before: 'Anoche', inf: 'cenar', tense: 'preterite' });
  });
  it('leaves out, and counts for no tense, a form whose sentence cannot say', () => {
    const a = analyseText('Compramos fruta, pan y un poco de queso. Cenamos en un restaurante del barrio. Hablamos con el camarero un buen rato.');
    expect(a.tenses).toEqual([]);
    expect(a.verbs.map((v) => v.inf)).toEqual(['comprar', 'cenar', 'hablar']);
    expect(a.untimed).toEqual(['compramos', 'cenamos', 'hablamos']);
    expect(clozes('Compramos fruta, pan y un poco de queso. Cenamos en un restaurante del barrio.')).toEqual([]);
  });
});

describe('what the builder says when no tense was found', () => {
  it('says that the verbs found can be present or past, not that there are none', () => {
    const a = analyseText('Compramos fruta, pan y un poco de queso. Cenamos en un restaurante del barrio. Hablamos con el camarero un buen rato.');
    expect(a.verbs.length).toBe(3);
    const note = noTenseNote(a);
    expect(note).not.toMatch(/No verb forms/);
    expect(note).toMatch(/“compramos” and “cenamos” can be present or past/);
    expect(note).toMatch(/won’t make gaps from them/);
    expect(noTenseNote(analyseText('Una casa grande, un perro negro y una mesa nueva.'))).toBe('No verb forms the app knows were found.');
  });
});

describe('viste: ver in the past or vestir in the present', () => {
  it('reads the sentence, and "se" before it points to vestir', () => {
    expect(reading('¿Viste la película ayer?', 'viste')).toEqual(['ver preterite 1']);
    expect(reading('Mi hija se viste sola todas las mañanas.', 'viste')).toEqual(['vestir present 2']);
    expect(reading('Mi hija se viste sola.', 'viste')).toEqual(['vestir present 2']); // "se" alone settles it
    expect(reading('¿Te viste en el espejo?', 'viste')).toEqual([]); // "you saw yourself" or "she dresses you": nothing says
    expect(reading('Tu madre te viste cada mañana antes del colegio.', 'viste')).toEqual(['vestir present 2']); // "cada mañana" settles it
    expect(reading('Viste a tu hermano en la fiesta.', 'viste')).toEqual([]); // nothing says which
  });
  it('is never a vestir gap with Present ticked in a past question, nor counted as ver in a present one', () => {
    expect(clozes('¿Viste la película ayer con tus amigos?', ['present'])).toEqual([]);
    expect(clozes('¿Viste la película ayer con tus amigos?', ['preterite'])[0]).toMatchObject({ answer: 'Viste', inf: 'ver', tense: 'preterite', person: 1 });
    const a = analyseText('Mi hija se viste sola todas las mañanas.');
    expect(a.tenses.map((t) => t.id)).toEqual(['present']);
    expect(a.verbs.map((v) => v.inf)).toEqual(['vestir']);
  });
});

describe('tenía, tendría, tenga: yo or él / ella', () => {
  it.each([
    ['Mi abuela tenía una casa muy grande.', 'tenía', 2],
    ['Carmen tenía una casa muy grande.', 'tenía', 2],
    ['Ayer mi hermano tenía fiebre.', 'tenía', 2],
    ['La casa tenía tres habitaciones y un jardín.', 'tenía', 2],
    ['Mi abuela vivía en el pueblo y tenía una casa.', 'tenía', 2], // the sentence has a noun subject
    ['Ella tendría más tiempo en verano.', 'tendría', 2],
    ['Yo tenía una casa muy grande.', 'tenía', 0],
    ['Cuando tenía diez años, vivía en Lima.', 'tenía', 0],
    ['En mi casa tenía un perro muy pequeño.', 'tenía', 0], // "mi casa" follows "en": not a subject
    ['Ayer tenía mucho trabajo en la oficina.', 'tenía', 0],
    ['Llame a su madre para que no se preocupe.', 'preocupe', 2], // se is never yo
  ])('%s → person %i', (sentence, form, person) => {
    const r = reading(sentence, form);
    expect(r).toHaveLength(1);
    expect(r[0].endsWith(` ${person}`), r[0]).toBe(true);
  });
  it('records "Mi abuela tenía" for memory review as él / ella', () => {
    const c = clozes('Mi abuela tenía una casa muy grande en el pueblo.')[0];
    expect(c).toMatchObject({ answer: 'tenía', inf: 'tener', tense: 'imperfect', person: 2 });
    const card = toItem({ key: verbKey(c.inf, c.tense, c.person), ease: 2.5, intervalDays: 1, due: 0, reps: 1, lapses: 0, attempts: 1, correct: 1, lastSeen: 0, introducedAt: 0 }, 'spain');
    expect(card).toMatchObject({ prompt: 'él / ella · tener', sub: 'to have — imperfect' });
  });
});

describe('tenga, venga, pueda: the subjunctive or an usted command', () => {
  it.each([
    ['Espero que mi hermana tenga mucha suerte.', 'tenga', 'tener subjunctive'],
    ['Ojalá mi hermano venga pronto.', 'venga', 'venir subjunctive'],
    ['¡Ojalá venga pronto tu hermano!', 'venga', 'venir subjunctive'],
    ['Quizás pueda ayudarte mañana.', 'pueda', 'poder subjunctive'],
    ['Te llamo para que vengas y mi madre haga la cena.', 'haga', 'hacer subjunctive'],
    ['Cuando llegue, llame a su madre.', 'llegue', 'llegar subjunctive'],
    ['Aunque tenga poco dinero, viaja mucho.', 'tenga', 'tener subjunctive'],
    ['Tenga cuidado con el perro, por favor.', 'tenga', 'tener imperative'],
    ['Por favor, venga a mi oficina mañana.', 'venga', 'venir imperative'],
    ['Cuando llegue, llame a su madre.', 'llame', 'llamar imperative'],
    ['Señora, ¡vaya con cuidado!', 'vaya', 'ir imperative'],
  ])('%s (%s)', (sentence, form, want) => expect([...new Set(reading(sentence, form).map((r) => r.replace(/ \d$/, '')))]).toEqual([want]));
  it('takes the person from the subject: "mi hermana tenga" is él / ella', () => {
    expect(reading('Espero que mi hermana tenga mucha suerte.', 'tenga')).toEqual(['tener subjunctive 2']);
    expect(reading('Ojalá mi hermano venga pronto.', 'venga')).toEqual(['venir subjunctive 2']);
    expect(reading('Tenga cuidado con el perro, por favor.', 'tenga')).toEqual(['tener imperative 2']);
  });
  it('is the subjunctive after "que no", not a negative command', () => {
    expect(reading('Espero que no tenga problemas con el coche.', 'tenga')).toEqual(['tener subjunctive 0']);
    expect(reading('No tenga miedo del perro, es muy bueno.', 'no tenga')).toEqual(['tener negative-imperative 2']);
  });
  it('labels "Espero que mi hermana tenga mucha suerte" as the subjunctive, never commands', () => {
    const a = analyseText('Espero que mi hermana tenga mucha suerte en el examen.');
    expect(a.tenses.map((t) => t.id).sort()).toEqual(['present', 'subjunctive']); // espero, tenga
    expect(clozes('Espero que mi hermana tenga mucha suerte en el examen.', ['subjunctive'])[0]).toMatchObject({ answer: 'tenga', tense: 'subjunctive', person: 2, en: 'to have' });
    expect(clozes('Espero que mi hermana tenga mucha suerte en el examen.', ['imperative'])).toEqual([]);
  });
});

describe('a set saved before: the runner reads each gap again', () => {
  const saved = (o: Partial<Cloze>): Cloze => ({ kind: 'cloze', before: '', after: '', answer: '', options: [], inf: '', tense: 'present', person: 0, en: '', ...o });
  it('corrects "Anoche ___ en un restaurante" (cenamos) saved as present, so memory review gets the preterite', () => {
    const r = clozeReading(saved({ before: 'Anoche', answer: 'cenamos', after: 'en un restaurante.', inf: 'cenar', tense: 'present', person: 3 }));
    expect(r).toEqual({ inf: 'cenar', tense: 'preterite', person: 3 });
    expect(verbKey(r!.inf, r!.tense, r!.person)).toBe('verb:cenar|preterite|3');
  });
  it('corrects the person, the reading and the verb', () => {
    expect(clozeReading(saved({ before: 'Mi abuela', answer: 'tenía', after: 'una casa muy grande.', inf: 'tener', tense: 'imperfect', person: 0 }))).toEqual({ inf: 'tener', tense: 'imperfect', person: 2 });
    expect(clozeReading(saved({ before: 'Espero que mi hermana', answer: 'tenga', after: 'mucha suerte.', inf: 'tener', tense: 'imperative', person: 2 }))).toEqual({ inf: 'tener', tense: 'subjunctive', person: 2 });
    expect(clozeReading(saved({ before: '¿', answer: 'Viste', after: 'la película ayer?', inf: 'vestir', tense: 'present', person: 2 }))).toEqual({ inf: 'ver', tense: 'preterite', person: 1 });
  });
  it('keeps a reading the sentence agrees with, and gives none when the sentence cannot say', () => {
    const ok = saved({ before: 'Ayer mi madre', answer: 'habló', after: 'mucho por teléfono.', inf: 'hablar', tense: 'preterite', person: 2 });
    expect(clozeReading(ok)).toEqual({ inf: 'hablar', tense: 'preterite', person: 2 });
    expect(clozeReading(saved({ answer: 'Compramos', after: 'fruta , pan y un poco de queso.', inf: 'comprar', tense: 'present', person: 3 }))).toBeNull();
    expect(clozeReading(saved({ before: 'Mañana', answer: 'cenamos', after: ', y luego vamos al cine.', inf: 'cenar', tense: 'present', person: 3 }))).toEqual({ inf: 'cenar', tense: 'present', person: 3 });
  });
  it('reads every gap the builder makes as the builder did', () => {
    const text = 'Anoche cenamos en un restaurante italiano del barrio. Mi abuela tenía una casa muy grande en el pueblo. ¿Viste la película ayer con tus amigos? Espero que mi hermana tenga mucha suerte en el examen. Los domingos cenamos con mis padres en su piso.';
    const built = clozes(text);
    expect(built.length).toBeGreaterThanOrEqual(5);
    for (const c of built) expect(clozeReading(c), c.answer).toEqual({ inf: c.inf, tense: c.tense, person: c.person });
  });
});

describe('cautious readings (review of the first version)', () => {
  it('reads the second clause on its own when the first has a time of its own', () => {
    const s = analyseSentence('Este año vivimos en Madrid, pero el año pasado vivimos en Lima.');
    const hs = s.hits.map((x, j) => [x.form, j] as const).filter(([f]) => f === 'vivimos').map(([, j]) => j);
    expect(hs.map((j) => presentOrPreterite(s, j))).toEqual([null, 'preterite']);
  });
  it('still uses the other verbs when nothing between them can change the tense', () => {
    expect(when('Llegamos a Madrid y fuimos directamente al hotel.', 'llegamos')).toBe('preterite');
    expect(when('Mi padre hace mucho trabajo en casa y cenamos tarde.', 'cenamos')).toBe('present'); // not "hace mucho" = ago
  });
  it('keeps usted commands joined by "y", or after a comma, as commands', () => {
    expect(reading('Abra el libro y lea el texto en voz alta.', 'lea')[0]).toBe('leer imperative 2');
    expect(reading('Hable con su jefe y pida un día libre.', 'pida')[0]).toBe('pedir imperative 2');
    expect(reading('Si ve algo que le parece raro, llame a la policía.', 'llame')[0]).toBe('llamar imperative 2');
    expect(reading('Por favor venga a mi oficina.', 'venga')[0]).toBe('venir imperative 2');
    expect(reading('¡Que tenga un buen día!', 'tenga')).toEqual(['tener subjunctive 2']); // a wish for usted
    expect(reading('Espero que mi hermana tenga mucha suerte.', 'tenga')).toEqual(['tener subjunctive 2']);
  });
  it('does not take an object pronoun, or a later subject, for the subject of tenía', () => {
    for (const t of ['Te llamé porque tenía una pregunta para ti.', 'Lo hice ayer porque tenía tiempo libre.', 'Le escribí una carta porque tenía muchas ganas de verla.', 'Cuando tenía diez años, mi familia vivía en Lima.'])
      expect(reading(t, 'tenía'), t).toEqual(['tener imperfect 0']);
  });
});
