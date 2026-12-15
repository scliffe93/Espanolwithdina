// Picture words, level 2: mixing two topics. Sam opens "Colours and clothes", chooses the right sentence for each pair
// of pictures, builds sentences from their words, writes his own and sends it to Dina; Dina sees it to mark. Also
// checks Dina's requested verbs are in Clothes. Phone size. Needs a demo build served on :4173.
// Usage: node scripts/topicmix-e2e.cjs <outDir>
const path = require('path'); const { execSync } = require('child_process');
const { chromium } = require(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
const BASE = 'http://localhost:4173/'; const OUT = process.argv[2] || '.';
const ok = (c, l) => { console.log(c ? '✓' : '✗', l); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const errors = [];
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(); p.on('pageerror', (e) => errors.push(String(e)));
  const as = async (who) => { await p.goto(BASE + '#/demo'); await p.waitForTimeout(900); await p.getByTestId('demo-' + who).click(); await p.waitForTimeout(1500); };
  await as('sam');
  await p.goto(BASE + '#/words/clothes'); await p.waitForTimeout(1200);
  const clothes = await p.getByTestId('word-card').allInnerTexts();
  ok(['llevar', 'ponerse', 'quitarse'].every((w) => clothes.some((t) => t.includes(w))), 'Dina’s verbs llevar, ponerse and quitarse are in Clothes');
  await p.goto(BASE + '#/words'); await p.waitForTimeout(1200);
  ok(await p.getByTestId('mix-card').count() === 6, 'the topic list has six "mix two topics" cards');
  ok(await p.locator('[data-pair="colours-clothes"]').count() === 1 && await p.locator('[data-pair="food-home"]').count() === 1, 'colours + clothes and food + home are there');
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= 390), 'no sideways scroll on a phone');
  await p.locator('[data-testid="mix-card"][data-pair="colours-clothes"]').click(); await p.waitForTimeout(1000);
  ok(/agree|matches/i.test(await p.getByTestId('mix-skill').innerText()), 'the page says what the sentences practise');

  // 1. Choose: always the right one, but check a wrong one first on question 1.
  let first = true;
  for (let i = 0; i < 8; i++) {
    const opts = p.getByTestId('mix-option');
    if (i === 0) ok(await opts.count() >= 3 && await p.getByTestId('mix-pics').count() === 1, 'a question shows two pictures and at least three sentences');
    if (first) {
      await p.locator('[data-testid="mix-option"]:not([data-right])').first().click(); first = false;
      ok(/It’s/.test(await p.getByTestId('mix-verdict').innerText()), 'a wrong choice shows the right sentence');
    } else await p.locator('[data-testid="mix-option"][data-right]').click();
    if (i === 0) await p.screenshot({ path: path.join(OUT, 'mix-choose.png') });
    await p.getByTestId('mix-next').click(); await p.waitForTimeout(200);
  }
  ok(/7 of 8 right/.test(await p.getByTestId('mix-finished').innerText()), 'the score counts the right answers (7 of 8)');
  await p.getByTestId('mix-next-part').click(); await p.waitForTimeout(400);

  // 2. Build: tap the words in order.
  for (let i = 0; i < 5; i++) {
    const answer = await p.getByTestId('mix-build').getAttribute('data-answer');
    for (const w of answer.split(' ')) await p.locator('[data-testid="mix-tile"]', { hasText: new RegExp(`^${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }).first().click();
    if (i === 0) { ok((await p.getByTestId('mix-built').innerText()).replace(/\s+/g, ' ').trim() === answer, `the words go into the sentence (${answer})`); await p.screenshot({ path: path.join(OUT, 'mix-build.png') }); }
    await p.getByTestId('mix-check').click();
    if (i === 0) ok(/Perfecto/.test(await p.getByTestId('mix-verdict').innerText()), 'a sentence in the right order is right');
    await p.getByTestId('mix-next').click(); await p.waitForTimeout(200);
  }
  ok(/5 of 5 built right/.test(await p.getByTestId('mix-finished').innerText()), 'all five built right');
  await p.getByTestId('mix-next-part').click(); await p.waitForTimeout(400);

  // 3. Write.
  await p.getByTestId('mix-text').fill('Hoy llevo una camiseta roja y unos pantalones azules. Mi madre lleva un vestido verde.');
  await p.getByTestId('mix-write-check').click();
  const res = await p.getByTestId('mix-write-result').innerText();
  ok(/2.*sentences/.test(res) && /camiseta/.test(res) && /rojo/.test(res) && /both topics/.test(res), 'checking shows the sentences and the words used from each topic');
  await p.screenshot({ path: path.join(OUT, 'mix-write.png') });
  await p.getByTestId('mix-send').click(); await p.waitForTimeout(1200);
  ok(await p.getByTestId('mix-sent').count() === 1, 'Sam sends it to Dina');

  await as('dina');
  await p.goto(BASE + '#/teach/homework'); await p.waitForTimeout(1500);
  ok(/Picture words · Colours and clothes/.test(await p.locator('body').innerText()), 'Dina has the writing to mark');
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close();
})();
