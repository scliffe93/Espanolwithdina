// Learning support: a learner switches on reading, spelling and timing help in Settings, and the practice changes.
// Then the teacher switches support on for a student and ticks reminders that show on her lesson notes.
// Speech is stubbed so the test can see what is read aloud. Needs a demo build served on :4173.
// Usage: node scripts/support-e2e.cjs <outDir>
const path = require('path'); const { execSync } = require('child_process');
const { chromium } = require(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
const BASE = 'http://localhost:4173/'; const OUT = process.argv[2] || '.';
const ok = (c, l) => { console.log(c ? '✓' : '✗', l); if (!c) process.exitCode = 1; };
const stub = () => {
  window.__spoken = [];
  const s = window.speechSynthesis; if (!s) return;
  s.getVoices = () => [];
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  s.speak = (u) => { if (u.text.trim()) window.__spoken.push({ text: u.text, lang: u.lang }); setTimeout(() => { u.onstart && u.onstart(); setTimeout(() => u.onend && u.onend(), 20); }, 5); };
};
async function answer(p) {
  // One exercise, answered any old way; returns its kind.
  const input = p.getByLabel('Your answer', { exact: true });
  if (await input.count()) { await input.fill('x'); await p.getByRole('button', { name: /^(Check|Comprobar)$/ }).click(); return 'type'; }
  if (await p.getByText('Tap the words in order.').count()) {
    for (let k = 0; k < 20; k++) { const t = p.locator('.mt-3.flex.flex-wrap button:not(.invisible):not([disabled])'); if (!(await t.count())) break; await t.first().click(); }
    await p.getByRole('button', { name: /^(Check|Comprobar)$/ }).click(); return 'build';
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
    return 'match';
  }
  await p.locator('.grid.sm\\:grid-cols-2 button:not([disabled])').first().click(); return 'options';
}

async function demo(b, who) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const p = await ctx.newPage(); await p.addInitScript(stub);
  await p.goto(BASE + '#/demo'); await p.waitForTimeout(900); await p.getByTestId('demo-' + who).click(); await p.waitForTimeout(1500);
  return p;
}
(async () => {
  const b = await chromium.launch(); const errors = [];
  const p = await demo(b, 'sam'); p.on('pageerror', (e) => errors.push(String(e)));

  // Settings: one line, opening the choices.
  await p.goto(BASE + '#/settings'); await p.waitForTimeout(1200);
  const card = p.getByTestId('support-card');
  ok(await card.count() === 1 && /Read aloud, easier reading/.test(await card.innerText()), 'Settings has a "Reading and learning support" line');
  await p.getByTestId('support-open').click(); await p.waitForTimeout(400);
  for (const k of ['readAloud', 'easyRead', 'kindSpelling', 'shortSets', 'moreTime']) await p.getByTestId('support-' + k).check();
  await p.getByTestId('support-tint-blue').click(); await p.waitForTimeout(900);
  const html = await p.evaluate(() => ({ ...document.documentElement.dataset, size: getComputedStyle(document.documentElement).fontSize, bg: getComputedStyle(document.body).backgroundColor }));
  ok(html.easyRead === 'on' && html.size === '18px', `easier reading makes the text bigger (${html.size})`);
  ok(html.tint === 'blue' && html.bg === 'rgb(227, 238, 249)', `the page colour changes (${html.bg})`);
  const shades = await p.evaluate(() => {
    const main = document.querySelector('main') || document.body;
    const coloured = document.createElement('div'); coloured.className = 'card bg-azul'; main.appendChild(coloured);
    const plain = document.createElement('div'); plain.className = 'card'; main.appendChild(plain);
    const ref = document.createElement('div'); ref.className = 'bg-azul'; main.appendChild(ref);
    const out = { shell: getComputedStyle(document.querySelector('.overflow-x-clip.bg-cream')).backgroundColor, coloured: getComputedStyle(coloured).backgroundColor, azul: getComputedStyle(ref).backgroundColor, plain: getComputedStyle(plain).backgroundColor };
    coloured.remove(); plain.remove(); ref.remove(); return out;
  });
  ok(shades.shell === 'rgb(227, 238, 249)', `the app frame takes the page colour too (${shades.shell})`);
  ok(shades.coloured === shades.azul && shades.plain !== 'rgba(255, 255, 255, 0.85)', `white cards take a shade of it and coloured cards keep their colour (${shades.plain}; ${shades.coloured})`);
  await p.evaluate(() => { window.__spoken = []; });
  await p.locator('[role="dialog"]').getByTestId('read-aloud').click(); await p.waitForTimeout(600);
  let spoken = await p.evaluate(() => window.__spoken);
  ok(spoken.some((s) => /Hola, me llamo Dina/.test(s.text) && /^es/.test(s.lang)) && spoken.some((s) => /Hello, my name/.test(s.text) && s.lang === 'en-GB'), 'the "Try it" line reads Spanish in Spanish and English in English');
  await p.screenshot({ path: OUT + '/support-settings.png' });
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  ok(/On: read aloud, easier reading, kind spelling, shorter sets, more time, page colour/.test(await card.innerText()), 'the line says what is on');

  // The reading pen: select text and a Read aloud button appears under it.
  await p.evaluate(() => { const el = [...document.querySelectorAll('main p')].find((x) => x.innerText.length > 30); el.scrollIntoView({ block: 'center' }); const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
  await p.waitForTimeout(600);
  ok(await p.getByTestId('reading-pen').count() === 1, 'selecting text shows the reading pen');
  await p.evaluate(() => { window.__spoken = []; }); await p.getByTestId('reading-pen').click(); await p.waitForTimeout(500);
  ok((await p.evaluate(() => window.__spoken.length)) >= 1, 'the reading pen reads the selected text');
  const moved = await p.evaluate(async () => {
    const pen = () => document.querySelector('[data-testid="reading-pen"]');
    const top = pen()?.getBoundingClientRect().top; const y = scrollY;
    window.scrollBy(0, 80); await new Promise((r) => setTimeout(r, 300));
    return { scrolled: scrollY !== y, before: top, after: pen() ? pen().getBoundingClientRect().top : null };
  });
  ok(!moved.scrolled || moved.after === null || Math.abs(moved.before - moved.after) > 40, `the reading pen follows the text when the page scrolls (${moved.before} → ${moved.after})`);
  await p.evaluate(() => getSelection().removeAllRanges());
  await p.evaluate(() => { const i = document.createElement('input'); i.id = 'pen-probe'; i.value = 'hola, ¿qué tal estás hoy?'; (document.querySelector('main') || document.body).prepend(i); i.focus(); i.select(); });
  await p.waitForTimeout(600);
  ok(await p.getByTestId('reading-pen').count() === 0, 'selecting text in a box being typed in does not show the reading pen');
  await p.evaluate(() => { document.getElementById('pen-probe').remove(); getSelection().removeAllRanges(); });

  // Verb practice: shorter sets, a Read aloud button on each question, and kind spelling.
  await p.goto(BASE + '#/verbs'); await p.waitForTimeout(1200);
  ok(/Eight mixed questions/.test(await p.getByTestId('way-session').innerText()), 'the verb gym says sets are eight questions');
  await p.goto(BASE + '#/world'); await p.waitForTimeout(300); await p.goto(BASE + '#/verbs?start=1'); await p.waitForTimeout(1500);
  const total = Number((await p.locator('span.tabular-nums').first().innerText()).split('/')[1]);
  ok(total >= 8 && total <= 11, `a set has 8 questions plus the growing sentence (${total})`);
  await p.evaluate(() => { window.__spoken = []; });
  await p.getByTestId('read-aloud').first().click(); await p.waitForTimeout(700);
  spoken = await p.evaluate(() => window.__spoken);
  ok(spoken.length >= 1 && spoken.some((s) => s.lang === 'en-GB'), `Read aloud reads the question (${spoken.map((s) => s.text).join(' | ').slice(0, 90)})`);
  // Find a typed question with a long enough answer, and slip one letter.
  let slipped = false;
  for (let k = 0; k < 14 && !slipped; k++) {
    const input = p.locator('input[aria-label="Your answer"][data-answer]');
    if (await input.count()) {
      const ans = await input.getAttribute('data-answer');
      if (ans && ans.replace(/\s/g, '').length >= 6 && !/\s/.test(ans)) {
        const typo = ans.slice(0, 3) + ans[2] + ans.slice(3); // one letter doubled
        await input.fill(typo); await p.getByRole('button', { name: /^(Check|Comprobar)$/ }).click(); await p.waitForTimeout(500);
        const st = await p.locator('[role="status"]').last().innerText();
        ok(/Right — check the spelling/.test(st) && await p.getByTestId('spelling-diff').count() === 1, `a slip ("${typo}" for "${ans}") counts as right, with the right spelling shown`);
        await p.screenshot({ path: OUT + '/support-spelling.png' });
        slipped = true; break;
      }
    }
    await answer(p);
    await p.waitForTimeout(400);
    const c = p.getByRole('button', { name: /Continu(e|ar)/ }); if (await c.count()) { await c.click(); await p.waitForTimeout(350); } else break;
  }
  ok(slipped, 'a typed question came up to test kind spelling');

  // Check the endings: an answer wrong only at the end gets one more look, and verb answers show their ending.
  await p.goto(BASE + '#/settings'); await p.waitForTimeout(1000); await p.getByTestId('support-open').click(); await p.waitForTimeout(300);
  await p.getByTestId('support-endings').check(); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.evaluate(() => sessionStorage.removeItem('lwd-verb-session'));
  await p.goto(BASE + '#/world'); await p.waitForTimeout(250); await p.goto(BASE + '#/verbs?start=1'); await p.waitForTimeout(1500);
  let nudged = false, colouredOptions = false, sawOptions = false;
  for (let k = 0; k < 16; k++) {
    // Stop at the end of the set: the done screen has no question to answer.
    if (!(await p.evaluate(() => sessionStorage.getItem('lwd-verb-session')))) break;
    const input = p.locator('input[aria-label="Your answer"][data-answer]');
    if (!nudged && await input.count()) {
      const ans = await input.getAttribute('data-answer');
      if (ans && ans.length >= 6 && !/\s/.test(ans)) {
        await input.fill(ans.slice(0, -1)); await p.getByRole('button', { name: /^(Check|Comprobar)$/ }).click(); await p.waitForTimeout(400);
        const held = await p.getByTestId('ending-nudge').isVisible() && !(await p.getByRole('button', { name: /Continu(e|ar)/ }).count());
        ok(held, `"${ans.slice(0, -1)}" for "${ans}" is held back with a nudge to look at the end, not marked`);
        const caret = await input.evaluate((el) => document.activeElement === el && el.selectionStart === el.value.length);
        ok(caret, 'the cursor waits at the end of the word');
        await input.fill(ans); await p.getByRole('button', { name: /^(Check|Comprobar)$/ }).click(); await p.waitForTimeout(500);
        const st = await p.locator('[role="status"]').last().innerText();
        ok(/with a hint/.test(st), `the second look counts as right with a hint (${st.split('\n')[0]})`);
        ok(await p.getByTestId('ending-answer').locator('[data-testid="form-ending"]').count() === 1, 'the right form is shown with its ending marked');
        await p.screenshot({ path: OUT + '/support-endings.png' });
        nudged = true;
      }
    }
    const opts = p.locator('.grid.sm\\:grid-cols-2 button:not([disabled])');
    const kind = await p.evaluate(() => { const v = JSON.parse(sessionStorage.getItem('lwd-verb-session') || 'null'); return v && v.queue[v.i] ? v.queue[v.i].kind : ''; });
    if (['choice', 'listen', 'fix'].includes(kind) && await opts.count()) {
      sawOptions = true;
      if (await opts.locator('[data-testid="form-ending"]').count()) colouredOptions = true;
    }
    if (!(await p.getByRole('button', { name: /Continu(e|ar)/ }).count())) await answer(p);
    await p.waitForTimeout(400);
    const c = p.getByRole('button', { name: /Continu(e|ar)/ }); if (await c.count()) { await c.click(); await p.waitForTimeout(350); } else break;
  }
  ok(nudged, 'a typed question came up to test the endings check');
  if (sawOptions) ok(colouredOptions, 'choices between forms show their endings marked');
  await p.goto(BASE + '#/settings'); await p.waitForTimeout(1000); await p.getByTestId('support-open').click(); await p.waitForTimeout(300);
  await p.getByTestId('support-endings').uncheck(); await p.keyboard.press('Escape'); await p.waitForTimeout(300);

  // More time: a game round lasts half as long again.
  const roundLength = async () => { await p.goto(BASE + '#/world'); await p.waitForTimeout(250); await p.goto(BASE + '#/game/type'); await p.waitForTimeout(900); await p.getByRole('button', { name: /Vamos/ }).click(); await p.waitForTimeout(3300); return Number(await p.locator('[role="progressbar"][aria-label="Time left"]').getAttribute('aria-valuemax')); };
  const longer = await roundLength();

  // Less typing: most questions become choosing and tapping.
  await p.goto(BASE + '#/settings'); await p.waitForTimeout(1000); await p.getByTestId('support-open').click(); await p.waitForTimeout(300);
  await p.getByTestId('support-lessTyping').check(); await p.getByTestId('support-shortSets').uncheck(); await p.getByTestId('support-moreTime').uncheck(); await p.keyboard.press('Escape');
  const usual = await roundLength();
  ok(usual > 0 && Math.abs(longer - usual * 1.5) <= 1, `"More time" makes a timed game last half as long again (${longer} s instead of ${usual} s)`);
  let typedCount = 0, extendCount = 0;
  for (let round = 0; round < 3; round++) {
    await p.goto(BASE + '#/world'); await p.waitForTimeout(250); await p.goto(BASE + '#/verbs?start=1'); await p.waitForTimeout(1200);
    const queue = await p.evaluate(() => JSON.parse(sessionStorage.getItem('lwd-verb-session') || '{"queue":[]}').queue.map((q) => q.kind));
    typedCount = Math.max(typedCount, queue.filter((k) => k === 'type').length);
    extendCount = Math.max(extendCount, queue.filter((k) => k === 'extend').length);
  }
  ok(typedCount <= 2, `with "Less typing" a set has at most two typed forms (${typedCount})`);
  ok(extendCount <= 2, `with "Less typing" the growing sentence stops after two short steps (${extendCount})`);
  ok(errors.length === 0, `learner: no page errors${errors.length ? ': ' + errors[0] : ''}`);

  // The teacher switches support on for a student and ticks reminders.
  const d = await demo(b, 'dina'); const derr = []; d.on('pageerror', (e) => derr.push(String(e)));
  await d.goto(BASE + '#/teach/student/demo-sam'); await d.waitForTimeout(1500);
  const box = d.getByTestId('student-support');
  ok(await box.count() === 1, 'the student page has a "Learning support" line');
  await d.getByTestId('student-support-open').click(); await d.waitForTimeout(400);
  await d.getByTestId('support-readAloud').check(); await d.getByTestId('support-autoRead').check();
  await d.getByTestId('tip-warn').check(); await d.getByTestId('tip-materials').check();
  await d.screenshot({ path: OUT + '/support-teacher.png' });
  await d.getByTestId('student-support-save').click(); await d.waitForTimeout(900);
  ok(/On: read aloud, read questions out/.test(await box.innerText()) && /heads-up before asking/.test(await box.innerText()), 'saved: the student page shows what is on and the reminders');
  await d.goto(BASE + '#/teach'); await d.waitForTimeout(1500);
  const row = d.getByTestId('lesson-row').filter({ hasText: /Sam/ }).first();
  if (await row.count()) { await row.click(); await d.waitForTimeout(700); }
  const rem = d.getByTestId('support-reminders');
  ok(await rem.count() >= 1 && /heads-up before asking/.test(await rem.first().innerText()), 'the reminders show on her notes for the lesson');
  await d.screenshot({ path: OUT + '/support-lesson.png' });
  ok(derr.length === 0, `teacher: no page errors${derr.length ? ': ' + derr[0] : ''}`);
  await b.close();
})();
