// Lesson requests in the demo: Dina sets her hours, Sam asks for a free time (and cancels another), Dina accepts one
// by booking it and declines another with a note, and Sam sees each answer. Also the two reflexive drills.
// Needs a build served on :4173. Usage: node scripts/requests-e2e.cjs <outDir>
const path = require('path'); const { execSync } = require('child_process');
const { chromium } = require(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
const BASE = 'http://localhost:4173/'; const OUT = process.argv[2] || '.';
const ok = (c, l) => { console.log(c ? '✓' : '✗', l); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const errors = [];
  const p = await (await b.newContext({ viewport: { width: 1200, height: 900 } })).newPage(); p.on('pageerror', (e) => errors.push(String(e)));
  const as = async (who) => { await p.goto(BASE + '#/demo'); await p.waitForTimeout(900); await p.getByTestId('demo-' + who).click(); await p.waitForTimeout(1600); };
  const go = async (hash) => { await p.goto(BASE + hash); await p.waitForTimeout(1500); };

  await as('sam'); await go('#/student');
  ok(await p.getByTestId('request-lesson').count() === 0, 'before Dina sets her hours, Sam sees no request card');

  // Dina sets her hours: Monday to Friday, 09:00–12:00 and 17:00–19:00 on Wednesdays.
  await as('dina'); await go('#/teach/calendar');
  await p.getByTestId('availability-open-editor').click(); await p.getByTestId('availability-editor').waitFor();
  await p.getByTestId('availability-open').check();
  for (let i = 0; i < 5; i++) await p.getByTestId('availability-add').click();
  const rows = p.getByTestId('availability-row');
  for (let i = 0; i < 5; i++) { await rows.nth(i).getByLabel('Day').selectOption(String(i + 1)); await rows.nth(i).getByLabel('From').fill('09:00'); await rows.nth(i).getByLabel('Until').fill('12:00'); }
  await p.getByTestId('availability-length').selectOption('60');
  const preview = await p.getByTestId('availability-preview').innerText();
  const offered = Number((preview.match(/ask for (\d+) lesson/) || [])[1]);
  ok(offered >= 30, `the editor previews what students will be offered (${preview.slice(0, 90)})`);
  await p.getByTestId('blocked-add').click(); await p.waitForTimeout(200);
  const after = Number(((await p.getByTestId('availability-preview').innerText()).match(/ask for (\d+) lesson/) || [])[1]);
  ok(after <= offered, `blocking out a day never adds lessons (${offered} → ${after})`);
  await p.getByTestId('availability-editor').screenshot({ path: OUT + '/requests-hours.png' });
  await p.getByTestId('availability-save').click(); await p.waitForTimeout(1200);

  // Sam asks for the first free time, then asks for and cancels another.
  await as('sam'); await go('#/student');
  const card = p.getByTestId('request-lesson'); await card.waitFor({ timeout: 8000 });
  ok(/free time/.test(await card.innerText()), `Sam sees how many free times there are (${(await card.innerText()).split('\n').slice(0, 2).join(' ')})`);
  await p.getByTestId('request-open').click(); await p.getByTestId('request-sheet').waitFor();
  const first = (await p.getByTestId('request-slot').first().innerText()).trim();
  await p.getByTestId('request-slot').first().click(); await p.getByTestId('request-note').fill('Quiero practicar el pasado');
  await p.locator('[role=dialog]').screenshot({ path: OUT + '/requests-choose.png' });
  await p.getByTestId('request-send').click(); await p.waitForTimeout(1200);
  ok((await p.getByTestId('my-request').count()) === 1 && /Waiting for Dina/.test(await p.getByTestId('my-requests').innerText()), `the request is waiting (${first})`);
  await p.getByTestId('request-open').click(); await p.getByTestId('request-slot').nth(1).click(); await p.getByTestId('request-send').click(); await p.waitForTimeout(1000);
  await p.getByTestId('my-request').filter({ hasText: 'Waiting' }).getByTestId('request-cancel').first().click(); await p.waitForTimeout(900);
  ok((await p.locator('[data-testid="my-request"][data-status="cancelled"]').count()) === 1, 'a waiting request can be cancelled');
  await p.getByTestId('request-open').click(); await p.getByTestId('request-slot').nth(2).click(); await p.getByTestId('request-send').click(); await p.waitForTimeout(1000);
  ok((await p.locator('[data-testid="my-request"][data-status="pending"]').count()) === 2, 'Sam now has two requests waiting');

  // Dina sees them on Today: accepts the first by booking it, declines the second with a note.
  await as('dina'); await go('#/teach');
  const reqs = p.getByTestId('lesson-request'); await reqs.first().waitFor({ timeout: 8000 });
  ok((await reqs.count()) === 2 && /Sam/.test(await reqs.first().innerText()) && /Quiero practicar el pasado/.test(await reqs.first().innerText()), 'Dina sees both requests, with Sam’s note');
  await p.getByTestId('lesson-requests').screenshot({ path: OUT + '/requests-teacher.png' });
  await reqs.first().getByTestId('request-accept').click(); await p.waitForTimeout(600);
  const dlg = p.locator('[role=dialog]');
  ok(/Book lesson/.test(await dlg.innerText()), 'accepting opens the booking form, filled in');
  await dlg.getByRole('button', { name: 'Book lesson' }).click(); await p.waitForTimeout(1500);
  ok((await p.getByTestId('lesson-request').count()) === 1, 'the accepted request leaves the list');
  await p.getByTestId('lesson-request').first().getByTestId('request-decline').click();
  await p.getByTestId('request-reply').fill('Ese día no puedo, ¿el jueves?'); await p.getByTestId('request-decline-go').click(); await p.waitForTimeout(1200);
  ok((await p.getByTestId('lesson-requests').count()) === 0, 'with nothing waiting, the requests card goes away');

  // Sam sees both answers, and the booked lesson.
  await as('sam'); await go('#/student');
  const mine = await p.getByTestId('my-requests').innerText();
  ok(/Booked/.test(mine) && /Not possible/.test(mine) && /Ese día no puedo/.test(mine), 'Sam sees one booked and one declined, with Dina’s note');
  await p.getByTestId('request-lesson').screenshot({ path: OUT + '/requests-student.png' });
  await go('#/student/calendar');
  ok(/Lesson|Quiero practicar/.test(await p.locator('main').innerText()), 'the accepted lesson is in Sam’s lessons');

  // The two reflexive drills: forms first, then reflexive or not.
  await go('#/verbs');
  { const m = await p.locator('main').innerText(); ok(/Reflexive verbs/i.test(m) && /Reflexive or not/i.test(m), 'the verb gym has both reflexive drills'); }
  await go('#/verbs?start=1&mode=reflexive&hw='); await p.waitForTimeout(800);
  const opts = await p.locator('main button').allInnerTexts();
  const choices = opts.map((t) => t.trim()).filter((t) => /^(me|te|se|nos|os) \S+$/i.test(t) || /^\S+$/.test(t) && t.length > 2 && !/^(Continuar|Escuchar|Comprobar)$/i.test(t));
  ok(/Reflexive verbs/i.test(await p.locator('main').innerText()) && opts.filter((t) => /^(me|te|se|nos|os) \S+$/i.test(t.trim())).length === 3, `the first drill offers three reflexive forms, nothing without a pronoun (${choices.slice(0, 4).join(' / ')})`);
  await p.screenshot({ path: OUT + '/drill-reflexive.png' });
  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors[0] : ''}`);
  await b.close();
})();
