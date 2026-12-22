import type { Cefr } from '../types';
import type { VocabItem } from './vocab';

// ───────────────────────────────────────────────────────────────
// Picture word bank: everyday words grouped by topic, each with a picture (an emoji). For every learner, and
// especially for learners with a strong visual memory who find reading, spelling and holding sounds in mind harder.
//
// - WORD_ITEMS are the new words (ids start "w-"). They join the vocabulary bank in vocab.ts, like the word packs.
// - PICS gives a picture to words the bank already had, so a topic reuses them instead of repeating the word.
// - Nouns carry their article (el / la / los / las). Colours are given in the masculine form without an article.
// - `es` is Spain Spanish; mx / ar / co are set only where the everyday word in Mexico, Argentina or Colombia
//   differs. Where the regional word has a different gender (la banana, la palta, las medias), `gender` is left out:
//   the article of the form shown says the gender.
// - `visual` is an invented memory picture, shown labelled "Picture this (invented)".
//
// Like vocabPacks.ts, this file must not import values from vocab.ts (vocab.ts imports it).
// ───────────────────────────────────────────────────────────────

export interface PictureTopic {
  id: string;
  /** English title. */
  title: string;
  /** Spanish title. */
  es: string;
  pic: string;
  level: Cefr;
  /** VocabItem ids, in teaching order. */
  ids: string[];
  /** Useful phrases shown under the pictures (tap to hear). */
  phrases?: { es: string; en: string }[];
}

export const WORD_ITEMS: VocabItem[] = [
  // Food and drink
  { id: 'w-carne', es: 'la carne', en: 'the meat', theme: 'food', level: 'A1', gender: 'f', pic: '🥩' },
  { id: 'w-cafe', es: 'el café', en: 'the coffee', theme: 'food', level: 'A1', gender: 'm', pic: '☕' },
  { id: 'w-te', es: 'el té', en: 'the tea', theme: 'food', level: 'A1', gender: 'm', pic: '🍵', trick: 'With the accent, té is tea; without it, te means "you" (te quiero).' },
  { id: 'w-helado', es: 'el helado', en: 'the ice cream', theme: 'food', level: 'A1', gender: 'm', pic: '🍦', origin: 'From helar, "to freeze" (Latin gelare) — English "gel", "gelato".' },
  { id: 'w-chocolate', es: 'el chocolate', en: 'the chocolate', theme: 'food', level: 'A1', gender: 'm', pic: '🍫' },

  // Fruit and vegetables
  { id: 'w-platano', es: 'el plátano', ar: 'la banana', co: 'el banano', en: 'the banana', theme: 'food', level: 'A1', pic: '🍌', regionNote: 'Spain and Mexico: plátano. Argentina: banana. Colombia: banano (there, plátano is the cooking plantain).' },
  { id: 'w-naranja', es: 'la naranja', en: 'the orange', theme: 'food', level: 'A1', gender: 'f', pic: '🍊' },
  { id: 'w-fresa', es: 'la fresa', ar: 'la frutilla', en: 'the strawberry', theme: 'food', level: 'A1', gender: 'f', pic: '🍓', regionNote: 'Argentina: frutilla.', visual: 'A FRESH strawberry, still wet with rain: FRESa.' },
  { id: 'w-limon', es: 'el limón', en: 'the lemon', theme: 'food', level: 'A1', gender: 'm', pic: '🍋', regionNote: 'In Mexico, limón usually means the small green lime.' },
  { id: 'w-melocoton', es: 'el melocotón', mx: 'el durazno', ar: 'el durazno', co: 'el durazno', en: 'the peach', theme: 'food', level: 'A2', gender: 'm', pic: '🍑', regionNote: 'Spain: melocotón. Latin America: durazno.' },
  { id: 'w-pera', es: 'la pera', en: 'the pear', theme: 'food', level: 'A1', gender: 'f', pic: '🍐' },
  { id: 'w-cereza', es: 'la cereza', en: 'the cherry', theme: 'food', level: 'A2', gender: 'f', pic: '🍒' },
  { id: 'w-tomate', es: 'el tomate', mx: 'el jitomate', en: 'the tomato', theme: 'food', level: 'A1', gender: 'm', pic: '🍅', regionNote: 'Central Mexico: jitomate for the red tomato; there, tomate often means the green tomatillo.' },
  { id: 'w-zanahoria', es: 'la zanahoria', en: 'the carrot', theme: 'food', level: 'A1', gender: 'f', pic: '🥕' },
  { id: 'w-cebolla', es: 'la cebolla', en: 'the onion', theme: 'food', level: 'A2', gender: 'f', pic: '🧅' },
  { id: 'w-aguacate', es: 'el aguacate', ar: 'la palta', en: 'the avocado', theme: 'food', level: 'A2', pic: '🥑', regionNote: 'Argentina: palta.' },

  // Animals
  { id: 'w-perro', es: 'el perro', en: 'the dog', theme: 'nature', level: 'A1', gender: 'm', pic: '🐕' },
  { id: 'w-gato', es: 'el gato', en: 'the cat', theme: 'nature', level: 'A1', gender: 'm', pic: '🐈', visual: 'A cat sitting on a GATE, guarding it: GATo.' },
  { id: 'w-pajaro', es: 'el pájaro', en: 'the bird', theme: 'nature', level: 'A1', gender: 'm', pic: '🐦', visual: 'A little bird perched on the rim of a JAR: páJARo.' },
  { id: 'w-pez', es: 'el pez', en: 'the fish (alive)', theme: 'nature', level: 'A1', gender: 'm', pic: '🐠', trick: 'Pez swims; pescado is on the plate.' },
  { id: 'w-caballo', es: 'el caballo', en: 'the horse', theme: 'nature', level: 'A1', gender: 'm', pic: '🐎' },
  { id: 'w-vaca', es: 'la vaca', en: 'the cow', theme: 'nature', level: 'A1', gender: 'f', pic: '🐄', visual: 'A cow on VACAtion, lying on a beach towel in sunglasses.' },
  { id: 'w-cerdo', es: 'el cerdo', ar: 'el chancho', en: 'the pig', theme: 'nature', level: 'A2', gender: 'm', pic: '🐖', regionNote: 'Argentina: chancho. Mexico also says puerco.' },
  { id: 'w-oveja', es: 'la oveja', en: 'the sheep', theme: 'nature', level: 'A2', gender: 'f', pic: '🐑' },
  { id: 'w-raton', es: 'el ratón', en: 'the mouse', theme: 'nature', level: 'A2', gender: 'm', pic: '🐁', trick: 'Also the computer mouse.' },
  { id: 'w-conejo', es: 'el conejo', en: 'the rabbit', theme: 'nature', level: 'A2', gender: 'm', pic: '🐇', visual: 'A rabbit licking an ice-cream CONE: CONEjo.' },
  { id: 'w-gallina', es: 'la gallina', en: 'the hen', theme: 'nature', level: 'A2', gender: 'f', pic: '🐔' },
  { id: 'w-mariposa', es: 'la mariposa', en: 'the butterfly', theme: 'nature', level: 'A2', gender: 'f', pic: '🦋' },
  { id: 'w-tortuga', es: 'la tortuga', en: 'the tortoise / turtle', theme: 'nature', level: 'A2', gender: 'f', pic: '🐢' },
  { id: 'w-leon', es: 'el león', en: 'the lion', theme: 'nature', level: 'A1', gender: 'm', pic: '🦁' },

  // Colours, in the masculine form. Those ending in -o change to -a with a feminine noun: un coche rojo, una casa roja.
  { id: 'w-rojo', es: 'rojo', en: 'red', theme: 'everyday', level: 'A1', pic: '🔴' },
  { id: 'w-azul', es: 'azul', en: 'blue', theme: 'everyday', level: 'A1', pic: '🔵' },
  { id: 'w-amarillo', es: 'amarillo', en: 'yellow', theme: 'everyday', level: 'A1', pic: '🟡' },
  { id: 'w-verde', es: 'verde', en: 'green', theme: 'everyday', level: 'A1', pic: '🟢' },
  { id: 'w-color-naranja', es: 'naranja', en: 'orange (colour)', theme: 'everyday', level: 'A1', pic: '🟠', trick: 'The same word as the fruit, la naranja.' },
  { id: 'w-morado', es: 'morado', ar: 'violeta', en: 'purple', theme: 'everyday', level: 'A1', pic: '🟣', regionNote: 'Argentina: violeta is more usual.' },
  { id: 'w-marron', es: 'marrón', mx: 'café', co: 'café', en: 'brown', theme: 'everyday', level: 'A1', pic: '🟤', regionNote: 'Mexico and Colombia: café (like the coffee).' },
  { id: 'w-blanco', es: 'blanco', en: 'white', theme: 'everyday', level: 'A1', pic: '⚪', origin: 'From a Germanic word for "shining" — English "blank" (a white page).' },
  { id: 'w-negro', es: 'negro', en: 'black', theme: 'everyday', level: 'A1', pic: '⚫' },
  { id: 'w-rosa', es: 'rosa', co: 'rosado', en: 'pink', theme: 'everyday', level: 'A1', pic: '🩷', trick: 'Like naranja, it stays the same with any noun: una falda rosa, unos zapatos rosa.', regionNote: 'Colombia: rosado is more usual.' },
  { id: 'w-gris', es: 'gris', en: 'grey', theme: 'everyday', level: 'A1', pic: '🩶', trick: 'The same for both genders: un coche gris, una casa gris. Plural: grises.' },
  { id: 'w-celeste', es: 'celeste', en: 'light blue / sky blue', theme: 'everyday', level: 'A2', pic: '🩵', trick: 'From cielo, the sky. You can also say azul claro.' },
  { id: 'w-dorado', es: 'dorado', en: 'gold (colour)', theme: 'everyday', level: 'A2', pic: '🥇', trick: 'From el oro, gold.' },
  { id: 'w-plateado', es: 'plateado', en: 'silver (colour)', theme: 'everyday', level: 'A2', pic: '🥈', trick: 'From la plata, silver.' },
  { id: 'w-arcoiris', es: 'el arcoíris', en: 'the rainbow', theme: 'everyday', level: 'A2', gender: 'm', pic: '🌈', origin: 'Arco (arch, bow) + iris (Iris, the Greek goddess of the rainbow).' },

  // Clothes
  { id: 'w-camisa', es: 'la camisa', en: 'the shirt', theme: 'everyday', level: 'A1', gender: 'f', pic: '👔' },
  { id: 'w-pantalones', es: 'los pantalones', en: 'the trousers', theme: 'everyday', level: 'A1', gender: 'm', pic: 'art:trousers' },
  { id: 'w-vestido', es: 'el vestido', en: 'the dress', theme: 'everyday', level: 'A1', gender: 'm', pic: '👗' },
  { id: 'w-zapato', es: 'el zapato', en: 'the shoe', theme: 'everyday', level: 'A1', gender: 'm', pic: '👞' },
  { id: 'w-calcetines', es: 'los calcetines', ar: 'las medias', co: 'las medias', en: 'the socks', theme: 'everyday', level: 'A2', pic: '🧦', regionNote: 'Spain and Mexico: calcetines. Argentina and Colombia: medias.' },
  { id: 'w-chaqueta', es: 'la chaqueta', mx: 'la chamarra', ar: 'la campera', en: 'the jacket', theme: 'everyday', level: 'A1', gender: 'f', pic: 'art:jacket', regionNote: 'Spain and Colombia: chaqueta. Mexico: chamarra. Argentina: campera.' },
  { id: 'w-sombrero', es: 'el sombrero', en: 'the hat (with a brim)', theme: 'everyday', level: 'A2', gender: 'm', pic: '👒', origin: 'From sombra, "shade": a hat keeps your face in the shade.' },
  { id: 'w-bufanda', es: 'la bufanda', en: 'the scarf', theme: 'everyday', level: 'A2', gender: 'f', pic: '🧣' },
  { id: 'w-guantes', es: 'los guantes', en: 'the gloves', theme: 'everyday', level: 'A2', gender: 'm', pic: '🧤' },
  { id: 'w-pantalones-cortos', es: 'los pantalones cortos', en: 'the shorts', theme: 'everyday', level: 'A2', gender: 'm', pic: '🩳', regionNote: 'Mexico, Argentina and Colombia: you will also hear los shorts.' },
  { id: 'w-zapatillas', es: 'las zapatillas', mx: 'los tenis', co: 'los tenis', en: 'the trainers', theme: 'everyday', level: 'A1', pic: '👟', regionNote: 'Spain and Argentina: zapatillas. Mexico and Colombia: tenis.' },
  { id: 'w-botas', es: 'las botas', en: 'the boots', theme: 'everyday', level: 'A1', gender: 'f', pic: '🥾' },
  { id: 'w-sandalias', es: 'las sandalias', en: 'the sandals', theme: 'everyday', level: 'A2', gender: 'f', pic: '👡' },
  { id: 'w-banador', es: 'el bañador', mx: 'el traje de baño', ar: 'la malla', co: 'el vestido de baño', en: 'the swimsuit', theme: 'everyday', level: 'A2', pic: '🩱', regionNote: 'Spain: bañador. Mexico: traje de baño. Argentina: malla. Colombia: vestido de baño.' },
  { id: 'w-gorra', es: 'la gorra', en: 'the cap', theme: 'everyday', level: 'A2', gender: 'f', pic: '🧢' },
  { id: 'w-bolso', es: 'el bolso', mx: 'la bolsa', ar: 'la cartera', en: 'the handbag', theme: 'everyday', level: 'A2', pic: '👜', regionNote: 'Spain and Colombia: bolso. Mexico: bolsa. Argentina: cartera.' },
  // Verbs for talking about clothes (Dina's request, 15 Dec 2026).
  { id: 'w-llevar', es: 'llevar', en: 'to wear', theme: 'everyday', level: 'A1', pic: '🧍', trick: 'Hoy llevo una camiseta azul: today I’m wearing a blue T-shirt. It also means to carry.' },
  { id: 'w-ponerse', es: 'ponerse', en: 'to put on (clothes)', theme: 'everyday', level: 'A1', pic: '🪞', trick: 'Me pongo el abrigo: I put my coat on. Yo me pongo, tú te pones.', visual: 'Getting dressed in front of the mirror.' },
  { id: 'w-quitarse', es: 'quitarse', en: 'to take off (clothes)', theme: 'everyday', level: 'A2', pic: '🧺', trick: 'Me quito los zapatos: I take my shoes off.', visual: 'Taking your clothes off and dropping them in the laundry basket.' },
  // Dina's clothes cards ("La ropa", 16 Dec 2026): pictures marked art: are her drawings (data/wordArt.ts).
  { id: 'w-probarse', es: 'probarse', en: 'to try on (clothes)', theme: 'everyday', level: 'A2', pic: '🛍️', trick: 'Me pruebo la camisa: I try the shirt on. ¿Me la puedo probar? Can I try it on?', visual: 'Trying clothes on in the shop before you buy them.' },
  { id: 'w-blusa', es: 'la blusa', en: 'the blouse', theme: 'everyday', level: 'A1', gender: 'f', pic: '👚' },
  { id: 'w-jersey', es: 'el jersey', mx: 'el suéter', ar: 'el pulóver', co: 'el suéter', en: 'the jumper', theme: 'everyday', level: 'A1', gender: 'm', pic: 'art:sweater', regionNote: 'Spain: jersey. Mexico and Colombia: suéter. Argentina: pulóver.' },
  { id: 'w-sudadera', es: 'la sudadera', ar: 'el buzo', en: 'the sweatshirt (hoodie)', theme: 'everyday', level: 'A2', pic: 'art:hoodie', regionNote: 'Argentina: buzo.' },
  { id: 'w-vaqueros', es: 'los vaqueros', mx: 'los jeans', ar: 'los jeans', co: 'los jeans', en: 'the jeans', theme: 'everyday', level: 'A1', gender: 'm', pic: '👖', regionNote: 'Spain: vaqueros (also los tejanos). Latin America: jeans.' },
  { id: 'w-falda', es: 'la falda', ar: 'la pollera', en: 'the skirt', theme: 'everyday', level: 'A1', gender: 'f', pic: 'art:skirt', regionNote: 'Argentina: pollera.' },
  { id: 'w-chaleco', es: 'el chaleco', en: 'the waistcoat (vest)', theme: 'everyday', level: 'A2', gender: 'm', pic: 'art:vest' },
  { id: 'w-abrigo', es: 'el abrigo', en: 'the coat', theme: 'everyday', level: 'A1', gender: 'm', pic: '🧥' },
  { id: 'w-impermeable', es: 'el impermeable', en: 'the raincoat', theme: 'everyday', level: 'A2', gender: 'm', pic: 'art:raincoat' },
  { id: 'w-gorro', es: 'el gorro', en: 'the woolly hat (beanie)', theme: 'everyday', level: 'A2', gender: 'm', pic: 'art:beanie' },
  { id: 'w-paraguas', es: 'el paraguas', en: 'the umbrella', theme: 'everyday', level: 'A1', gender: 'm', pic: '☂️', origin: 'Para + aguas: it stops the water.' },
  { id: 'w-medias', es: 'las medias', ar: 'las medias de nailon', co: 'las pantimedias', en: 'the tights', theme: 'everyday', level: 'A2', gender: 'f', pic: 'art:tights', regionNote: 'In Argentina and Colombia, medias are socks, so tights have another name there.' },
  { id: 'w-calzoncillos', es: 'los calzoncillos', en: 'the underpants (men’s)', theme: 'everyday', level: 'A2', gender: 'm', pic: '🩲' },
  { id: 'w-pijama', es: 'el pijama', mx: 'la pijama', co: 'la piyama', en: 'the pyjamas', theme: 'everyday', level: 'A1', pic: 'art:pyjamas', regionNote: 'Spain and Argentina: el pijama. Mexico: la pijama. Colombia: la piyama.' },
  { id: 'w-bikini', es: 'el bikini', en: 'the bikini', theme: 'everyday', level: 'A1', gender: 'm', pic: '👙' },
  { id: 'w-tacones', es: 'los tacones', en: 'the high heels', theme: 'everyday', level: 'A2', gender: 'm', pic: '👠' },
  { id: 'w-chanclas', es: 'las chanclas', ar: 'las ojotas', en: 'the flip-flops', theme: 'everyday', level: 'A2', gender: 'f', pic: '🩴', regionNote: 'Argentina: ojotas.' },
  { id: 'w-zapatillas-casa', es: 'las zapatillas de casa', mx: 'las pantuflas', ar: 'las pantuflas', co: 'las pantuflas', en: 'the slippers', theme: 'everyday', level: 'A2', gender: 'f', pic: 'art:slippers', regionNote: 'Spain: zapatillas de casa (zapatillas alone are trainers). Latin America: pantuflas.' },
  { id: 'w-mochila', es: 'la mochila', en: 'the backpack', theme: 'everyday', level: 'A1', gender: 'f', pic: '🎒' },
  { id: 'w-monedero', es: 'el monedero', en: 'the purse (for coins)', theme: 'everyday', level: 'A2', gender: 'm', pic: '👛' },
  { id: 'w-cinturon', es: 'el cinturón', en: 'the belt', theme: 'everyday', level: 'A2', gender: 'm', pic: 'art:belt' },
  { id: 'w-corbata', es: 'la corbata', en: 'the tie', theme: 'everyday', level: 'A2', gender: 'f', pic: 'art:tie' },
  { id: 'w-gafas-sol', es: 'las gafas de sol', mx: 'los lentes de sol', ar: 'los anteojos de sol', en: 'the sunglasses', theme: 'everyday', level: 'A1', pic: '🕶️', regionNote: 'Spain and Colombia: gafas de sol. Mexico: lentes de sol. Argentina: anteojos de sol.' },
  { id: 'w-pendientes', es: 'los pendientes', mx: 'los aretes', ar: 'los aros', co: 'los aretes', en: 'the earrings', theme: 'everyday', level: 'A2', gender: 'm', pic: 'art:earrings', regionNote: 'Spain: pendientes. Mexico and Colombia: aretes. Argentina: aros.' },
  { id: 'w-collar', es: 'el collar', en: 'the necklace', theme: 'everyday', level: 'A2', gender: 'm', pic: 'art:necklace' },
  { id: 'w-pulsera', es: 'la pulsera', en: 'the bracelet', theme: 'everyday', level: 'A2', gender: 'f', pic: 'art:bracelet' },
  { id: 'w-reloj', es: 'el reloj', en: 'the watch / clock', theme: 'everyday', level: 'A1', gender: 'm', pic: '⌚', trick: 'The final j is soft and often barely heard.' },
  { id: 'w-anillo', es: 'el anillo', en: 'the ring', theme: 'everyday', level: 'A2', gender: 'm', pic: '💍' },

  // The body
  { id: 'w-cara', es: 'la cara', en: 'the face', theme: 'everyday', level: 'A1', gender: 'f', pic: '🙂' },
  { id: 'w-ojo', es: 'el ojo', en: 'the eye', theme: 'everyday', level: 'A1', gender: 'm', pic: '👁️', visual: 'The word OJO is a face: two round eyes (O, O) either side of a nose (J).' },
  { id: 'w-nariz', es: 'la nariz', en: 'the nose', theme: 'everyday', level: 'A1', gender: 'f', pic: '👃' },
  { id: 'w-boca', es: 'la boca', en: 'the mouth', theme: 'everyday', level: 'A1', gender: 'f', pic: '👄', visual: 'A wide-open mouth taking a big bite of a bocadillo (a sandwich).' },
  { id: 'w-oreja', es: 'la oreja', en: 'the ear', theme: 'everyday', level: 'A2', gender: 'f', pic: '👂', visual: 'A little ORange hanging from your ear like an earring: OREja.' },
  { id: 'w-diente', es: 'el diente', en: 'the tooth', theme: 'everyday', level: 'A2', gender: 'm', pic: '🦷', origin: 'From Latin dens, dentis — English "dentist".' },
  { id: 'w-lengua', es: 'la lengua', en: 'the tongue', theme: 'everyday', level: 'A2', gender: 'f', pic: '👅', trick: 'Also "language": your tongue speaks it.' },
  { id: 'w-mano', es: 'la mano', en: 'the hand', theme: 'everyday', level: 'A1', gender: 'f', pic: '✋', trick: 'Ends in -o but is feminine: la mano.', visual: 'A hand in a red glove waving hello: la mano, a feminine word in disguise.' },
  { id: 'w-brazo', es: 'el brazo', en: 'the arm', theme: 'everyday', level: 'A1', gender: 'm', pic: '💪' },
  { id: 'w-pierna', es: 'la pierna', en: 'the leg', theme: 'everyday', level: 'A1', gender: 'f', pic: '🦵' },
  { id: 'w-pie', es: 'el pie', en: 'the foot', theme: 'everyday', level: 'A1', gender: 'm', pic: '🦶', visual: 'A bare foot stepping right into a PIE.' },
  { id: 'w-corazon', es: 'el corazón', en: 'the heart', theme: 'everyday', level: 'A2', gender: 'm', pic: '❤️', origin: 'From Latin cor, "heart" — English "cordial" and "courage".' },

  // At home
  { id: 'w-casa', es: 'la casa', en: 'the house / home', theme: 'home', level: 'A1', gender: 'f', pic: '🏠' },
  { id: 'w-puerta', es: 'la puerta', en: 'the door', theme: 'home', level: 'A1', gender: 'f', pic: '🚪', origin: 'From Latin porta — English "portal", "porch".' },
  { id: 'w-cama', es: 'la cama', en: 'the bed', theme: 'home', level: 'A1', gender: 'f', pic: '🛏️', visual: 'A CAMel fast asleep in your bed: CAMa.' },
  { id: 'w-silla', es: 'la silla', en: 'the chair', theme: 'home', level: 'A1', gender: 'f', pic: '🪑' },
  { id: 'w-mesa', es: 'la mesa', en: 'the table', theme: 'home', level: 'A1', gender: 'f', pic: '🍽️', trick: 'Poner la mesa: to lay the table.' },
  { id: 'w-espejo', es: 'el espejo', en: 'the mirror', theme: 'home', level: 'A2', gender: 'm', pic: '🪞' },
  { id: 'w-television', es: 'la televisión', en: 'the television', theme: 'home', level: 'A1', gender: 'f', pic: '📺', trick: 'Usually just la tele.' },
  { id: 'w-bano', es: 'el baño', en: 'the bathroom / the toilet', theme: 'home', level: 'A1', gender: 'm', pic: '🚽' },
  { id: 'w-jabon', es: 'el jabón', en: 'the soap', theme: 'home', level: 'A2', gender: 'm', pic: '🧼' },

  // In town
  { id: 'w-hospital', es: 'el hospital', en: 'the hospital', theme: 'everyday', level: 'A1', gender: 'm', pic: '🏥', trick: 'The h is silent: "ospital".' },
  { id: 'w-banco', es: 'el banco', en: 'the bank', theme: 'everyday', level: 'A1', gender: 'm', pic: '🏦', trick: 'Also a bench in the park.' },
  { id: 'w-escuela', es: 'la escuela', en: 'the school', theme: 'everyday', level: 'A1', gender: 'f', pic: '🏫' },
  { id: 'w-iglesia', es: 'la iglesia', en: 'the church', theme: 'everyday', level: 'A1', gender: 'f', pic: '⛪' },
  { id: 'w-tienda', es: 'la tienda', en: 'the shop', theme: 'everyday', level: 'A1', gender: 'f', pic: '🏪' },
  { id: 'w-supermercado', es: 'el supermercado', en: 'the supermarket', theme: 'everyday', level: 'A1', gender: 'm', pic: '🛒' },
  { id: 'w-hotel', es: 'el hotel', en: 'the hotel', theme: 'everyday', level: 'A1', gender: 'm', pic: '🏨', trick: 'The h is silent: "otel".' },
  { id: 'w-restaurante', es: 'el restaurante', en: 'the restaurant', theme: 'everyday', level: 'A1', gender: 'm', pic: '🍽️' },
  { id: 'w-cine', es: 'el cine', en: 'the cinema', theme: 'everyday', level: 'A1', gender: 'm', pic: '🎬' },
  { id: 'w-biblioteca', es: 'la biblioteca', en: 'the library', theme: 'everyday', level: 'A2', gender: 'f', pic: '📚', trick: 'Watch out: librería is a bookshop; biblioteca is the library.' },
  { id: 'w-panaderia', es: 'la panadería', en: 'the bakery', theme: 'everyday', level: 'A2', gender: 'f', pic: '🥖', trick: 'Pan (bread) + -ería (the shop that sells it).' },

  // Getting around
  { id: 'w-tren', es: 'el tren', en: 'the train', theme: 'travel', level: 'A1', gender: 'm', pic: '🚆' },
  { id: 'w-metro', es: 'el metro', ar: 'el subte', en: 'the underground / metro', theme: 'travel', level: 'A1', gender: 'm', pic: '🚇', regionNote: 'Buenos Aires: el subte.' },
  { id: 'w-avion', es: 'el avión', en: 'the plane', theme: 'travel', level: 'A1', gender: 'm', pic: '✈️' },
  { id: 'w-bicicleta', es: 'la bicicleta', en: 'the bicycle', theme: 'travel', level: 'A1', gender: 'f', pic: '🚲', trick: 'Usually just la bici.' },
  { id: 'w-moto', es: 'la moto', en: 'the motorbike', theme: 'travel', level: 'A1', gender: 'f', pic: '🏍️', trick: 'Ends in -o but is feminine: short for la motocicleta.' },
  { id: 'w-estacion', es: 'la estación', en: 'the station', theme: 'travel', level: 'A1', gender: 'f', pic: '🚉', trick: 'Also "season": las cuatro estaciones.' },
  { id: 'w-semaforo', es: 'el semáforo', en: 'the traffic lights', theme: 'travel', level: 'A2', gender: 'm', pic: '🚦' },

  // Weather and seasons
  { id: 'w-sol', es: 'el sol', en: 'the sun', theme: 'nature', level: 'A1', gender: 'm', pic: '☀️', origin: 'From Latin sol — English "solar".' },
  { id: 'w-lluvia', es: 'la lluvia', en: 'the rain', theme: 'nature', level: 'A1', gender: 'f', pic: '🌧️' },
  { id: 'w-nieve', es: 'la nieve', en: 'the snow', theme: 'nature', level: 'A1', gender: 'f', pic: '❄️' },
  { id: 'w-nube', es: 'la nube', en: 'the cloud', theme: 'nature', level: 'A1', gender: 'f', pic: '☁️' },
  { id: 'w-tormenta', es: 'la tormenta', en: 'the storm', theme: 'nature', level: 'A2', gender: 'f', pic: '🌩️', trick: 'A storm TORMENTs the town.' },
  { id: 'w-niebla', es: 'la niebla', en: 'the fog', theme: 'nature', level: 'A2', gender: 'f', pic: '🌫️' },
  { id: 'w-calor', es: 'el calor', en: 'the heat', theme: 'nature', level: 'A1', gender: 'm', pic: '🥵', trick: 'Hace calor = it is hot.', origin: 'From Latin calor — English "calorie".' },
  { id: 'w-frio', es: 'el frío', en: 'the cold', theme: 'nature', level: 'A1', gender: 'm', pic: '🥶', trick: 'Hace frío = it is cold.', visual: 'Your head stuck inside the FRIdge: FRÍo.' },
  { id: 'w-primavera', es: 'la primavera', en: 'spring', theme: 'nature', level: 'A1', gender: 'f', pic: '🌸', origin: 'From Latin primo vere, "at the start of spring" (ver = spring).' },
  { id: 'w-verano', es: 'el verano', en: 'summer', theme: 'nature', level: 'A1', gender: 'm', pic: '🏖️' },
  { id: 'w-otono', es: 'el otoño', en: 'autumn', theme: 'nature', level: 'A1', gender: 'm', pic: '🍂', origin: 'From Latin autumnus — English "autumn".' },
  { id: 'w-invierno', es: 'el invierno', en: 'winter', theme: 'nature', level: 'A1', gender: 'm', pic: '⛄', origin: 'From Latin hibernum — English "hibernate".' },

  // Family and people
  { id: 'w-familia', es: 'la familia', en: 'the family', theme: 'social', level: 'A1', gender: 'f', pic: '👪' },
  { id: 'w-padre', es: 'el padre', mx: 'el papá', ar: 'el papá', co: 'el papá', en: 'the father / dad', theme: 'social', level: 'A1', gender: 'm', pic: '👨‍🍼', regionNote: 'Latin America: papá and mamá are the everyday words.' },
  { id: 'w-madre', es: 'la madre', mx: 'la mamá', ar: 'la mamá', co: 'la mamá', en: 'the mother / mum', theme: 'social', level: 'A1', gender: 'f', pic: '👩‍🍼', regionNote: 'Latin America: mamá and papá are the everyday words (in Mexico, madre also turns up in many rude expressions).' },
  { id: 'w-abuelo', es: 'el abuelo', en: 'the grandfather', theme: 'social', level: 'A1', gender: 'm', pic: '👴' },
  { id: 'w-abuela', es: 'la abuela', en: 'the grandmother', theme: 'social', level: 'A1', gender: 'f', pic: '👵' },
  { id: 'w-bebe', es: 'el bebé', en: 'the baby', theme: 'social', level: 'A1', gender: 'm', pic: '👶' },
  { id: 'w-nino', es: 'el niño', en: 'the boy (child)', theme: 'social', level: 'A1', gender: 'm', pic: '👦' },
  { id: 'w-nina', es: 'la niña', en: 'the girl (child)', theme: 'social', level: 'A1', gender: 'f', pic: '👧' },
  { id: 'w-hombre', es: 'el hombre', en: 'the man', theme: 'social', level: 'A1', gender: 'm', pic: '👨', trick: 'The h is silent: "ombre".' },
  { id: 'w-mujer', es: 'la mujer', en: 'the woman', theme: 'social', level: 'A1', gender: 'f', pic: '👩', trick: 'Also "wife": mi mujer.' },

  // Sport
  { id: 'w-futbol', es: 'el fútbol', mx: 'el futbol', en: 'football (soccer)', theme: 'fitness', level: 'A1', gender: 'm', pic: '⚽', regionNote: 'Mexico writes and says futbol, with the stress at the end.' },
  { id: 'w-tenis', es: 'el tenis', en: 'tennis', theme: 'fitness', level: 'A1', gender: 'm', pic: '🎾' },
  { id: 'w-natacion', es: 'la natación', en: 'swimming', theme: 'fitness', level: 'A1', gender: 'f', pic: '🏊', origin: 'From Latin natatio, from natare, "to swim" (which also gave nadar) — English "natatorium".' },
  { id: 'w-ciclismo', es: 'el ciclismo', en: 'cycling', theme: 'fitness', level: 'A2', gender: 'm', pic: '🚴' },
  { id: 'w-esqui', es: 'el esquí', en: 'skiing', theme: 'fitness', level: 'A2', gender: 'm', pic: '⛷️' },
  { id: 'w-boxeo', es: 'el boxeo', en: 'boxing', theme: 'fitness', level: 'A2', gender: 'm', pic: '🥊', regionNote: 'Mexico: also el box.' },
  { id: 'w-surf', es: 'el surf', en: 'surfing', theme: 'fitness', level: 'A2', gender: 'm', pic: '🏄' },
  { id: 'w-yoga', es: 'el yoga', en: 'yoga', theme: 'fitness', level: 'A1', gender: 'm', pic: '🧘' },
  { id: 'w-medalla', es: 'la medalla', en: 'the medal', theme: 'fitness', level: 'A2', gender: 'f', pic: '🏅' },
  { id: 'w-trofeo', es: 'el trofeo', en: 'the trophy', theme: 'fitness', level: 'A2', gender: 'm', pic: '🏆' },
];

/** The everyday word in each country for words the bank already had (from the word packs, which have only Spain's).
 *  A word whose countries disagree on el / la loses its single gender. */
export const REGIONAL: Record<string, Pick<VocabItem, 'mx' | 'ar' | 'co' | 'regionNote'>> = {
  'p-nevera': { mx: 'el refri', ar: 'la heladera', co: 'la nevera', regionNote: 'Spain and Colombia: la nevera (in Spain also el frigorífico). Mexico: el refri, short for el refrigerador. Argentina: la heladera.' },
};

/** Pictures for words the bank already had (vocab.ts and the word packs), reused in the topics below. */
export const PICS: Record<string, string> = {
  // Food and drink
  'p-pan': '🍞',
  'p-leche': '🥛',
  'p-huevo': '🥚',
  'p-queso': '🧀',
  'p-pollo': '🍗',
  'p-pescado': '🐟',
  'p-arroz': '🍚',
  'p-sal': '🧂',
  zumo: '🧃',
  // Fruit and vegetables
  'p-manzana': '🍎',
  patata: '🥔',
  // Clothes
  camiseta: '👕',
  gafas: '👓',
  // At home
  cocina: '🍳',
  'p-nevera': 'art:fridge',
  llave: '🔑',
  ventana: '🪟',
  'p-sofa': '🛋️',
  cuadro: '🖼️',
  // In town
  museo: '🏛️',
  farmacia: '💊',
  parque: '🏞️',
  // Getting around
  coche: '🚗',
  autobus: '🚌',
  taxi: '🚕',
  aeropuerto: '🛫',
  billete: '🎫',
  izquierda: '⬅️',
  derecha: '➡️',
  // Sport
  gol: '🥅',
  estadio: '🏟️',
  gimnasio: '🏋️',
};

export const PICTURE_TOPICS: PictureTopic[] = [
  {
    id: 'food', title: 'Food and drink', es: 'Comida y bebida', pic: '🍲', level: 'A1',
    ids: ['p-pan', 'p-leche', 'p-huevo', 'p-queso', 'p-pollo', 'p-pescado', 'p-arroz', 'p-sal', 'w-carne', 'w-cafe', 'w-te', 'zumo', 'w-helado', 'w-chocolate'],
  },
  {
    id: 'fruit-veg', title: 'Fruit and vegetables', es: 'Frutas y verduras', pic: '🍉', level: 'A1',
    ids: ['p-manzana', 'w-platano', 'w-naranja', 'w-fresa', 'w-limon', 'w-pera', 'w-cereza', 'w-melocoton', 'w-tomate', 'w-zanahoria', 'patata', 'w-cebolla', 'w-aguacate'],
  },
  {
    id: 'animals', title: 'Animals', es: 'Los animales', pic: '🐾', level: 'A1',
    ids: ['w-perro', 'w-gato', 'w-pajaro', 'w-pez', 'w-caballo', 'w-vaca', 'w-cerdo', 'w-oveja', 'w-raton', 'w-conejo', 'w-gallina', 'w-mariposa', 'w-tortuga', 'w-leon'],
  },
  {
    id: 'colours', title: 'Colours', es: 'Los colores', pic: '🎨', level: 'A1',
    ids: ['w-rojo', 'w-azul', 'w-amarillo', 'w-verde', 'w-color-naranja', 'w-morado', 'w-rosa', 'w-marron', 'w-gris', 'w-blanco', 'w-negro', 'w-celeste', 'w-dorado', 'w-plateado', 'w-arcoiris'],
  },
  {
    id: 'clothes', title: 'Everyday clothes', es: 'La ropa de diario', pic: '👚', level: 'A1',
    ids: ['w-camisa', 'camiseta', 'w-blusa', 'w-jersey', 'w-sudadera', 'w-pantalones', 'w-vaqueros', 'w-pantalones-cortos', 'w-falda', 'w-vestido', 'w-chaleco', 'w-llevar', 'w-ponerse', 'w-quitarse', 'w-probarse'],
    // Dina's "Frases útiles" from her clothes cards.
    phrases: [
      { es: '¿Qué talla usas?', en: 'What size do you wear?' },
      { es: 'Me queda bien.', en: 'It fits me well.' },
      { es: 'Me queda grande. / Me queda pequeño.', en: 'It’s too big for me. / It’s too small for me.' },
      { es: 'Hoy llevo una camiseta azul.', en: 'Today I’m wearing a blue T-shirt.' },
    ],
  },
  {
    id: 'outerwear', title: 'Coats, nightwear and swimwear', es: 'Abrigo, pijama y baño', pic: '🧥', level: 'A1',
    ids: ['w-abrigo', 'w-chaqueta', 'w-impermeable', 'w-bufanda', 'w-guantes', 'w-gorro', 'w-paraguas', 'w-calcetines', 'w-medias', 'w-calzoncillos', 'w-pijama', 'w-banador', 'w-bikini'],
  },
  {
    id: 'footwear', title: 'Shoes and bags', es: 'Zapatos y bolsos', pic: '👟', level: 'A1',
    ids: ['w-zapato', 'w-zapatillas', 'w-botas', 'w-tacones', 'w-sandalias', 'w-chanclas', 'w-zapatillas-casa', 'w-bolso', 'w-mochila', 'w-monedero'],
  },
  {
    id: 'accessories', title: 'Accessories and jewellery', es: 'Complementos y joyas', pic: '💍', level: 'A1',
    ids: ['w-sombrero', 'w-gorra', 'w-cinturon', 'w-corbata', 'gafas', 'w-gafas-sol', 'w-reloj', 'w-pendientes', 'w-collar', 'w-pulsera', 'w-anillo'],
  },
  {
    id: 'body', title: 'The body', es: 'El cuerpo', pic: '🧍', level: 'A1',
    ids: ['w-cara', 'w-ojo', 'w-nariz', 'w-boca', 'w-oreja', 'w-diente', 'w-lengua', 'w-mano', 'w-brazo', 'w-pierna', 'w-pie', 'w-corazon'],
  },
  {
    id: 'home', title: 'At home', es: 'En casa', pic: '🏡', level: 'A1',
    ids: ['w-casa', 'cocina', 'p-nevera', 'w-mesa', 'w-puerta', 'ventana', 'llave', 'w-cama', 'p-sofa', 'w-silla', 'w-espejo', 'w-television', 'cuadro', 'w-bano', 'w-jabon'],
  },
  {
    id: 'town', title: 'In town', es: 'En la ciudad', pic: '🏙️', level: 'A1',
    ids: ['w-tienda', 'w-supermercado', 'w-banco', 'farmacia', 'w-hospital', 'w-escuela', 'w-iglesia', 'museo', 'w-hotel', 'w-restaurante', 'w-cine', 'parque', 'w-biblioteca', 'w-panaderia'],
  },
  {
    id: 'transport', title: 'Getting around', es: 'El transporte', pic: '🗺️', level: 'A1',
    ids: ['coche', 'autobus', 'taxi', 'w-tren', 'w-metro', 'w-avion', 'w-bicicleta', 'w-moto', 'aeropuerto', 'w-estacion', 'billete', 'w-semaforo', 'izquierda', 'derecha'],
  },
  {
    id: 'weather', title: 'Weather and seasons', es: 'El tiempo y las estaciones', pic: '🌤️', level: 'A1',
    ids: ['w-sol', 'w-lluvia', 'w-nieve', 'w-nube', 'w-tormenta', 'w-niebla', 'w-calor', 'w-frio', 'w-primavera', 'w-verano', 'w-otono', 'w-invierno'],
  },
  {
    id: 'family', title: 'Family and people', es: 'La familia y la gente', pic: '👨‍👩‍👧', level: 'A1',
    ids: ['w-familia', 'w-padre', 'w-madre', 'w-abuelo', 'w-abuela', 'w-bebe', 'w-nino', 'w-nina', 'w-hombre', 'w-mujer'],
  },
  {
    id: 'sport', title: 'Sport', es: 'El deporte', pic: '🤸', level: 'A1',
    ids: ['w-futbol', 'w-tenis', 'w-natacion', 'w-ciclismo', 'w-esqui', 'w-boxeo', 'w-surf', 'w-yoga', 'gol', 'estadio', 'gimnasio', 'w-medalla', 'w-trofeo'],
  },
];

/** No prototype, so a link such as #/words/constructor finds no topic instead of an Object method. */
export const PICTURE_TOPIC_BY_ID: Record<string, PictureTopic> = Object.assign(Object.create(null), Object.fromEntries(PICTURE_TOPICS.map((t) => [t.id, t])));
