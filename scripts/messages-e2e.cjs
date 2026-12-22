// Messages and updates: Dina moves Sam's lesson and asks him to accept or decline; Sam sees the red dot, the change in
// Updates and the message, declines with a note; Dina sees her red dot and his answer, and they write to each other.
// Needs a demo build served on :4173. Usage: node scripts/messages-e2e.cjs <outDir>
const path = require('path'); const { execSync } = require('child_process');
const { chromium } = require(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
const BASE = 'http://localhost:4173/'; const OUT = process.argv[2] || '.';
const ok = (c, l) => { console.log(c ? '✓' : '✗', l); if (!c) process.exitCode = 1; };

(async () => {
  const b = await chromium.launch(); const errors = [];
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(String(e)));
  const as = async (who) => { await p.goto(BASE + '#/demo'); await p.waitForTimeout(900); await p.getByTestId('demo-' + who).click(); await p.waitForTimeout(1500); };

  // Dina opens one of Sam's lessons and moves it by a day.
  await as('dina');
  await p.goto(BASE + '#/teach'); await p.waitForTimeout(1500);
  ok(await p.getByTestId('bell').count() === 1, 'Dina has a bell at the top');
  const row = p.getByTestId('lesson-row').filter({ hasText: /Sam/ }).first();
  ok(await row.count() === 1, 'one of Sam’s coming lessons is listed');
  await row.click(); await p.waitForTimeout(600);
  await p.getByRole('button', { name: /Edit · reschedule/ }).last().click(); await p.waitForTimeout(700);
  const box = p.getByTestId('tell-student');
  ok(await box.count() === 1, 'the lesson form offers to send Sam a message');
  ok((await p.getByTestId('tell-text').inputValue()) === '', 'no message is written while nothing has changed');
  const d = await p.locator('#bk-date').inputValue();
  const next = new Date(`${d}T12:00:00Z`); next.setUTCDate(next.getUTCDate() + 1);
  await p.locator('#bk-date').fill(next.toISOString().slice(0, 10)); await p.waitForTimeout(300);
  const text = await p.getByTestId('tell-text').inputValue();
  ok(/^Hi Sam, I’ve moved our lesson from .+ to .+ \(.+ time\)\. Does the new time work for you\?$/.test(text), `a message is written for the move (“${text.slice(0, 60)}…”)`);
  ok(await p.getByTestId('tell-ask').isChecked(), 'asking Sam to accept or decline is ticked');
  await p.screenshot({ path: path.join(OUT, 'messages-1-move.png') });
  await p.getByRole('button', { name: /Reschedule lesson/ }).click(); await p.waitForTimeout(1200);

  // Sam: a red dot, the change in Updates, and the question in Messages.
  await as('sam');
  await p.goto(BASE + '#/student'); await p.waitForTimeout(1500);
  const dot = p.getByTestId('bell-dot');
  ok(await dot.count() === 1 && Number(await dot.innerText()) >= 2, `Sam sees a red dot (${await dot.count() ? await dot.innerText() : 'none'})`);
  await p.getByTestId('bell').click(); await p.waitForTimeout(1200);
  await p.getByTestId('notif-all').click(); await p.waitForTimeout(1200);
  ok(await p.getByTestId('inbox').count() === 1, 'the bell’s panel leads to Messages');
  ok(await p.getByTestId('lesson-change').count() === 1 && /Lesson moved/.test(await p.getByTestId('lesson-change').innerText()), 'the message shows the lesson moved, old and new time');
  ok(await p.getByTestId('change-ask').count() === 1, 'Sam is asked to accept or decline');
  await p.screenshot({ path: path.join(OUT, 'messages-2-sam.png') });
  await p.getByTestId('inbox-tab-updates').click(); await p.waitForTimeout(1200);
  const ups = await p.getByTestId('update').allInnerTexts();
  ok(ups.some((u) => /Lesson moved/.test(u)), 'Updates lists the moved lesson');
  await p.waitForTimeout(800);
  ok(await p.getByTestId('inbox-dot-updates').count() === 0, 'opening Updates clears its dot');
  await p.getByTestId('inbox-tab-messages').click(); await p.waitForTimeout(1000);
  await p.getByPlaceholder('A note for Dina (optional)').fill('I work on that day, sorry.');
  await p.getByTestId('change-decline').click(); await p.waitForTimeout(1200);
  ok(/You said you can’t make it/.test(await p.getByTestId('change-answer').innerText()), 'Sam’s answer shows in the conversation');
  ok(await p.getByTestId('bell-dot').count() === 0, 'Sam’s red dot has gone');
  await p.getByTestId('message-text').fill('Could we do Friday instead?'); await p.getByTestId('message-send').click(); await p.waitForTimeout(900);
  ok((await p.getByTestId('message').allInnerTexts()).some((t) => /Friday instead/.test(t)), 'Sam writes to Dina');

  // Dina: her red dot, Sam's answer in Updates, and his message.
  await as('dina');
  await p.goto(BASE + '#/teach'); await p.waitForTimeout(1500);
  ok(await p.getByTestId('bell-dot').count() === 1, 'Dina sees a red dot');
  await p.goto(BASE + '#/inbox?tab=updates'); await p.waitForTimeout(1200);
  const dUps = await p.getByTestId('update').allInnerTexts();
  ok(dUps.some((u) => /Sam can’t make the new time/.test(u) && /I work on that day/.test(u)), 'Dina is told Sam can’t make it, with his note');
  await p.getByTestId('inbox-tab-messages').click(); await p.waitForTimeout(1000);
  const conv = p.getByTestId('conversation').filter({ hasText: 'Sam' });
  ok(/Friday instead/.test(await conv.innerText()) && await conv.locator('[aria-label$="new"]').count() === 1, 'Sam’s conversation is at the top with an unread count');
  await conv.click(); await p.waitForTimeout(1200);
  ok(/Sam can’t make the change/.test(await p.getByTestId('change-answer').innerText()), 'Dina sees Sam declined');
  // Like Word: type, choose "Friday", tap Bold and red, then send. The message shows formatted, with no codes.
  await p.getByTestId('message-text').click(); await p.keyboard.type('Friday at 6 works. I’ll move it.');
  await p.getByTestId('message-text').evaluate((root) => { const n = root.firstChild; const r = document.createRange(); r.setStart(n, 0); r.setEnd(n, 6); getSelection().removeAllRanges(); getSelection().addRange(r); });
  await p.getByTestId('message-text-bold').click(); await p.getByTestId('message-text-colour-red').click(); await p.waitForTimeout(300);
  ok(await p.getByTestId('message-text').getAttribute('data-value') === '{{red|{{b|Friday}}}} at 6 works. I’ll move it.', 'Bold and a colour format the chosen word in a message');
  await p.getByTestId('message-text-editor').screenshot({ path: path.join(OUT, 'messages-format.png') });
  await p.getByTestId('message-send').click(); await p.waitForTimeout(900);
  const sent = p.getByTestId('messages').locator('li').last();
  const look = await sent.locator('[data-colour="red"]').evaluate((e) => [e.textContent, getComputedStyle(e).fontWeight]).catch(() => null);
  ok(look && look[0] === 'Friday' && Number(look[1]) >= 700 && !/[{}]/.test(await sent.innerText()), `the sent message shows "Friday" bold and red, with no codes (${look})`);
  ok((await p.getByTestId('message-text').innerText()).trim() === '', 'the box is empty again after sending');
  ok(await p.getByTestId('bell-dot').count() === 0, 'reading it clears Dina’s red dot');
  await p.screenshot({ path: path.join(OUT, 'messages-3-dina.png') });

  // Desktop: the Messages item in the side rail.
  await p.setViewportSize({ width: 1280, height: 860 }); await p.waitForTimeout(500);
  ok(await p.locator('aside nav button', { hasText: 'Messages' }).count() === 1, 'Messages is in the side menu on a computer');

  ok(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  await b.close();
})();
