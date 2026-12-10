// Verbs Spanish does not use in some tenses or persons (src/data/verbUsage.ts): estar has no present progressive, so
// the word "estando" never appears on its own anywhere a learner or the teacher looks; llover has only "it", ocurrir only
// "it" and "they", soler only its habit tenses, doler works like gustar, and seguir is "siguió". Old saved progress for a
// form that is not used is dropped on load; a progressive session, the verb's tense list, the Penalty game and the
// homework form all leave estar out. Phone-sized demo.
// Needs a build served on :4173. Usage: node scripts/estar-e2e.cjs <outDir>
const path = require('path'); const { execSync } = require('child_process');
const { chromium } = require(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
const BASE = 'http://localhost:4173/'; const OUT = process.argv[2] || '.';
const ok = (c, l) => { console.log(c ? '✓' : '✗', l); if (!c) process.exitCode = 1; };
// The word on its own (prestando and contestando are other verbs).
const ESTANDO = /(^|[^a-záéíóúñü])estando(?![a-záéíóúñü])/i;
const text = (p) => p.locator('body').innerText();

async function answer(p) {
  const input = p.getByLabel('Your answer', { exact: true });
  if (await input.count()) { await input.fill('x'); await p.getByRole('button', { name: /^(Check|Comprobar)$/ }).click(); return; }
  if (await p.getByText('Tap the words in order.').count()) {
    for (let k = 0; k < 20; k++) { const t = p.locator('.mt-3.flex.flex-wrap button:not(.invisible):not([disabled])'); if (!(await t.count())) break; await t.first().click(); }
    await p.getByRole('button', { name: /^(Check|Comprobar)$/ }).click(); return;
  }
  if (await p.getByText(/Match each pronoun/).count()) {
    const cols = p.locator('.grid.grid-cols-2.gap-3 > div');
    const n = await cols.nth(0).locator('button').count();
    for (let a = 0; a < n; a++) {
      const pro = cols.nth(0).locator('button').nth(a);
      for (let f = 0; f < n; f++) {
        if (await pro.isDisabled()) break;
        const form = cols.nth(1).locator('button').nth(f);
        if (await form.isDisabled()) continue;
        await pro.click(); await form.click(); await p.waitForTimeout(40);
      }
    }
    return;
  }
  await p.locator('.grid.sm\\:grid-cols-2 button:not([disabled])').first().click();
}

(async () => {
  const b = await chromium.launch(); const errors = [];
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }); const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(BASE + '#/demo'); await p.waitForTimeout(800); await p.getByTestId('demo-sam').click(); await p.waitForTimeout(1600);

  // Old progress: memory cards for estar in the progressive, due now, and a saved mistake, as an older version kept them.
  await p.evaluate(() => new Promise((resolve, reject) => {
    const req = indexedDB.open('viva', 1);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const tx = req.result.transaction('kv', 'readwrite'); const kv = tx.objectStore('kv');
      const get = kv.get('state:demo:sam');
      get.onsuccess = () => {
        const s = get.result; const day = new Date().toISOString().slice(0, 10);
        for (let n = 0; n < 6; n++) s.srs[`verb:estar|progressive|${n}`] = { key: `verb:estar|progressive|${n}`, ease: 2.5, interval: 1, due: 0, attempts: 3, correct: 1, lastSeen: 0 };
        s.srs['verb:hablar|progressive|0'] = { key: 'verb:hablar|progressive|0', ease: 2.5, interval: 1, due: 0, attempts: 3, correct: 1, lastSeen: 0 };
        s.days[day] = s.days[day] ?? { date: day, activeSeconds: 0, listeningSeconds: 0, speakingAttempts: 0, exercisesAttempted: 0, exercisesCorrect: 0, lessonsCompleted: 0, scenesCompleted: [], verbsPracticed: [], tensesPracticed: [], newVocab: [], reviewsDue: 0, retentionAttempts: 0, retentionCorrect: 0, techniquesUsed: [], mistakes: [] };
        s.days[day].mistakes.push({ at: Date.now(), key: 'verb:estar|progressive|0', expected: 'estoy estando', given: 'estoy', category: 'other', context: 'Verb gym' });
        kv.put(s, 'state:demo:sam');
      };
      tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error);
    };
  }));
  await p.reload(); await p.waitForTimeout(1800);

  // Memory review: the old estar cards are gone; the hablar card is still asked.
  await p.goto(BASE + '#/review'); await p.waitForTimeout(1200);
  const review = await text(p);
  ok(!ESTANDO.test(review), 'memory review: no "estando"');
  const start = p.getByRole('button', { name: /Start|Empezar|Review|Repasar/ }).first();
  if (await start.count()) { await start.click().catch(() => {}); await p.waitForTimeout(800); }
  let seen = '';
  for (let k = 0; k < 40; k++) {
    seen += await text(p);
    const input = p.getByLabel(/answer/i).first();
    if (!(await input.count())) break;
    await input.fill('x'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
    seen += await text(p);
    const next = p.getByRole('button', { name: /Next|Siguiente|Continu/ }).first();
    if (await next.count()) { await next.click().catch(() => {}); await p.waitForTimeout(250); } else break;
  }
  ok(!ESTANDO.test(seen), 'memory review session: no "estando" on any card');
  ok(/estoy hablando/.test(seen) || /hablar/.test(seen), 'memory review still asks the hablar progressive card');

  // A present progressive session, played to the end: never estar, never "estando".
  await p.goto(BASE + '#/world'); await p.waitForTimeout(300);
  // The link starts the session straight away, on estar if it could.
  await p.goto(BASE + '#/verbs?start=1&tense=progressive&focus=estar&hw='); await p.waitForTimeout(1400);
  let all = ''; let steps = 0;
  for (let step = 0; step < 40; step++) {
    if (await p.getByTestId('session-again').count() || await p.getByText(/of \d+ correct/).count()) break;
    all += await text(p);
    await answer(p); await p.waitForTimeout(200);
    all += await text(p);
    await p.getByRole('button', { name: /Continu(e|ar)/ }).click({ timeout: 8000 }); await p.waitForTimeout(300); steps++;
  }
  all += await text(p);
  ok(steps >= 12, `progressive session (asked with estar): played ${steps} questions`);
  ok(!ESTANDO.test(all), 'progressive session: no "estando" on any question, option or answer');
  ok(!/\(estar · /.test(all), 'progressive session: estar is not drilled');
  ok(/progressive/i.test(all), 'progressive session: it was the progressive');

  // An event drilled on its own: each question gives a noun for the subject, so "it" or "they" is clear (never "usted").
  await p.goto(BASE + '#/world'); await p.waitForTimeout(300);
  await p.goto(BASE + '#/verbs?start=1&tense=preterite&focus=ocurrir&hw='); await p.waitForTimeout(1400);
  // Every typed or chosen question's subject is read from the card itself, and the page is read after each answer too.
  let ev = ''; const subjects = []; let asked = 0;
  for (let step = 0; step < 12; step++) {
    if (await p.getByTestId('session-again').count() || await p.getByText(/of \d+ correct/).count()) break;
    const card = p.locator('h2').filter({ hasText: '(ocurrir' });
    if (await card.count()) { asked++; subjects.push((await card.first().locator('span.text-ink-mute').first().innerText().catch(() => '')).trim()); }
    ev += await text(p);
    await answer(p); await p.waitForTimeout(200);
    ev += await text(p);
    await p.getByRole('button', { name: /Continu(e|ar)/ }).click({ timeout: 8000 }).catch(() => {}); await p.waitForTimeout(300);
  }
  ok(asked >= 3 && subjects.length === asked && subjects.every((x) => /^(el accidente|los accidentes)$/.test(x)), `ocurrir in a session: all ${asked} typed or chosen questions are asked with "el accidente" or "los accidentes" (${[...new Set(subjects)].join(', ')})`);
  const W = 'a-záéíóúñü';
  ok(!new RegExp(`(^|[^${W}])(él|ella|usted|ustedes|ellos|ellas|yo|tú|nosotr[oa]s|vosotr[oa]s)\\s+(___|\\(ocurrir|ocurr)`, 'i').test(ev) && !new RegExp(`(^|[^${W}])ocurr(í|iste|imos|isteis)(?![${W}])`, 'i').test(ev), 'ocurrir: never a person, never "ocurrí", on any question or answer');

  // The verb's tense list: estar has no "Present progressive" chip; hablar has one.
  await p.goto(BASE + '#/world'); await p.waitForTimeout(300);
  await p.goto(BASE + '#/verbs'); await p.waitForTimeout(1200);
  // Each group shows four verbs until it is opened: open them all once.
  const more = p.locator('[data-testid^="verb-more-"]');
  for (let k = 0, n = await more.count(); k < n; k++) await more.nth(k).click();
  await p.waitForTimeout(300);
  const openVerb = async (inf) => {
    await p.getByRole('button', { name: `${inf}: details`, exact: true }).click(); await p.waitForTimeout(500);
    const sheet = p.getByRole('dialog').last();
    const chips = await sheet.locator('button.chip').allInnerTexts();
    return { chips, body: await sheet.innerText() };
  };
  const estar = await openVerb('estar');
  ok(estar.chips.length > 5 && !estar.chips.includes('Present progressive'), `estar's tenses: no Present progressive (${estar.chips.length} tenses)`);
  ok(!ESTANDO.test(estar.body), 'estar\'s page: no "estando"');
  await p.screenshot({ path: OUT + '/estar-sheet.png' });
  await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  // A weather verb: only "it" (llueve), no commands.
  const llover = await openVerb('llover');
  ok(/\bllueve\b/.test(llover.body) && !/\b(lluevo|llueves|llovemos|llueven)\b/.test(llover.body), 'llover\'s page: only "llueve", no yo/tú/we/they forms');
  ok(!llover.chips.includes('Commands') && !llover.chips.includes('Negative commands'), 'llover has no commands');
  await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  const hablar = await openVerb('hablar');
  ok(hablar.chips.includes('Present progressive'), 'hablar still has the present progressive');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  // The verb review of December 2026. An event: only "it" and "they" (ocurre, ocurren), no commands.
  const ocurrir = await openVerb('ocurrir');
  ok(/\bocurre\b/.test(ocurrir.body) && /\bocurren\b/.test(ocurrir.body) && !/\b(ocurro|ocurres|ocurrimos|ocurrís)\b/.test(ocurrir.body), 'ocurrir\'s page: only ocurre and ocurren');
  ok(/\bit\b/.test(ocurrir.body) && /\bthey\b/.test(ocurrir.body) && !/usted/.test(ocurrir.body), 'ocurrir\'s rows are "it" and "they", never "usted"');
  ok(!ocurrir.chips.includes('Commands'), 'ocurrir has no commands');
  await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  // doler works like gustar.
  const doler = await openVerb('doler');
  ok(/me duele/.test(doler.body) && !/\bduelo\b/.test(doler.body), 'doler\'s page: "me duele", never "duelo"');
  await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  // soler only names habits; poder has no progressive and no commands.
  const soler = await openVerb('soler');
  ok(JSON.stringify(soler.chips) === JSON.stringify(['Present', 'Imperfect', 'Present subjunctive', 'Imperfect subjunctive']), `soler's tenses: ${soler.chips.join(', ')}`);
  await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  const poder = await openVerb('poder');
  ok(!poder.chips.includes('Present progressive') && !poder.chips.includes('Commands') && poder.chips.includes('Preterite'), 'poder: no progressive, no commands');
  await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  // seguir: siguió, not "siguyó".
  await openVerb('seguir');
  await p.getByRole('dialog').last().locator('button.chip', { hasText: /^Preterite$/ }).click(); await p.waitForTimeout(300);
  // Each form is coloured in parts (s + iguió), so read the rows without the gaps between them.
  const seguir = (await p.getByRole('dialog').last().innerText()).replace(/\s+/g, '');
  ok(seguir.includes('siguió') && seguir.includes('siguieron') && !/guy/.test(seguir), 'seguir in the preterite: siguió, siguieron');
  await p.screenshot({ path: OUT + '/seguir-preterite.png' });
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);

  // Penalty set to the progressive with estar: every shot uses a verb that has it.
  await p.goto(BASE + '#/world'); await p.waitForTimeout(300);
  await p.goto(BASE + '#/game/penalty?tense=progressive&focus=estar'); await p.waitForTimeout(1200);
  let pen = await text(p);
  const go = p.getByRole('button', { name: /Vamos/ });
  if (await go.count()) { await go.click(); await p.waitForTimeout(3600); } // a countdown before the first shot
  for (let k = 0; k < 4; k++) {
    pen += await text(p);
    const opt = p.locator('button').filter({ hasText: /^est(oy|ás|á|amos|áis|án) / }).first();
    if (!(await opt.count())) break;
    await opt.click().catch(() => {}); await p.waitForTimeout(2600);
  }
  ok(/est(oy|ás|á|amos|áis|án) [a-záéíóúñ]+ndo/.test(pen), 'Penalty in the progressive shows progressive forms');
  ok(!ESTANDO.test(pen), 'Penalty: no "estando"');

  // The teacher's homework form: a progressive verb drill with estar leaves it out and says so.
  await p.goto(BASE + '#/demo'); await p.waitForTimeout(800); await p.getByTestId('demo-dina').click(); await p.waitForTimeout(1500);
  await p.setViewportSize({ width: 1280, height: 900 });
  await p.goto(BASE + '#/teach/student/demo-sam'); await p.waitForTimeout(1500);
  await p.getByRole('button', { name: 'Assign homework' }).first().click(); await p.waitForTimeout(600);
  if (await p.getByTestId('hw-mode-list').count()) { await p.getByTestId('hw-mode-list').click(); await p.waitForTimeout(300); }
  await p.locator('#hw-template').selectOption({ index: 0 });
  for (const v of ['estar', 'hablar']) {
    await p.locator('#hw-verb-search').fill(v); await p.waitForTimeout(250);
    await p.getByRole('button', { name: new RegExp(`^${v}\\b`) }).first().click(); await p.waitForTimeout(200);
  }
  await p.locator('#hw-tense').selectOption('progressive'); await p.waitForTimeout(300);
  const note = p.getByTestId('hw-verbs-left-out');
  ok(await note.count() && /estar has no present progressive, so it is left out\./.test(await note.innerText()), `homework form says estar is left out (${await note.innerText().catch(() => 'none')})`);
  await p.locator('#hw-tense').selectOption('present'); await p.waitForTimeout(300);
  ok(!(await note.count()), 'no note in the present');
  await p.screenshot({ path: OUT + '/estar-homework.png' });

  ok(!errors.length, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
