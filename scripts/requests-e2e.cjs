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
  await p.getByTestId('availability-inperson-note').fill('Leeds city centre');
  const preview = await p.getByTestId('availability-preview').innerText();
  const offered = Number((preview.match(/ask for (\d+) lesson/) || [])[1]);
  ok(offered >= 30, `the editor previews what students will be offered (${preview.slice(0, 90)})`);
  await p.getByTestId('blocked-add').click(); await p.waitForTimeout(200);
  const after = Number(((await p.getByTestId('availability-preview').innerText()).match(/ask for (\d+) lesson/) || [])[1]);
  ok(after <= offered, `blocking out a day never adds lessons (${offered} → ${after})`);
  await p.getByTestId('availability-editor').screenshot({ path: OUT + '/requests-hours.png' });
  await p.getByTestId('availability-save').click(); await p.waitForTimeout(1200);

  // Sam sees Dina's calendar and asks for the first free time, face to face, saying where and what for.
  await as('sam'); await go('#/student');
  const card = p.getByTestId('request-lesson'); await card.waitFor({ timeout: 8000 });
  ok(/free time/.test(await card.innerText()) && /online or face to face/.test(await card.innerText()), `the home card says how many free times, online or face to face (${(await card.innerText()).split('\n').slice(0, 2).join(' ')})`);
  await p.getByTestId('request-open').click(); await p.getByTestId('booking-calendar').waitFor({ timeout: 8000 }); await p.waitForTimeout(600);
  // Late in the week (and with tomorrow blocked) this week can have only a few times left: use next week then.
  if ((await p.getByTestId('cal-slot').count()) <= 5) { await p.getByTestId('cal-week-next').click(); await p.waitForTimeout(300); }
  ok((await p.getByTestId('cal-slot').count()) > 5, `the calendar shows Dina's free times for the week (${await p.getByTestId('cal-slot').count()})`);
  const weekLabel = await p.getByTestId('cal-week-label').innerText();
  await p.getByTestId('cal-week-next').click(); await p.waitForTimeout(300);
  ok((await p.getByTestId('cal-week-label').innerText()) !== weekLabel && (await p.getByTestId('cal-slot').count()) > 5, 'the next week can be shown');
  await p.getByTestId('cal-week-prev').click(); await p.waitForTimeout(300);
  await p.getByTestId('booking-calendar').screenshot({ path: OUT + '/requests-calendar.png' });
  await p.getByTestId('cal-slot').first().click(); await p.getByTestId('request-sheet').waitFor();
  await p.getByTestId('request-format-in-person').click();
  ok(await p.getByTestId('request-send').isDisabled(), 'face to face needs a place to meet before it can be sent');
  await p.getByTestId('request-location').fill('Café Nero, Briggate'); await p.getByTestId('request-topic').fill('Speaking for my trip'); await p.getByTestId('request-note').fill('Quiero practicar el pasado');
  await p.locator('[role=dialog]').screenshot({ path: OUT + '/requests-choose.png' });
  await p.getByTestId('request-send').click(); await p.waitForTimeout(1200);
  ok((await p.getByTestId('my-request').count()) === 1 && /Waiting for Dina/.test(await p.getByTestId('my-requests').innerText()) && /Face to face/.test(await p.getByTestId('my-requests').innerText()), 'the request is waiting, face to face');
  ok((await p.getByTestId('cal-requested').count()) === 1, 'the calendar marks the time asked for');
  // Another, online; then one more that is cancelled.
  await p.getByTestId('cal-slot').nth(1).click(); await p.getByTestId('request-format-online').click(); await p.getByTestId('request-topic').fill('El subjuntivo'); await p.getByTestId('request-send').click(); await p.waitForTimeout(1000);
  await p.getByTestId('cal-slot').nth(2).click(); await p.getByTestId('request-send').click(); await p.waitForTimeout(1000);
  await p.locator('[data-testid="my-request"][data-status="pending"]').filter({ hasNotText: 'Face to face' }).filter({ hasNotText: 'subjuntivo' }).getByTestId('request-cancel').click(); await p.waitForTimeout(900);
  ok((await p.locator('[data-testid="my-request"][data-status="cancelled"]').count()) === 1 && (await p.locator('[data-testid="my-request"][data-status="pending"]').count()) === 2, 'a waiting request can be cancelled; two still wait');

  // Dina sees them on Today, with everything she needs: accepts the face-to-face one by booking it, declines the other.
  await as('dina'); await go('#/teach');
  const reqs = p.getByTestId('lesson-request'); await reqs.first().waitFor({ timeout: 8000 });
  const firstReq = await reqs.first().innerText();
  ok((await reqs.count()) === 2 && /Sam/.test(firstReq) && /Face to face: Café Nero, Briggate/.test(firstReq) && /Speaking for my trip/.test(firstReq) && /Quiero practicar el pasado/.test(firstReq), 'Dina sees the type, where, what for and the note');
  await p.getByTestId('lesson-requests').screenshot({ path: OUT + '/requests-teacher.png' });
  await reqs.first().getByTestId('request-accept').click(); await p.waitForTimeout(600);
  const dlg = p.locator('[role=dialog]');
  ok((await dlg.getByRole('radio', { name: 'Face to face' }).getAttribute('aria-checked')) === 'true' && (await dlg.locator('#bk-location').inputValue()) === 'Café Nero, Briggate' && (await dlg.locator('#bk-topic').inputValue()) === 'Speaking for my trip' && /Quiero practicar/.test(await dlg.locator('#bk-notes').inputValue()), 'accepting opens the booking form filled in: face to face, the place, the topic and the note');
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
  await go('#/student/calendar'); await p.waitForTimeout(800);
  ok((await p.getByTestId('cal-mine').count()) >= 1 && /Speaking for my trip/.test(await p.locator('main').innerText()), 'the accepted lesson is in Sam’s calendar and lessons');

  // Sam asks to move a lesson to another of Dina's free times; Dina moves it with one tap.
  ok((await p.locator('button[data-testid="cal-mine"]').count()) >= 1, 'Sam’s lessons in the calendar can be tapped to change the time');
  const moveCard = p.locator('li[aria-label]').filter({ has: p.getByTestId('lesson-move') }).first();
  const movedTopic = (await moveCard.getAttribute('aria-label')).split(',')[0];
  await moveCard.getByTestId('lesson-move').click();
  await p.locator('[data-testid="booking-calendar"][data-moving="true"]').waitFor({ timeout: 5000 }); await p.waitForTimeout(800);
  ok(/Choose a new time/.test(await p.getByTestId('booking-calendar').innerText()) && /could move to/.test(await p.getByTestId('move-banner').innerText()), `Change the time opens the calendar to choose a new time (${(await p.getByTestId('move-banner').innerText()).trim()})`);
  for (let i = 0; i < 3 && (await p.getByTestId('cal-slot').count()) === 0; i++) { await p.getByTestId('cal-week-next').click(); await p.waitForTimeout(300); }
  await p.getByTestId('booking-calendar').screenshot({ path: OUT + '/requests-move-calendar.png' });
  await p.getByTestId('cal-slot').first().click(); await p.getByTestId('request-sheet').waitFor();
  ok((await p.getByTestId('move-summary').count()) === 1 && (await p.getByTestId('request-format-in-person').count()) === 0 && (await p.getByTestId('request-topic').count()) === 0, 'moving asks only for a note: the lesson keeps its length, type and place');
  await p.getByTestId('request-note').fill('Tengo que trabajar tarde');
  await p.locator('[role=dialog]').screenshot({ path: OUT + '/requests-move-sheet.png' });
  await p.getByTestId('request-send').click(); await p.waitForTimeout(1200);
  const moveReq = p.locator('[data-testid="my-request"][data-status="pending"]').filter({ hasText: 'Move to' });
  ok((await moveReq.count()) === 1 && (await p.getByTestId('move-asked').count()) === 1 && (await p.locator('[data-testid="booking-calendar"][data-moving="true"]').count()) === 0, 'the request waits, and the lesson says a new time has been asked for');
  const target = ((await moveReq.innerText()).match(/Move to (.+?) · was/) || [])[1];

  await as('dina'); await go('#/teach');
  const moveRow = p.getByTestId('lesson-request').filter({ hasText: 'asks to move a lesson' }); await moveRow.first().waitFor({ timeout: 8000 });
  const moveText = await moveRow.innerText();
  ok(/Booked now for/.test(moveText) && /Tengo que trabajar tarde/.test(moveText) && /Move it/.test(moveText), 'Dina sees the old time, the new time and the note');
  await p.getByTestId('lesson-requests').screenshot({ path: OUT + '/requests-move-teacher.png' });
  await moveRow.getByTestId('request-accept').click(); await p.waitForTimeout(1500);
  ok((await p.getByTestId('lesson-requests').count()) === 0 && (await p.getByTestId('request-error').count()) === 0, 'one tap moves the lesson and clears the request');

  await as('sam'); await go('#/student/calendar'); await p.waitForTimeout(800);
  ok(/Moved/.test(await p.getByTestId('my-requests').innerText()) && !!target && (await p.locator(`li[aria-label^="${movedTopic}, ${target}"]`).count()) === 1, `Sam sees the lesson at its new time (${movedTopic}: ${target})`);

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
