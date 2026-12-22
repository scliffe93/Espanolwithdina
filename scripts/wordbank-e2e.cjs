// Picture word bank: topics with pictures, a topic's words with their articles coloured by gender, practice built on
// the pictures (all seven kinds of question), adding words to the memory deck, and the pictures in Memoria.
// Phone size (390 × 844). Speech is stubbed so the test can see what is said. Needs a demo build served on :4173
// (npx vite build, then npx vite preview --port 4173 --strictPort).
// Usage: node scripts/wordbank-e2e.cjs <outDir>
const path = require('path'); const { execSync } = require('child_process');
const { chromium } = require(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
const BASE = 'http://localhost:4173/'; const OUT = process.argv[2] || '.';
const ok = (c, l) => { console.log(c ? '✓' : '✗', l); if (!c) process.exitCode = 1; };
const stub = () => {
  window.__spoken = [];
  const s = window.speechSynthesis; if (!s) return;
  s.getVoices = () => [];
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  s.speak = (u) => { if (u.text.trim()) window.__spoken.push({ text: u.text, lang: u.lang, rate: u.rate }); setTimeout(() => { u.onstart && u.onstart(); setTimeout(() => u.onend && u.onend(), 20); }, 5); };
};
const W = 390;
const RECOGNITION = ['pic-word', 'word-pic', 'listen-pic'];
const CHOICE = [...RECOGNITION, 'gender'];
const BLUE = 'rgb(29, 78, 216)'; const RED = 'rgb(185, 28, 28)'; // text-blue-700, text-red-700

const spoken = (p) => p.evaluate(() => window.__spoken);
const clearSpoken = (p) => p.evaluate(() => { window.__spoken = []; });
const noScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= 390);
/** Visible buttons in the page that are less than 44px tall. */
const smallButtons = (p) => p.evaluate(() => [...document.querySelectorAll('main button')]
  .filter((b) => b.offsetParent && getComputedStyle(b).visibility !== 'hidden' && b.getBoundingClientRect().height < 43.5)
  .map((b) => `${(b.innerText || b.getAttribute('aria-label') || '').trim().slice(0, 16)}:${Math.round(b.getBoundingClientRect().height)}`));

async function demo(b, who, errors) {
  const ctx = await b.newContext({ viewport: { width: W, height: 844 }, hasTouch: true });
  const p = await ctx.newPage(); await p.addInitScript(stub);
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(BASE + '#/demo'); await p.waitForTimeout(900); await p.getByTestId('demo-' + who).click(); await p.waitForTimeout(1500);
  return p;
}

/**
 * Answers the question on screen: right, or (wrong = true) with a wrong choice or a wrong word.
 * Returns its kind, whether the feedback said it was right, and what the feedback says.
 */
async function answer(p, { wrong = false, checks = {} } = {}) {
  const q = p.getByTestId('wb-question');
  await q.waitFor({ timeout: 4000 });
  const kind = await q.getAttribute('data-kind'); const ans = await q.getAttribute('data-answer');
  if (CHOICE.includes(kind)) {
    const opts = p.getByTestId('wb-option');
    const n = await opts.count();
    if (kind !== 'gender' && !checks.options) checks.options = n === 4 && (await p.locator('[data-testid="wb-option"][data-right]').count()) === 1;
    if (kind === 'listen-pic' && !checks.listen) {
      // Said straight away, then again with Replay and slowly with Slow.
      await p.waitForTimeout(600);
      const first = await spoken(p);
      await clearSpoken(p); await p.getByTestId('wb-replay').click(); await p.waitForTimeout(300);
      const replay = await spoken(p);
      await clearSpoken(p); await p.getByTestId('wb-slow').click(); await p.waitForTimeout(300);
      const slow = await spoken(p);
      checks.listen = { auto: first.some((s) => /^es/.test(s.lang)), replay: replay.some((s) => /^es/.test(s.lang)), slow: slow.some((s) => /^es/.test(s.lang) && s.rate < 0.8) };
    }
    if (kind === 'gender' && !checks.gender) checks.gender = (await opts.allInnerTexts()).map((t) => t.split('\n')[0].trim()).join(',');
    await p.locator(`[data-testid="wb-option"]${wrong ? ':not([data-right])' : '[data-right]'}`).first().click();
  } else if (kind === 'spell') {
    if (!checks.undo) {
      // Back takes the last tile off again.
      await p.getByTestId('wb-tile').first().click();
      const one = await p.getByTestId('wb-built').getAttribute('data-value');
      await p.getByTestId('wb-undo').click();
      checks.undo = one.length === 1 && (await p.getByTestId('wb-built').getAttribute('data-value')) === '';
    }
    const letters = wrong ? [...ans].reverse() : [...ans];
    for (const ch of letters) {
      const tiles = p.locator('[data-testid="wb-tile"]:not([disabled])');
      const texts = await tiles.allInnerTexts();
      const k = texts.findIndex((t) => t.trim() === ch);
      if (k < 0) throw new Error(`no tile "${ch}" for "${ans}"`);
      await tiles.nth(k).click();
    }
    await p.getByTestId('wb-check').click();
  } else if (kind === 'type') {
    await p.getByTestId('wb-input').fill(wrong ? 'zzzz' : ans); await p.getByTestId('wb-check').click();
  } else if (kind === 'match') {
    const ids = ans.split(',');
    if (wrong) { await p.locator(`[data-testid="wb-match-pic"][data-id="${ids[0]}"]`).click(); await p.locator(`[data-testid="wb-match-word"][data-id="${ids[1]}"]`).click(); await p.waitForTimeout(80); }
    for (const id of ids) { await p.locator(`[data-testid="wb-match-pic"][data-id="${id}"]`).click(); await p.locator(`[data-testid="wb-match-word"][data-id="${id}"]`).click(); await p.waitForTimeout(80); }
  } else throw new Error('unknown kind ' + kind);
  const fb = p.getByTestId('wb-feedback');
  await fb.waitFor({ timeout: 4000 });
  return { kind, ans, right: (await fb.getAttribute('data-correct')) === 'true', text: await fb.innerText() };
}

/** Answers questions until the end screen; `plan(n, kind)` says which to get wrong; `before` and `each` look at
 * each question before and after it is answered. */
async function playSet(p, { plan = () => false, before = async () => {}, each = async () => {} } = {}) {
  const kinds = []; const checks = {}; const results = [];
  for (let n = 0; n < 20; n++) {
    if (await p.getByTestId('wb-done').count()) break;
    const kind = await p.getByTestId('wb-question').getAttribute('data-kind');
    await before(n, kind);
    const r = await answer(p, { wrong: plan(n, kind), checks });
    kinds.push(r.kind); results.push(r);
    await each(n, r);
    await p.getByTestId('wb-continue').click(); await p.waitForTimeout(260);
  }
  await p.getByTestId('wb-done').waitFor({ timeout: 4000 });
  return { kinds, checks, results };
}

(async () => {
  const b = await chromium.launch(); const errors = [];
  const p = await demo(b, 'sam', errors);

  // ── The topic list ──
  await p.goto(BASE + '#/words'); await p.waitForTimeout(1000);
  ok(await p.locator('[data-testid="wordbank"][data-view="list"]').count() === 1, '#/words opens the picture word bank');
  const topics = p.getByTestId('topic-card');
  const nTopics = await topics.count();
  ok(nTopics >= 10, `the list shows 10 or more topics (${nTopics})`);
  const cardTexts = await topics.allInnerTexts();
  ok(cardTexts.every((t) => /\d+ words/.test(t) && t.split('\n').filter(Boolean).length >= 3), 'each topic card has a picture, an English and a Spanish title and a word count');
  const foodBefore = Number(await p.locator('[data-testid="topic-card"][data-topic="food"]').getAttribute('data-in-deck'));
  ok(await noScroll(p), 'topic list: no sideways scroll at 390px');
  await p.screenshot({ path: path.join(OUT, 'wordbank-topics.png'), fullPage: true });

  // ── One topic: pictures, coloured articles, tap to hear ──
  await p.locator('[data-testid="topic-card"][data-topic="food"]').click(); await p.waitForTimeout(800);
  ok(/#\/words\/food$/.test(p.url()) && await p.locator('[data-testid="wordbank"][data-view="topic"]').count() === 1, 'a topic card opens #/words/food');
  const cards = p.getByTestId('word-card');
  const nWords = await cards.count();
  ok(nWords >= 10, `the topic shows its word cards (${nWords})`);
  const cardInfo = await cards.evaluateAll((els) => els.map((el) => {
    const img = el.querySelector('[role="img"]');
    const word = el.querySelector('[lang="es"]');
    return { id: el.dataset.id, pic: img ? img.textContent.trim() : '', label: img ? img.getAttribute('aria-label') : '', size: img ? parseFloat(getComputedStyle(img).fontSize) : 0, word: word ? word.innerText.trim() : '' };
  }));
  ok(cardInfo.every((c) => c.pic && c.label && c.size >= 48), `every word card has a big picture named in English (${cardInfo[0].pic} "${cardInfo[0].label}", ${cardInfo[0].size}px)`);
  const WORD = Object.fromEntries(cardInfo.map((c) => [c.id, c.word]));
  const arts = await p.locator('[data-testid="word-card"] [data-gender]').evaluateAll((els) => els.map((el) => ({ g: el.dataset.gender, text: el.textContent.trim(), color: getComputedStyle(el).color, shown: el.getBoundingClientRect().width > 0 })));
  const masc = arts.filter((a) => a.g === 'm'); const fem = arts.filter((a) => a.g === 'f');
  ok(masc.length > 0 && masc.every((a) => /^(el|los)$/.test(a.text) && a.color === BLUE && a.shown), `masculine articles say el / los, in blue (${masc.length}: ${masc[0] && masc[0].color})`);
  ok(fem.length > 0 && fem.every((a) => /^(la|las)$/.test(a.text) && a.color === RED && a.shown), `feminine articles say la / las, in red (${fem.length}: ${fem[0] && fem[0].color})`);
  const key = await p.getByTestId('gender-key').innerText();
  ok(/el = masculine \(blue\)/.test(key) && /la = feminine \(red\)/.test(key), `the key explains the colours in words ("${key}")`);
  const visual = await p.locator('[data-testid="word-card"]', { hasText: 'Picture this (invented).' }).count();
  if (visual) ok(true, `"Picture this (invented)" lines show on ${visual} cards`);
  ok(await noScroll(p), 'topic page: no sideways scroll at 390px');
  const smallTopic = await smallButtons(p);
  ok(smallTopic.length === 0, `topic page buttons are 44px or taller${smallTopic.length ? ': ' + smallTopic.join(' | ') : ''}`);
  await p.screenshot({ path: path.join(OUT, 'wordbank-topic.png'), fullPage: true });

  await clearSpoken(p);
  await cards.nth(1).click(); await p.waitForTimeout(500);
  const said = await spoken(p);
  const bare = WORD[cardInfo[1].id].replace(/^(el|la|los|las)\s+/, '');
  ok(said.some((s) => /^es/.test(s.lang) && s.text.includes(bare)), `tapping a card says the word in Spanish (${JSON.stringify(said.map((s) => `${s.lang}: ${s.text}`))})`);

  // ── Add to my memory deck ──
  await p.getByTestId('wb-add').click(); await p.waitForTimeout(500);
  const added = await p.getByTestId('wb-added').innerText();
  const addedN = Number((added.match(/Added (\d+) words?/) || [])[1] || 0);
  ok(addedN === nWords - foodBefore && addedN > 0, `"Add to my memory deck" adds the words not in it yet and says how many ("${added}"; ${foodBefore} were in already)`);
  await p.getByTestId('wb-add').click(); await p.waitForTimeout(300);
  ok(/already in your memory deck/.test(await p.getByTestId('wb-added').innerText()), 'adding again says they are all in the deck already');
  await p.getByRole('button', { name: /All topics/ }).click(); await p.waitForTimeout(600);
  const foodAfter = Number(await p.locator('[data-testid="topic-card"][data-topic="food"]').getAttribute('data-in-deck'));
  ok(foodAfter === nWords, `the topic card counts the words in the deck (${foodBefore} → ${foodAfter})`);

  // ── A full practice round, every answer right ──
  await p.locator('[data-testid="topic-card"][data-topic="food"]').click(); await p.waitForTimeout(600);
  await p.getByTestId('wb-start').click(); await p.waitForTimeout(500);
  ok(await p.locator('[data-testid="wordbank"][data-view="practice"]').count() === 1, '"Practise these words" starts the practice');
  ok((await p.getByTestId('wb-progress').innerText()).trim() === '1/10', `progress shows 1/10 (${await p.getByTestId('wb-progress').innerText()})`);
  const shot = new Set(); const small = new Set(); const hidden = new Set(); let scrolled = '';
  const look = async (kind) => {
    if (!(await noScroll(p))) scrolled = scrolled || kind;
    for (const s of await smallButtons(p)) small.add(`${kind} ${s}`);
  };
  const round1 = await playSet(p, {
    before: async (n, kind) => {
      await look(kind);
      if (!shot.has(kind) && ['pic-word', 'spell', 'match', 'type'].includes(kind)) { shot.add(kind); await p.screenshot({ path: path.join(OUT, `wordbank-${kind}.png`), fullPage: true }); }
    },
    each: async (n, r) => {
      await look(r.kind);
      // The feedback comes into view: Continue is on screen, not hidden under the tab bar.
      await p.waitForTimeout(500);
      const hit = await p.evaluate(() => { const c = document.querySelector('[data-testid="wb-continue"]').getBoundingClientRect(); const el = document.elementFromPoint(c.x + c.width / 2, c.y + c.height / 2); return !!(el && el.closest('[data-testid="wb-continue"]')) && c.bottom <= innerHeight; });
      if (!hit) hidden.add(r.kind);
    },
  });
  ok(round1.results.every((r) => r.right), `every right answer is marked right (${round1.kinds.join(', ')})`);
  ok(RECOGNITION.includes(round1.kinds[0]), `the set starts with recognition (${round1.kinds[0]})`);
  const firstProd = round1.kinds.findIndex((k) => k === 'spell' || k === 'type');
  ok(firstProd >= 3, `spelling and typing come after recognition (first at question ${firstProd + 1})`);
  const kindsSeen = new Set(round1.kinds);
  ok(['pic-word', 'word-pic', 'listen-pic', 'gender', 'spell', 'match', 'type'].every((k) => kindsSeen.has(k)), `all seven kinds come up in a set of ten (${[...kindsSeen].join(', ')})`);
  ok(round1.checks.options === true, 'choice questions have four options, one marked right');
  ok(round1.checks.gender === 'el,la', `the el / la question offers el and la (${round1.checks.gender})`);
  ok(round1.checks.listen && round1.checks.listen.auto, 'the listening question says the word in Spanish by itself');
  ok(round1.checks.listen && round1.checks.listen.replay && round1.checks.listen.slow, `Replay says it again and Slow says it slowly (${JSON.stringify(round1.checks.listen)})`);
  ok(round1.checks.undo === true, 'Back takes the last letter tile off again');
  ok(!scrolled, `practice: no sideways scroll at 390px${scrolled ? ' (on ' + scrolled + ')' : ''}`);
  ok(hidden.size === 0, `after each answer, Continue is in view and not under the tab bar${hidden.size ? ' (hidden on ' + [...hidden].join(', ') + ')' : ''}`);
  ok(small.size === 0, `practice buttons are 44px or taller${small.size ? ': ' + [...small].slice(0, 6).join(' | ') : ''}`);
  const done = p.getByTestId('wb-done');
  const score = await done.getAttribute('data-score'); const total = await done.getAttribute('data-total');
  ok(score === '10' && total === '10' && /10 of 10 right/.test(await done.innerText()), `the end screen shows the score (${score} of ${total})`);
  ok(await p.getByTestId('wb-again-words').count() === 0, 'nothing to look at again after a clean set');
  await p.screenshot({ path: path.join(OUT, 'wordbank-done.png'), fullPage: true });

  // ── Wrong answers: the right word in the feedback, and the words to look at again ──
  await p.getByTestId('wb-again').click(); await p.waitForTimeout(500);
  const wrongNotes = []; let typedWrong = null;
  const round2 = await playSet(p, { plan: (n, kind) => n === 0 || kind === 'type', each: async (n, r) => {
    if (n === 0) {
      const expected = r.kind === 'pic-word' ? r.ans : WORD[r.ans];
      wrongNotes.push(expected);
      ok(!r.right && /Not quite/.test(r.text) && r.text.includes(expected), `a wrong ${r.kind} answer shows "Not quite" and the right word "${expected}"`);
      ok(/You chose/.test(r.text), 'it also says what was chosen');
      await p.waitForTimeout(400);
      await p.screenshot({ path: path.join(OUT, 'wordbank-wrong.png'), fullPage: true });
    } else if (r.kind === 'type' && !typedWrong) {
      typedWrong = r;
      ok(!r.right && /Not quite/.test(r.text) && r.text.includes(r.ans) && /You wrote: zzzz/.test(r.text), `a wrong typed answer shows the right word "${r.ans}" and what was written`);
      wrongNotes.push(r.ans);
    }
  } });
  const nWrong = round2.results.filter((r) => !r.right).length;
  const done2 = p.getByTestId('wb-done');
  ok(nWrong >= 1 && Number(await done2.getAttribute('data-score')) === round2.results.length - nWrong, `the score counts the wrong answers (${await done2.getAttribute('data-score')} of ${await done2.getAttribute('data-total')})`);
  const againText = await p.getByTestId('wb-again-words').innerText().catch(() => '');
  const againPics = await p.locator('[data-testid="wb-again-words"] [role="img"]').count();
  ok(againPics >= 1 && wrongNotes.every((w) => againText.includes(w)), `the end screen lists the words to look at again, with pictures (${againText.replace(/\n+/g, ' · ')})`);
  await p.screenshot({ path: path.join(OUT, 'wordbank-done-wrong.png'), fullPage: true });
  await p.getByTestId('wb-done-add').click(); await p.waitForTimeout(300);
  ok(/already in your memory deck/.test(await p.getByTestId('wb-added').innerText()), '"Add to my memory deck" on the end screen works too');
  await p.getByTestId('wb-topics').click(); await p.waitForTimeout(600);
  ok(await p.locator('[data-testid="wordbank"][data-view="list"]').count() === 1, '"Back to topics" goes back to the list');

  // ── Read aloud, less typing and shorter sets (learning support) ──
  await p.goto(BASE + '#/settings'); await p.waitForTimeout(1000);
  await p.getByTestId('support-open').click(); await p.waitForTimeout(300);
  for (const k of ['readAloud', 'lessTyping', 'shortSets']) await p.getByTestId('support-' + k).check();
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.goto(BASE + '#/words/animals'); await p.waitForTimeout(800);
  await p.getByTestId('wb-start').click(); await p.waitForTimeout(500);
  ok((await p.getByTestId('wb-progress').innerText()).trim() === '1/8', `shorter sets: 8 questions (${await p.getByTestId('wb-progress').innerText()})`);
  await clearSpoken(p); await p.getByTestId('read-aloud').first().click(); await p.waitForTimeout(900);
  const read = await spoken(p);
  ok(read.some((s) => s.lang === 'en-GB'), `Read aloud reads the instruction in English (${read.map((s) => `${s.lang}: ${s.text}`).join(' | ').slice(0, 120)})`);
  const firstKind = await p.getByTestId('wb-question').getAttribute('data-kind');
  if (firstKind === 'pic-word' || firstKind === 'word-pic') ok(read.some((s) => /^es/.test(s.lang)), 'and the Spanish words in Spanish');
  const round3 = await playSet(p);
  ok(round3.kinds.length === 8 && !round3.kinds.includes('type') && round3.results.every((r) => r.right), `less typing: no typing questions (${round3.kinds.join(', ')})`);
  await p.goto(BASE + '#/settings'); await p.waitForTimeout(1000);
  await p.getByTestId('support-open').click(); await p.waitForTimeout(300);
  for (const k of ['readAloud', 'lessTyping', 'shortSets']) await p.getByTestId('support-' + k).uncheck();
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);

  // ── Memoria: a way in, and a word card's picture in both phases ──
  await p.goto(BASE + '#/review'); await p.waitForTimeout(1000);
  ok(await p.getByTestId('wordbank-link').count() === 1, 'Memoria has a "Picture word bank" card');
  ok(await noScroll(p), 'Memoria: no sideways scroll at 390px');
  await p.getByTestId('wordbank-link').click(); await p.waitForTimeout(600);
  ok(/#\/words$/.test(p.url()), 'it opens the picture word bank');
  // The Food basics pack (el pan, la leche...) shares words with the Food topic, which now have pictures.
  await p.goto(BASE + '#/review?pack=a1-comida'); await p.waitForTimeout(1000);
  let learnPic = null, askPic = null;
  for (let n = 0; n < 12 && !(learnPic && askPic); n++) {
    const pic = p.getByTestId('review-pic');
    const testMe = p.getByRole('button', { name: /test me/ });
    if (await testMe.count()) {
      if (await pic.count() && !learnPic) { learnPic = { pic: await pic.innerText(), role: await pic.getAttribute('role'), label: await pic.getAttribute('aria-label') }; await p.screenshot({ path: path.join(OUT, 'wordbank-memoria.png'), fullPage: true }); }
      await testMe.click(); await p.waitForTimeout(300);
    }
    const input = p.getByLabel('Your answer', { exact: true });
    if (!(await input.count())) break;
    if (await pic.count() && !askPic) askPic = { pic: await pic.innerText(), role: await pic.getAttribute('role'), label: await pic.getAttribute('aria-label') };
    await input.fill('x'); await p.getByRole('button', { name: /^Check$/ }).click(); await p.waitForTimeout(250);
    const next = p.getByRole('button', { name: /^Next/ }); if (await next.count()) { await next.click(); await p.waitForTimeout(300); } else break;
  }
  const good = (x) => x && x.pic.trim() && x.role === 'img' && /^the /.test(x.label || '');
  ok(good(learnPic) || good(askPic), `a word card in Memoria shows its picture, named in English (${JSON.stringify(learnPic || askPic)})`);
  if (learnPic) ok(good(askPic), 'the picture shows when learning a new word and again when asked for it');

  // ── Dina's useful phrases under the clothes pictures ──
  await p.goto(BASE + '#/words/clothes'); await p.waitForTimeout(900);
  const phr = await p.getByTestId('wb-phrases').innerText().catch(() => '');
  ok(/Frases útiles/.test(phr) && /¿Qué talla usas\?/.test(phr) && await p.getByTestId('wb-phrase').count() === 4, 'the clothes topic shows Dina\'s four useful phrases');
  await p.getByTestId('wb-phrases').screenshot({ path: OUT + '/wb-phrases.png' });

  // ── The More menu lists the word bank ──
  await p.goto(BASE + '#/world'); await p.waitForTimeout(800);
  await p.getByTestId('tab-more').click(); await p.waitForTimeout(400);
  ok(/Picture words|Palabras/.test(await p.getByTestId('more-menu').innerText()), 'the More menu lists "Picture words"');

  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`);
  await b.close();
})().catch((e) => { console.error(e); process.exitCode = 1; process.exit(); });
