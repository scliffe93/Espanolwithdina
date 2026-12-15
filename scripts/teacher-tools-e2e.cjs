// Three teacher tools in the demo: a preview of homework just sent (and from the list), asking for words in the
// picture word bank, and colours and emojis when marking. Needs a demo build served on :4173.
// Usage: node scripts/teacher-tools-e2e.cjs <outDir>
const path = require('path'); const { execSync } = require('child_process');
const { chromium } = require(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
const BASE = 'http://localhost:4173/'; const OUT = process.argv[2] || '.';
const ok = (c, l) => { console.log(c ? '✓' : '✗', l); if (!c) process.exitCode = 1; };
const asActor = async (p, who) => { await p.goto(BASE + '#/demo'); await p.waitForTimeout(800); await p.getByTestId(`demo-${who}`).click(); await p.waitForTimeout(1600); };

(async () => {
  const b = await chromium.launch(); const errors = [];
  const p = await (await b.newContext({ viewport: { width: 1280, height: 950 } })).newPage(); p.on('pageerror', (e) => errors.push(String(e)));

  // 1. Preview: Dina sets written homework, and sees what Sam will see.
  await asActor(p, 'dina');
  await p.goto(BASE + '#/teach/student/demo-sam'); await p.waitForTimeout(1500);
  await p.getByRole('button', { name: 'Assign homework' }).first().click(); await p.waitForTimeout(900);
  if (await p.getByTestId('hw-mode-list').count()) { await p.getByTestId('hw-mode-list').click(); await p.waitForTimeout(300); }
  await p.locator('#hw-template').selectOption({ label: 'Written homework' }); await p.waitForTimeout(300);
  await p.locator('#hw-prompt').fill('Describe tu ciudad.');
  await p.locator('#hw-minwords').fill('5');
  await p.locator('#hw-title').fill('Written: my city');
  await p.getByTestId('hw-assign-submit').click({ noWaitAfter: true }); await p.waitForTimeout(1600);
  ok(/Written: my city/.test(await p.getByTestId('hw-sent').innerText()), 'after sending, Dina sees what went and to whom');
  await p.getByTestId('hw-sent-preview').first().click(); await p.waitForTimeout(1500);
  ok(await p.getByTestId('hw-preview-note').count() === 1 && /what Sam sees/.test(await p.getByTestId('hw-preview-note').innerText()), 'the preview says it is what Sam sees, and nothing is sent');
  ok(/Describe tu ciudad/.test(await p.getByTestId('homework-runner').innerText()), 'the preview shows the task as Sam gets it');
  await p.screenshot({ path: path.join(OUT, 'tools-1-preview.png') });
  await p.goto(BASE + '#/teach/homework'); await p.waitForTimeout(1500);
  ok(await p.getByTestId('hw-preview').count() > 0, 'every homework in the list has a Preview button');
  // An activity done in the app (a verb session) can be tried without handing anything in.
  const verbRow = p.locator('article', { hasText: /Verb|verb/ }).filter({ has: p.getByTestId('hw-preview') }).first();
  if (await verbRow.count()) {
    await verbRow.getByTestId('hw-preview').click(); await p.waitForTimeout(1200);
    const tryIt = p.locator('[data-testid^="hw-try-"]');
    if (await tryIt.count()) {
      await tryIt.click(); await p.waitForTimeout(1500);
      ok(/preview=1/.test(p.url()) && !/hw=/.test(p.url()) && !/welcome/.test(p.url()), `“Try it as the student” opens the activity without handing it in (${p.url().split('#')[1]})`);
    }
  }

  // 2. The picture word bank: Dina sees it and asks for words.
  await p.goto(BASE + '#/words'); await p.waitForTimeout(1200);
  ok(await p.locator('aside nav button', { hasText: 'Picture words' }).count() === 1, 'Picture words is in Dina’s menu');
  ok(await p.getByTestId('teacher-words').count() === 1, 'Dina sees the word bank as students do, with a way to ask for changes');
  await p.getByTestId('ask-add').click(); await p.waitForTimeout(500);
  await p.getByTestId('request-topic').selectOption({ index: 1 });
  await p.getByTestId('request-words').fill('el cuchillo – the knife\nla cuchara – the spoon');
  await p.getByTestId('request-note').fill('Sam cooks with his host family.');
  await p.getByRole('checkbox', { name: 'Sam' }).check();
  await p.getByTestId('request-send').click(); await p.waitForTimeout(900);
  const reqs = p.getByTestId('word-request');
  ok(await reqs.count() === 1 && /Waiting/.test(await reqs.first().innerText()) && /el cuchillo/.test(await reqs.first().innerText()) && /For Sam/.test(await reqs.first().innerText()), 'the request is listed as waiting, with the words and who it is for');
  await p.getByTestId('topic-card').first().click(); await p.waitForTimeout(900);
  await p.getByTestId('ask-remove').click(); await p.waitForTimeout(500);
  await p.getByTestId('request-word').nth(0).check(); await p.getByTestId('request-word').nth(1).check();
  await p.getByTestId('request-send').click(); await p.waitForTimeout(900);
  ok(await p.getByTestId('word-request').filter({ hasText: 'Take words out' }).count() === 1, 'asking to take two words out of a topic');
  await p.screenshot({ path: path.join(OUT, 'tools-2-words.png') });

  // 3. Sam does the writing; Dina marks it with colours and emojis.
  await asActor(p, 'sam');
  await p.goto(BASE + '#/words'); await p.waitForTimeout(1000);
  ok(await p.getByTestId('teacher-words').count() === 0, 'students don’t see the request tools');
  await p.goto(BASE + '#/student/homework'); await p.waitForTimeout(1500);
  await p.locator('article', { hasText: 'Written: my city' }).first().locator('[data-testid^="hw-start-"]').click(); await p.waitForTimeout(1200);
  await p.getByTestId('hw-text').fill('Mi ciudad es muy bonita y hay muchos parques. Yo estoy de Londres.');
  await p.getByTestId('hw-submit').click(); await p.waitForTimeout(1500);
  await asActor(p, 'dina');
  await p.goto(BASE + '#/teach/student/demo-sam?tab=homework'); await p.waitForTimeout(1500);
  await p.locator('article', { hasText: 'Written: my city' }).first().getByRole('button', { name: /Review|Details/ }).click(); await p.waitForTimeout(900);
  await p.getByTestId('rv-quote').fill('Mi ciudad es muy bonita');
  await p.getByTestId('rv-colour-green').click(); await p.getByTestId('rv-emoji').filter({ hasText: '👏' }).click();
  ok(/Add highlight/.test(await p.getByTestId('rv-add-correction').innerText()), 'with nothing to correct it is a highlight');
  await p.getByTestId('rv-add-correction').click(); await p.waitForTimeout(300);
  await p.getByTestId('rv-quote').fill('estoy de');
  await p.getByTestId('rv-correction').fill('soy de');
  await p.getByTestId('rv-colour-purple').click(); await p.getByTestId('rv-colour-red').click();
  await p.getByTestId('rv-add-correction').click(); await p.waitForTimeout(300);
  const marks = p.getByTestId('rv-text').locator('mark');
  ok(await marks.count() === 2 && await marks.nth(0).getAttribute('data-colour') === 'green' && /👏/.test(await marks.nth(0).innerText()) && await marks.nth(1).getAttribute('data-colour') === 'red', 'green with 👏 and a red correction are laid over Sam’s words');
  await p.locator('#rv-feedback').fill('¡Muy bien!');
  await p.getByTestId('rv-feedback-emojis').getByRole('button', { name: 'Add 🎉' }).click();
  ok((await p.locator('#rv-feedback').inputValue()) === '¡Muy bien!🎉', 'an emoji goes into the feedback');
  await p.screenshot({ path: path.join(OUT, 'tools-3-marking.png') });
  await p.getByTestId('rv-save').click(); await p.waitForTimeout(1500);
  await asActor(p, 'sam');
  await p.goto(BASE + '#/student/feedback'); await p.waitForTimeout(1500);
  await p.locator('li', { hasText: 'Written: my city' }).first().getByRole('button', { name: 'See the marking' }).click(); await p.waitForTimeout(1500);
  const seen = p.getByTestId('hw-corrected-text').locator('mark');
  ok(await seen.count() === 2 && await seen.nth(0).getAttribute('data-colour') === 'green' && /👏/.test(await seen.nth(0).innerText()), 'Sam sees the colours and the emoji on his own words');
  const look = await seen.nth(1).evaluate((e) => { const c = getComputedStyle(e); return { bg: c.backgroundColor, w: Number(c.fontWeight), col: c.color, line: c.textDecorationLine }; });
  ok(look.w >= 700 && /rgba\(0, 0, 0, 0\)|transparent/.test(look.bg) && look.col === 'rgb(185, 28, 28)' && look.line === 'none', `marked words are bold coloured text, not highlighted (${JSON.stringify(look)})`);
  await p.screenshot({ path: path.join(OUT, 'marked-colours.png') });
  ok(/Well done/.test(await p.getByTestId('hw-colour-key').innerText()) && /Mistake/.test(await p.getByTestId('hw-colour-key').innerText()), 'a key says what each colour means');
  ok(/🎉/.test(await p.getByTestId('homework-runner').innerText()), 'Sam sees the emoji in the feedback');
  await p.screenshot({ path: path.join(OUT, 'tools-4-sam.png') });

  ok(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  await b.close();
})();
