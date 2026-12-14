// Notifications in the corner: Dina moves Sam's lesson and asks him to answer. Sam sees a banner and the bell, opens
// the panel, sees what it was and what it is now, writes to Dina, then accepts. Dina's panel shows his message (she
// replies from it) and that he accepted. Needs a demo build served on :4173. Usage: node scripts/notifications-e2e.cjs <outDir>
const path = require('path'); const { execSync } = require('child_process');
const { chromium } = require(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
const BASE = 'http://localhost:4173/'; const OUT = process.argv[2] || '.';
const ok = (c, l) => { console.log(c ? '✓' : '✗', l); if (!c) process.exitCode = 1; };

(async () => {
  const b = await chromium.launch(); const errors = [];
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(String(e)));
  const as = async (who) => { await p.goto(BASE + '#/demo'); await p.waitForTimeout(900); await p.getByTestId('demo-' + who).click(); await p.waitForTimeout(1500); };

  // Dina moves one of Sam's lessons by a day and asks him to answer.
  await as('dina');
  await p.goto(BASE + '#/teach'); await p.waitForTimeout(1500);
  await p.getByTestId('lesson-row').filter({ hasText: /Sam/ }).first().click(); await p.waitForTimeout(600);
  await p.getByRole('button', { name: /Edit · reschedule/ }).last().click(); await p.waitForTimeout(700);
  const d = await p.locator('#bk-date').inputValue();
  const next = new Date(`${d}T12:00:00Z`); next.setUTCDate(next.getUTCDate() + 1);
  await p.locator('#bk-date').fill(next.toISOString().slice(0, 10)); await p.waitForTimeout(300);
  await p.getByRole('button', { name: /Reschedule lesson/ }).click(); await p.waitForTimeout(1200);

  // Sam: a banner on every page and the bell with a count.
  await as('sam');
  await p.goto(BASE + '#/student'); await p.waitForTimeout(1500);
  ok(await p.getByTestId('change-banner').count() === 1 && /Dina has changed a lesson\. Please answer/.test(await p.getByTestId('change-banner').innerText()), 'a banner says Dina changed a lesson and asks Sam to answer');
  await p.goto(BASE + '#/verbs'); await p.waitForTimeout(1200);
  ok(await p.getByTestId('change-banner').count() === 1, 'the banner is there on other pages too');
  ok(Number(await p.getByTestId('bell-dot').innerText()) >= 2, 'the bell in the corner shows a count');
  await p.getByTestId('change-banner').click(); await p.waitForTimeout(1200);
  const panel = p.getByTestId('notifications');
  ok(await panel.count() === 1, 'the banner opens the notifications panel');
  const card = p.getByTestId('notif-change');
  ok(await card.count() === 1 && /Dina has moved your lesson/.test(await card.innerText()), 'the change is first, under “Needs your answer”');
  const wn = await p.getByTestId('notif-was-now').innerText();
  ok(/was/i.test(wn) && /now/i.test(wn) && await p.getByTestId('notif-now').count() === 1, `it shows what it was and what it is now (${wn.replace(/\s+/g, ' ')})`);
  await p.screenshot({ path: path.join(OUT, 'notif-0-panel.png') });
  ok(await p.getByTestId('notif-accept').evaluate((b) => { const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }), 'the panel is really on screen (Accept can be tapped)');
  ok(await p.getByTestId('notif-accept').count() === 1 && await p.getByTestId('notif-decline').count() === 1 && await p.getByTestId('notif-write').count() === 1, 'Accept, I can’t make it and Write to Dina are all there');
  const panelText = await panel.innerText();
  ok(!/Lesson moved/.test(panelText) && (panelText.match(/moved your lesson/g) ?? []).length === 1, 'the move is shown once, not again under “What’s changed”');
  ok(!/Open the app/.test(panelText), 'nothing in the panel says “Open the app”');
  await p.screenshot({ path: path.join(OUT, 'notif-1-sam.png') });
  await p.getByTestId('notif-write').click();
  await p.getByTestId('notif-text').fill('Thursday is fine, but could we start 30 minutes later?');
  await p.getByTestId('notif-write-send').click(); await p.waitForTimeout(1200);
  ok(await p.getByTestId('notif-change').count() === 1, 'after writing, the change still waits for an answer');
  await p.getByTestId('notif-accept').click(); await p.waitForTimeout(1200);
  ok(await p.getByTestId('notif-change').count() === 0, 'accepting takes it off the list');
  await p.keyboard.press('Escape'); await p.waitForTimeout(1200);
  ok(await p.getByTestId('change-banner').count() === 0, 'the banner has gone');
  ok(await p.getByTestId('bell-dot').count() === 0, 'and so has the count on the bell');

  // Dina, on a computer: the bell in the corner, Sam's message (she replies from the panel) and his answer.
  await as('dina');
  await p.setViewportSize({ width: 1280, height: 900 });
  await p.goto(BASE + '#/teach'); await p.waitForTimeout(1500);
  ok(await p.getByTestId('bell-corner').isVisible(), 'on a computer the bell sits in the top corner');
  ok(Number(await p.getByTestId('bell-corner-dot').innerText()) >= 2, 'Dina’s bell shows a count');
  await p.getByTestId('bell-corner').click(); await p.waitForTimeout(1200);
  ok(/30 minutes later/.test(await p.getByTestId('notif-messages').innerText()), 'Sam’s message is in her panel');
  ok(/Sam accepted the new time/.test(await p.getByTestId('notif-changes').innerText()), 'and so is “Sam accepted the new time”');
  await p.screenshot({ path: path.join(OUT, 'notif-2-dina.png') });
  await p.getByTestId('notif-reply').first().click();
  await p.getByTestId('notif-reply-text').fill('Yes, 18:30 works. See you then!');
  await p.getByTestId('notif-reply-send').click(); await p.waitForTimeout(1000);
  await p.keyboard.press('Escape'); await p.waitForTimeout(1200);
  ok(await p.getByTestId('bell-corner-dot').count() === 0, 'closing the panel clears Dina’s count');

  // Sam gets the reply in his panel.
  await as('sam');
  await p.goto(BASE + '#/student'); await p.waitForTimeout(1500);
  await p.getByTestId('bell-corner').click(); await p.waitForTimeout(1200);
  ok(/18:30 works/.test(await p.getByTestId('notif-messages').innerText()), 'Sam sees Dina’s reply in his panel');

  ok(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  await b.close();
})();
