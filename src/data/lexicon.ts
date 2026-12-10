// ───────────────────────────────────────────────────────────────
// The wider verb bank, A1 to C2, generated from the conjugation rules.
// Each entry gives the infinitive, a short English meaning, the CEFR
// level and only what the rules cannot know: a stem group, an irregular
// yo form, an explicit present, gerund or participle. The 41 hand-written
// verbs in verbs.ts (with examples, origins and memory tricks) come first;
// these follow them in frequency order and have no example sentences, so
// the verb gym uses them in the conjugation, choice, listen and match
// exercises and the document builder recognises their forms.
// ───────────────────────────────────────────────────────────────

import { patternYo, presentSubjunctive, regularGerund, regularParticiple, regularPresentForms, type StemGroup } from './conjugation';
import { formUsed, onlyPersonsNote } from './verbUsage';

export type VerbLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
interface Opts { group?: StemGroup; yo?: string; present?: string[]; gerund?: string; participle?: string; /** gustar-type: me duele, te duele… */ pronominal?: boolean; trick?: string }
type Entry = [inf: string, en: string, level: VerbLevel, opts?: Opts];

const tener = (prefix: string): Opts => ({ group: 'irregular', present: [`${prefix}tengo`, `${prefix}tienes`, `${prefix}tiene`, `${prefix}tenemos`, `${prefix}tenéis`, `${prefix}tienen`] });
const poner = (prefix: string): Opts => ({ group: 'irregular-yo', present: [`${prefix}pongo`, `${prefix}pones`, `${prefix}pone`, `${prefix}ponemos`, `${prefix}ponéis`, `${prefix}ponen`], participle: `${prefix}puesto` });
const venir = (prefix: string): Opts => ({ group: 'irregular', present: [`${prefix}vengo`, `${prefix}vienes`, `${prefix}viene`, `${prefix}venimos`, `${prefix}venís`, `${prefix}vienen`], gerund: `${prefix}viniendo` });

export const ENTRIES: Entry[] = [
  // ── A1 ──
  ['abrir', 'to open', 'A1', { participle: 'abierto' }],
  ['acabar', 'to finish', 'A1'],
  ['aprender', 'to learn', 'A1'],
  ['ayudar', 'to help', 'A1'],
  ['bailar', 'to dance', 'A1'],
  ['bajar', 'to go down / to download', 'A1'],
  ['cambiar', 'to change', 'A1'],
  ['caminar', 'to walk', 'A1'],
  ['cantar', 'to sing', 'A1'],
  ['cenar', 'to have dinner', 'A1'],
  ['cerrar', 'to close', 'A1', { group: 'stem-e-ie' }],
  ['cocinar', 'to cook', 'A1'],
  ['contestar', 'to answer', 'A1'],
  ['correr', 'to run', 'A1'],
  ['deber', 'to have to / to owe', 'A1'],
  ['dejar', 'to leave / to let', 'A1'],
  ['desayunar', 'to have breakfast', 'A1'],
  ['descansar', 'to rest', 'A1'],
  ['desear', 'to wish', 'A1'],
  ['enseñar', 'to teach / to show', 'A1'],
  ['entrar', 'to go in', 'A1'],
  ['escuchar', 'to listen', 'A1'],
  ['esperar', 'to wait / to hope', 'A1'],
  ['explicar', 'to explain', 'A1'],
  ['ganar', 'to win / to earn', 'A1'],
  ['gastar', 'to spend (money)', 'A1'],
  ['lavar', 'to wash', 'A1'],
  ['limpiar', 'to clean', 'A1'],
  ['llamar', 'to call', 'A1'],
  ['llorar', 'to cry', 'A1'],
  ['mandar', 'to send / to order', 'A1'],
  ['mirar', 'to look at', 'A1'],
  ['nadar', 'to swim', 'A1'],
  ['olvidar', 'to forget', 'A1'],
  ['pasar', 'to spend (time) / to happen', 'A1'],
  ['preguntar', 'to ask', 'A1'],
  ['preparar', 'to prepare', 'A1'],
  ['quedar', 'to arrange to meet / to be left / to suit; to stay = quedarse', 'A1'],
  ['recibir', 'to receive', 'A1'],
  ['regresar', 'to return', 'A1'],
  ['responder', 'to reply', 'A1'],
  ['subir', 'to go up / to upload', 'A1'],
  ['terminar', 'to finish', 'A1'],
  ['tocar', 'to touch / to play (an instrument)', 'A1'],
  ['usar', 'to use', 'A1'],
  ['viajar', 'to travel', 'A1'],
  ['visitar', 'to visit', 'A1'],
  ['vender', 'to sell', 'A1'],
  ['preferir', 'to prefer', 'A1', { group: 'stem-e-ie' }],
  ['recordar', 'to remember', 'A1', { group: 'stem-o-ue' }],
  ['contar', 'to count / to tell', 'A1', { group: 'stem-o-ue' }],
  ['costar', 'to cost', 'A1', { group: 'stem-o-ue' }],
  ['perder', 'to lose', 'A1', { group: 'stem-e-ie' }],
  ['servir', 'to serve', 'A1', { group: 'stem-e-i' }],
  ['repetir', 'to repeat', 'A1', { group: 'stem-e-i' }],
  ['seguir', 'to follow / to continue', 'A1', { group: 'stem-e-i' }],
  ['mover', 'to move (something); to move yourself = moverse', 'A1', { group: 'stem-o-ue' }],
  ['almorzar', 'to have lunch', 'A1', { group: 'stem-o-ue' }],
  ['probar', 'to try / to taste', 'A1', { group: 'stem-o-ue' }],
  ['mostrar', 'to show', 'A1', { group: 'stem-o-ue' }],
  ['comenzar', 'to begin', 'A1', { group: 'stem-e-ie' }],
  ['despertar', 'to wake (someone) up', 'A1', { group: 'stem-e-ie' }],
  ['llover', 'to rain', 'A1', { group: 'stem-o-ue' }],
  ['nevar', 'to snow', 'A1', { group: 'stem-e-ie' }],
  ['sentir', 'to feel (something) / to be sorry; to feel well = sentirse bien', 'A1', { group: 'stem-e-ie' }],
  ['morir', 'to die', 'A1', { group: 'stem-o-ue', participle: 'muerto' }],
  // ── A2 ──
  ['aceptar', 'to accept', 'A2'],
  ['acompañar', 'to accompany', 'A2'],
  ['aconsejar', 'to advise', 'A2'],
  ['aparcar', 'to park', 'A2'],
  ['apagar', 'to switch off', 'A2'],
  ['aprobar', 'to pass (an exam) / to approve', 'A2', { group: 'stem-o-ue' }],
  ['arreglar', 'to fix / to tidy', 'A2'],
  ['asistir', 'to attend', 'A2'],
  ['bañar', 'to bathe (someone); to have a bath = bañarse', 'A2'],
  ['besar', 'to kiss', 'A2'],
  ['caer', 'to fall', 'A2', { yo: 'caigo' }],
  ['celebrar', 'to celebrate', 'A2'],
  ['cobrar', 'to charge / to get paid', 'A2'],
  ['colgar', 'to hang (up)', 'A2', { group: 'stem-o-ue' }],
  ['comunicar', 'to communicate', 'A2'],
  ['conducir', 'to drive', 'A2'],
  ['conseguir', 'to get / to achieve', 'A2', { group: 'stem-e-i' }],
  ['construir', 'to build', 'A2'],
  ['creer', 'to believe', 'A2'],
  ['cruzar', 'to cross', 'A2'],
  ['cuidar', 'to look after', 'A2'],
  ['cumplir', 'to fulfil / to turn (an age)', 'A2'],
  ['decidir', 'to decide', 'A2'],
  ['describir', 'to describe', 'A2', { participle: 'descrito' }],
  ['descubrir', 'to discover', 'A2', { participle: 'descubierto' }],
  ['devolver', 'to give back', 'A2', { group: 'stem-o-ue', participle: 'devuelto' }],
  ['dibujar', 'to draw', 'A2'],
  ['discutir', 'to argue / to discuss', 'A2'],
  ['disfrutar', 'to enjoy', 'A2'],
  ['divertir', 'to amuse', 'A2', { group: 'stem-e-ie' }],
  ['doler', 'to hurt (me duele la cabeza = my head hurts)', 'A2', { group: 'stem-o-ue', pronominal: true, trick: 'Like gustar: me duele, te duele, le duele… What hurts is the subject: me duele la cabeza, me duelen los pies.' }],
  ['echar', 'to throw / to pour', 'A2'],
  ['elegir', 'to choose', 'A2', { group: 'stem-e-i' }],
  ['encender', 'to switch on / to light', 'A2', { group: 'stem-e-ie' }],
  ['enviar', 'to send', 'A2', { present: ['envío', 'envías', 'envía', 'enviamos', 'enviáis', 'envían'] }],
  ['escoger', 'to choose', 'A2'],
  ['esquiar', 'to ski', 'A2', { present: ['esquío', 'esquías', 'esquía', 'esquiamos', 'esquiáis', 'esquían'] }],
  ['faltar', 'to be missing / to be absent; to miss (class, work)', 'A2'],
  ['firmar', 'to sign', 'A2'],
  ['fumar', 'to smoke', 'A2'],
  ['funcionar', 'to work (function)', 'A2'],
  ['girar', 'to turn', 'A2'],
  ['gritar', 'to shout', 'A2'],
  ['guardar', 'to keep / to save', 'A2'],
  ['intentar', 'to try', 'A2'],
  ['invitar', 'to invite', 'A2'],
  ['llenar', 'to fill', 'A2'],
  ['lograr', 'to manage to / to achieve', 'A2'],
  ['mejorar', 'to improve', 'A2'],
  ['mentir', 'to lie', 'A2', { group: 'stem-e-ie' }],
  ['meter', 'to put (in)', 'A2'],
  ['molestar', 'to bother', 'A2'],
  ['nacer', 'to be born', 'A2'],
  ['ocurrir', 'to happen', 'A2'],
  ['ofrecer', 'to offer', 'A2'],
  ['ordenar', 'to tidy / to order', 'A2'],
  ['organizar', 'to organise', 'A2'],
  ['parar', 'to stop', 'A2'],
  ['parecer', 'to seem', 'A2'],
  ['participar', 'to take part', 'A2'],
  ['permitir', 'to allow', 'A2'],
  ['pintar', 'to paint', 'A2'],
  ['planear', 'to plan', 'A2'],
  ['practicar', 'to practise', 'A2'],
  ['preocupar', 'to worry (someone); to worry = preocuparse', 'A2'],
  ['prestar', 'to lend', 'A2'],
  ['prometer', 'to promise', 'A2'],
  ['quitar', 'to take away / to remove', 'A2'],
  ['recoger', 'to pick up / to collect', 'A2'],
  ['recomendar', 'to recommend', 'A2', { group: 'stem-e-ie' }],
  ['reservar', 'to book', 'A2'],
  ['romper', 'to break', 'A2', { participle: 'roto' }],
  ['sacar', 'to take out / to get (a ticket)', 'A2'],
  ['saludar', 'to greet', 'A2'],
  ['secar', 'to dry', 'A2'],
  ['soler', 'to usually (do)', 'A2', { group: 'stem-o-ue' }],
  ['sorprender', 'to surprise', 'A2'],
  ['sugerir', 'to suggest', 'A2', { group: 'stem-e-ie' }],
  ['temer', 'to fear', 'A2'],
  ['tirar', 'to throw (away) / to pull', 'A2'],
  ['traducir', 'to translate', 'A2'],
  ['utilizar', 'to use', 'A2'],
  ['vestir', 'to dress', 'A2', { group: 'stem-e-i' }],
  ['volar', 'to fly', 'A2', { group: 'stem-o-ue' }],
  // ── B1 ──
  ['advertir', 'to warn', 'B1', { group: 'stem-e-ie' }],
  ['agradecer', 'to thank', 'B1'],
  ['alcanzar', 'to reach', 'B1'],
  ['alquilar', 'to rent', 'B1'],
  ['añadir', 'to add', 'B1'],
  ['apoyar', 'to support', 'B1'],
  ['aprovechar', 'to make the most of', 'B1'],
  ['atender', 'to attend to / to serve', 'B1', { group: 'stem-e-ie' }],
  ['atravesar', 'to cross / to go through', 'B1', { group: 'stem-e-ie' }],
  ['aumentar', 'to increase', 'B1'],
  ['avisar', 'to let (someone) know', 'B1'],
  ['calentar', 'to heat', 'B1', { group: 'stem-e-ie' }],
  ['cargar', 'to load / to charge (a battery)', 'B1'],
  ['comprobar', 'to check', 'B1', { group: 'stem-o-ue' }],
  ['confiar', 'to trust', 'B1', { present: ['confío', 'confías', 'confía', 'confiamos', 'confiáis', 'confían'] }],
  ['contribuir', 'to contribute', 'B1'],
  ['convencer', 'to convince', 'B1'],
  ['convertir', 'to convert / to turn (something) into; to become = convertirse en', 'B1', { group: 'stem-e-ie' }],
  ['corregir', 'to correct', 'B1', { group: 'stem-e-i' }],
  ['crecer', 'to grow', 'B1'],
  ['dedicar', 'to dedicate', 'B1'],
  ['defender', 'to defend', 'B1', { group: 'stem-e-ie' }],
  ['demostrar', 'to prove / to demonstrate', 'B1', { group: 'stem-o-ue' }],
  ['desaparecer', 'to disappear', 'B1'],
  ['desarrollar', 'to develop', 'B1'],
  ['despedir', 'to dismiss / to see (someone) off; to say goodbye = despedirse', 'B1', { group: 'stem-e-i' }],
  ['destruir', 'to destroy', 'B1'],
  ['dirigir', 'to direct / to run (a business)', 'B1'],
  ['distinguir', 'to distinguish', 'B1'],
  ['dudar', 'to doubt', 'B1'],
  ['ejercer', 'to practise (a profession) / to exert', 'B1'],
  ['emplear', 'to employ / to use', 'B1'],
  ['enfrentar', 'to face', 'B1'],
  ['establecer', 'to establish', 'B1'],
  ['evitar', 'to avoid', 'B1'],
  ['exigir', 'to demand', 'B1'],
  ['fijar', 'to fix / to set', 'B1'],
  ['formar', 'to form', 'B1'],
  ['garantizar', 'to guarantee', 'B1'],
  ['huir', 'to flee', 'B1'],
  ['incluir', 'to include', 'B1'],
  ['insistir', 'to insist', 'B1'],
  ['investigar', 'to investigate / to research', 'B1'],
  ['juzgar', 'to judge', 'B1'],
  ['lanzar', 'to launch / to throw', 'B1'],
  ['luchar', 'to fight', 'B1'],
  ['mantener', 'to maintain / to keep', 'B1', tener('man')],
  ['medir', 'to measure', 'B1', { group: 'stem-e-i' }],
  ['merecer', 'to deserve', 'B1'],
  ['negar', 'to deny', 'B1', { group: 'stem-e-ie' }],
  ['obtener', 'to obtain', 'B1', tener('ob')],
  ['opinar', 'to think (have an opinion)', 'B1'],
  ['pertenecer', 'to belong', 'B1'],
  ['plantear', 'to raise (an issue) / to pose', 'B1'],
  ['producir', 'to produce', 'B1'],
  ['proponer', 'to propose', 'B1', poner('pro')],
  ['proteger', 'to protect', 'B1'],
  ['realizar', 'to carry out', 'B1'],
  ['reconocer', 'to recognise', 'B1'],
  ['reducir', 'to reduce', 'B1'],
  ['renunciar', 'to give up / to resign', 'B1'],
  ['resolver', 'to solve', 'B1', { group: 'stem-o-ue', participle: 'resuelto' }],
  ['respetar', 'to respect', 'B1'],
  ['rogar', 'to beg', 'B1', { group: 'stem-o-ue' }],
  ['soportar', 'to put up with', 'B1'],
  ['suponer', 'to suppose', 'B1', poner('su')],
  ['surgir', 'to arise', 'B1'],
  ['tratar', 'to treat / to deal with', 'B1'],
  ['valer', 'to be worth', 'B1', { yo: 'valgo' }],
  ['vencer', 'to beat / to overcome', 'B1'],
  // ── B2 ──
  ['amenazar', 'to threaten', 'B2'],
  ['anular', 'to cancel / to annul', 'B2'],
  ['apostar', 'to bet', 'B2', { group: 'stem-o-ue' }],
  ['atraer', 'to attract', 'B2', { yo: 'atraigo' }],
  ['carecer', 'to lack', 'B2'],
  ['ceder', 'to give way / to yield', 'B2'],
  ['colaborar', 'to collaborate', 'B2'],
  ['competir', 'to compete', 'B2', { group: 'stem-e-i' }],
  ['concluir', 'to conclude', 'B2'],
  ['consolar', 'to console', 'B2', { group: 'stem-o-ue' }],
  ['constituir', 'to constitute', 'B2'],
  ['contradecir', 'to contradict', 'B2', { group: 'irregular', present: ['contradigo', 'contradices', 'contradice', 'contradecimos', 'contradecís', 'contradicen'], participle: 'contradicho' }],
  ['deducir', 'to deduce', 'B2'],
  ['derretir', 'to melt', 'B2', { group: 'stem-e-i' }],
  ['detener', 'to stop (something, someone) / to arrest; to stop = detenerse', 'B2', tener('de')],
  ['disminuir', 'to decrease', 'B2'],
  ['disponer', 'to have available / to arrange', 'B2', poner('dis')],
  ['encerrar', 'to shut in', 'B2', { group: 'stem-e-ie' }],
  ['entretener', 'to entertain', 'B2', tener('entre')],
  ['fingir', 'to pretend', 'B2'],
  ['fluir', 'to flow', 'B2'],
  ['impedir', 'to prevent', 'B2', { group: 'stem-e-i' }],
  ['imponer', 'to impose', 'B2', poner('im')],
  ['influir', 'to influence', 'B2'],
  ['intervenir', 'to intervene', 'B2', venir('inter')],
  ['invertir', 'to invest / to invert', 'B2', { group: 'stem-e-ie' }],
  ['oponer', 'to set against / to put up (resistance); to oppose = oponerse a', 'B2', poner('o')],
  ['perseguir', 'to chase / to pursue', 'B2', { group: 'stem-e-i' }],
  ['poseer', 'to possess', 'B2'],
  ['presumir', 'to boast / to presume', 'B2'],
  ['prevenir', 'to prevent / to warn', 'B2', venir('pre')],
  ['promover', 'to promote', 'B2', { group: 'stem-o-ue' }],
  ['referir', 'to recount / to refer (someone to); to refer to = referirse a', 'B2', { group: 'stem-e-ie' }],
  ['reponer', 'to replace / to restock; to recover = reponerse', 'B2', poner('re')],
  ['retener', 'to retain', 'B2', tener('re')],
  ['sobresalir', 'to stand out', 'B2', { yo: 'sobresalgo' }],
  ['sostener', 'to hold / to maintain', 'B2', tener('sos')],
  ['sustituir', 'to replace / to substitute', 'B2'],
  ['transferir', 'to transfer', 'B2', { group: 'stem-e-ie' }],
  ['tropezar', 'to trip', 'B2', { group: 'stem-e-ie' }],
  // ── C1 ──
  ['abastecer', 'to supply', 'C1'],
  ['acceder', 'to access / to agree to', 'C1'],
  ['aludir', 'to allude', 'C1'],
  ['amparar', 'to protect / to shelter', 'C1'],
  ['apaciguar', 'to appease', 'C1'],
  ['arraigar', 'to take root', 'C1'],
  ['atenuar', 'to lessen', 'C1', { present: ['atenúo', 'atenúas', 'atenúa', 'atenuamos', 'atenuáis', 'atenúan'] }],
  ['compadecer', 'to pity', 'C1'],
  ['condescender', 'to condescend', 'C1', { group: 'stem-e-ie' }],
  ['conferir', 'to confer', 'C1', { group: 'stem-e-ie' }],
  ['desvanecer', 'to dispel / to make fade; to fade, to faint = desvanecerse', 'C1'],
  ['dilucidar', 'to elucidate', 'C1'],
  ['disuadir', 'to dissuade', 'C1'],
  ['encarecer', 'to make more expensive', 'C1'],
  ['esgrimir', 'to wield / to put forward (an argument)', 'C1'],
  ['estremecer', 'to shake / to make shudder', 'C1'],
  ['idear', 'to devise', 'C1'],
  ['imbuir', 'to imbue', 'C1'],
  ['incurrir', 'to incur', 'C1'],
  ['instaurar', 'to establish', 'C1'],
  ['lidiar', 'to deal with / to fight', 'C1'],
  ['obstruir', 'to obstruct', 'C1'],
  ['paliar', 'to alleviate', 'C1'],
  ['perecer', 'to perish', 'C1'],
  ['prescindir', 'to do without', 'C1'],
  ['recabar', 'to gather (information)', 'C1'],
  ['recluir', 'to confine', 'C1'],
  ['refutar', 'to refute', 'C1'],
  ['remitir', 'to refer / to send', 'C1'],
  ['resarcir', 'to compensate', 'C1'],
  ['restituir', 'to restore / to return', 'C1'],
  ['sobrevenir', 'to befall', 'C1', venir('sobre')],
  ['socavar', 'to undermine', 'C1'],
  ['soslayar', 'to sidestep', 'C1'],
  ['subsanar', 'to rectify', 'C1'],
  ['suscitar', 'to provoke / to give rise to', 'C1'],
  ['trascender', 'to transcend', 'C1', { group: 'stem-e-ie' }],
  ['vislumbrar', 'to glimpse', 'C1'],
  ['zaherir', 'to wound (with words)', 'C1', { group: 'stem-e-ie' }],
  // ── C2 ──
  ['abdicar', 'to abdicate', 'C2'],
  ['acuciar', 'to urge / to press', 'C2'],
  ['aducir', 'to adduce', 'C2'],
  ['agraviar', 'to wrong / to offend', 'C2'],
  ['ahondar', 'to deepen / to delve into', 'C2'],
  ['atisbar', 'to glimpse / to make out', 'C2'],
  ['cercenar', 'to cut short / to curtail', 'C2'],
  ['coadyuvar', 'to contribute (to)', 'C2'],
  ['colegir', 'to infer', 'C2', { group: 'stem-e-i' }],
  ['conminar', 'to order (under threat)', 'C2'],
  ['denostar', 'to insult', 'C2', { group: 'stem-o-ue' }],
  ['descollar', 'to excel', 'C2', { group: 'stem-o-ue' }],
  ['desdeñar', 'to disdain', 'C2'],
  ['dirimir', 'to settle (a dispute)', 'C2'],
  ['encumbrar', 'to exalt', 'C2'],
  ['enervar', 'to irritate / to weaken', 'C2'],
  ['escatimar', 'to skimp on', 'C2'],
  ['espolear', 'to spur on', 'C2'],
  ['exhortar', 'to exhort', 'C2'],
  ['fustigar', 'to lash / to castigate', 'C2'],
  ['hollar', 'to tread on', 'C2', { group: 'stem-o-ue' }],
  ['impeler', 'to impel', 'C2'],
  ['inferir', 'to infer', 'C2', { group: 'stem-e-ie' }],
  ['mancillar', 'to sully', 'C2'],
  ['menoscabar', 'to undermine', 'C2'],
  ['ningunear', 'to belittle', 'C2'],
  ['obcecar', 'to blind (with obstinacy)', 'C2'],
  ['preconizar', 'to advocate', 'C2'],
  ['propugnar', 'to advocate', 'C2'],
  ['proscribir', 'to proscribe', 'C2', { participle: 'proscrito' }],
  ['recular', 'to back down', 'C2'],
  ['relegar', 'to relegate', 'C2'],
  ['soliviantar', 'to stir up', 'C2'],
  ['tergiversar', 'to distort', 'C2'],
  ['vaticinar', 'to predict', 'C2'],
  ['zozobrar', 'to capsize / to founder', 'C2'],
];

export interface LexiconVerb {
  inf: string;
  en: string;
  level: VerbLevel;
  group: StemGroup;
  present: string[];
  gerund: string;
  participle: string;
  /** A one-line pattern note that stands in for the hand-written memory tricks. */
  trick: string;
  /** gustar-type: conjugated with me, te, le… (me duele). */
  pronominal?: boolean;
}

function trickFor(inf: string, group: StemGroup, present: string[]): string {
  const type = inf.slice(-2);
  // A verb used in some persons only (llover: "it" alone) is never shown with forms it does not have.
  const only = onlyPersonsNote(inf, present);
  if (only) return group === 'regular' ? `${only} Regular -${type} endings.` : group.startsWith('stem') ? `${only} The stem changes ${group.slice(5).replace('-', ' → ')}: ${inf} → ${present[2]}.` : only;
  switch (group) {
    case 'regular': return `Regular -${type} verb: keep the stem "${inf.slice(0, -2)}-" and add the endings.`;
    case 'stem-e-ie': case 'stem-o-ue': case 'stem-e-i': case 'stem-u-ue': return `Boot verb: yo, tú, él and ellos change the stem (${present[0]}, ${present[1]}…); nosotros and vosotros keep it (${present[3]}).`;
    case 'irregular-yo': {
      // The present subjunctive is built on the yo form: conozco → conozca, escojo → escoja.
      const sub = presentSubjunctive({ inf, group, present }, 0);
      const spelling = /(ger|gir)$/.test(inf) ? 'g → j' : /guir$/.test(inf) ? 'gu → g' : /[^aeiou]c(er|ir)$/.test(inf) ? 'c → z' : null;
      if (spelling) return `Regular, but ${spelling} before o and a to keep the sound: ${present[0]}, ${sub}.`;
      return `In the present, only the yo form is irregular: ${present[0]}. The present subjunctive is built on it: ${sub}.`;
    }
    case 'irregular': {
      const boot = `${present[0]}, ${present[1]}, ${present[2]}, ${present[5]}`;
      if (/uir$/.test(inf)) return `Adds y before the ending in yo, tú, él and ellos: ${boot}.`;
      const stressed = present[0].match(/[íú]/)?.[0];
      if (stressed && !inf.includes(stressed)) return `Stressed ${stressed} in yo, tú, él and ellos: ${boot}.`;
      const base = ['tener', 'venir', 'decir'].find((b) => inf.endsWith(b) && inf !== b);
      // contradecir follows decir except in the tú command: contradice, not "contradí".
      if (base === 'decir') return `Like decir (${present[0]}, ${present[1]}…), but the tú command is ${inf.slice(0, -5)}dice.`;
      if (base) return `Conjugated like ${base}: ${present[0]}, ${present[1]}, ${present[2]}…`;
      return `Irregular: learn the yo form, ${present[0]}, and the rest of the table.`;
    }
  }
}

const IO_PRONOUNS = ['me', 'te', 'le', 'nos', 'os', 'les'];

export const LEXICON: LexiconVerb[] = ENTRIES.map(([inf, en, level, o = {}]) => {
  const baseGroup: StemGroup = o.group ?? 'regular';
  // A gustar-type verb agrees with the thing (me duele la cabeza): the pronoun changes, the verb stays third person.
  const present = o.pronominal ? IO_PRONOUNS.map((io) => `${io} ${regularPresentForms(inf, baseGroup)[2]}`) : o.present ?? regularPresentForms(inf, baseGroup, o.yo);
  const yoIrregular = !!o.yo || (!o.present && !!patternYo(inf)) || /guir$/.test(inf);
  // -uir verbs (construyo) and verbs with an explicit present (envío, atenúo) deviate from the regular paradigm in the whole boot.
  const wholeBoot = (/uir$/.test(inf) && !/guir$/.test(inf)) || (!!o.present && baseGroup === 'regular');
  // A verb with no yo form (surgir: only surge, surgen) is not "irregular yo" however its yo would be spelt.
  const yoUsed = formUsed(inf, 'present', 0);
  const group: StemGroup = baseGroup === 'regular' && wholeBoot ? 'irregular' : baseGroup === 'regular' && yoIrregular && yoUsed ? 'irregular-yo' : baseGroup;
  return { inf, en, level, group, present, gerund: o.gerund ?? regularGerund(inf, baseGroup), participle: o.participle ?? regularParticiple(inf), trick: o.trick ?? trickFor(inf, group, present), ...(o.pronominal ? { pronominal: true } : {}) };
});
