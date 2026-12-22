import { describe, expect, it } from 'vitest';
import { MIX_PAIRS, MIX_PAIR_BY_ID, agreeColour, allSentences, mixWords, pickSentences, tilesOf, writingCheck } from '../src/lib/topicMix';
import { PICTURE_TOPIC_BY_ID } from '../src/data/wordBank';
import type { Region } from '../src/types';

const REGIONS: Region[] = ['spain', 'mexico', 'argentina', 'colombia'];
const has = (id: string, es: string) => allSentences(MIX_PAIR_BY_ID[id], 'spain').some((s) => s.es === es);

describe('mixing two picture topics', () => {
  it('makes colours agree with the word', () => {
    expect(agreeColour('rojo', 'f', false)).toBe('roja');
    expect(agreeColour('rojo', 'm', true)).toBe('rojos');
    expect(agreeColour('blanco', 'f', true)).toBe('blancas');
    expect(agreeColour('azul', 'm', true)).toBe('azules');
    expect(agreeColour('gris', 'f', true)).toBe('grises');
    expect(agreeColour('marrón', 'm', true)).toBe('marrones');
    expect(agreeColour('verde', 'f', true)).toBe('verdes');
    expect(agreeColour('naranja', 'm', true)).toBe('naranja');
    expect(agreeColour('rosa', 'm', false)).toBe('rosa');
  });

  it('builds the right sentence for each pair', () => {
    expect(has('colours-clothes', 'Llevo una camiseta roja.')).toBe(true);
    expect(has('colours-clothes', 'Llevo unos pantalones azules.')).toBe(true);
    expect(has('colours-clothes', 'Llevo unas botas negras.')).toBe(true);
    expect(has('colours-clothes', 'Llevo unos zapatos rosa.')).toBe(false); // zapato is singular in the bank
    expect(has('colours-clothes', 'Llevo un zapato rosa.')).toBe(true);
    expect(has('food-home', 'La leche está en la nevera.')).toBe(true);
    expect(has('food-home', 'El pan está en la mesa.')).toBe(true);
    expect(has('food-home', 'El arroz está en la cocina.')).toBe(true);
    // Only where food really is: never on the chair, in the bed or on the sofa.
    expect(has('food-home', 'El café está en la silla.')).toBe(false);
    expect(has('food-home', 'El pan está en la cama.')).toBe(false);
    expect(has('food-home', 'El pollo está en la mesa.')).toBe(false);
    expect(has('weather-clothes', 'Cuando hace frío, me pongo la bufanda.')).toBe(true);
    expect(has('weather-clothes', 'Cuando hace calor, me pongo la bufanda.')).toBe(false); // only what fits the weather
    expect(has('colours-clothes', 'Llevo unos vaqueros dorados.')).toBe(false); // gold and silver for jewellery, shoes and bags
    expect(has('colours-clothes', 'Llevo un collar dorado.')).toBe(true);
    expect(has('family-animals', 'Mi madre tiene una vaca.')).toBe(false);
    expect(has('family-animals', 'Mi abuelo tiene un caballo.')).toBe(true);
    expect(has('town-transport', 'Voy a la panadería en tren.')).toBe(false);
    expect(has('fruit-colours', 'La fresa es roja.')).toBe(true);
    expect(has('fruit-colours', 'El plátano es amarillo.')).toBe(true);
    expect(has('family-animals', 'Mi abuela tiene un gato.')).toBe(true);
    expect(has('town-transport', 'Voy al museo en autobús.')).toBe(true);
    expect(has('town-transport', 'Voy a la farmacia en bicicleta.')).toBe(true);
  });

  it('uses each country’s everyday word', () => {
    const say = (id: string, r: Parameters<typeof allSentences>[1]) => allSentences(MIX_PAIR_BY_ID[id], r).map((x) => x.es);
    expect(say('food-home', 'mexico')).toContain('La leche está en el refri.');
    expect(say('food-home', 'argentina')).toContain('La leche está en la heladera.');
    expect(say('food-home', 'mexico')).toContain('El jugo está en la mesa.');
    expect(say('town-transport', 'argentina')).toContain('Voy al museo en colectivo.');
  });

  it('every pair has plenty of sentences in every region, each with at least two different wrong answers', () => {
    for (const p of MIX_PAIRS) {
      expect(PICTURE_TOPIC_BY_ID[p.a] && PICTURE_TOPIC_BY_ID[p.b], p.id).toBeTruthy();
      expect(mixWords(p, 'a').length, p.id).toBeGreaterThanOrEqual(3);
      expect(mixWords(p, 'b').length, p.id).toBeGreaterThanOrEqual(2);
      for (const r of REGIONS) {
        const all = allSentences(p, r);
        expect(all.length, `${p.id} ${r}`).toBeGreaterThanOrEqual(10);
        for (const s of all) {
          expect(s.wrong.length, s.es).toBeGreaterThanOrEqual(2);
          expect(new Set([s.es, ...s.wrong]).size, s.es).toBe(s.wrong.length + 1);
          expect(s.es, s.es).toMatch(/^[A-ZÁÉÍÓÚÑ¿¡].*\.$/);
          expect(s.es, s.es).not.toMatch(/\s{2}|undefined|null/);
          expect(s.en, s.es).not.toMatch(/\s{2}|undefined|null|\(/);
        }
      }
    }
  });

  it('picks sentences without repeating a word while it can', () => {
    let k = 0; const rand = () => ((k = (k * 9301 + 49297) % 233280) / 233280);
    const six = pickSentences(MIX_PAIR_BY_ID['colours-clothes'], 'spain', 6, rand);
    expect(six).toHaveLength(6);
    expect(new Set(six.map((s) => s.a.id)).size).toBe(6);
    expect(new Set(six.map((s) => s.b.id)).size).toBe(6);
    expect(tilesOf('Llevo una camiseta roja.')).toEqual(['Llevo', 'una', 'camiseta', 'roja.']);
  });

  it('sees which words of each topic a piece of writing uses', () => {
    const c = writingCheck(MIX_PAIR_BY_ID['colours-clothes'], 'spain', 'Hoy llevo una camiseta roja y unos pantalones azules. Mi madre lleva un vestido verde.');
    expect(c.sentences).toBe(2);
    expect(c.fromA.map((v) => v.id)).toEqual(expect.arrayContaining(['camiseta', 'w-pantalones', 'w-vestido']));
    expect(c.fromB.map((v) => v.id)).toEqual(expect.arrayContaining(['w-rojo', 'w-azul', 'w-verde']));
  });
});
