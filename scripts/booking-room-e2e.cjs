// Every booked lesson has a lesson room: Dina opens Sam's booked lesson (nothing planned), lands on the whiteboard,
// writes notes, marks a word for the word bank, ends the lesson, and Sam finds the whiteboard and the words.
// Needs the demo build served on :4173. Usage: node scripts/booking-room-e2e.cjs <outDir>
const path = require('path'); const { execSync } = require('child_process');
const { chromium } = require(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
const BASE = 'http://localhost:4173/'; const OUT = process.argv[2];
const ok = (c, l) => { console.log(c ? '✓' : '✗', l); if (!c) process.exitCode = 1; };
// Chooses words in a Word-style text box (as a person would, by dragging over them).
const choose = (p, testid, words) => p.getByTestId(testid).evaluate((root, w) => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); const nodes = []; let all = '';
  for (let n = walker.nextNode(); n; n = walker.nextNode()) { nodes.push([n, all.length]); all += n.data; }
  const from = all.indexOf(w), to = from + w.length;
  const at = (k) => { for (let i = nodes.length - 1; i >= 0; i--) if (nodes[i][1] <= k) return [nodes[i][0], k - nodes[i][1]]; };
  const [a, ao] = at(from), [b, bo] = at(to);
  root.focus(); const rg = document.createRange(); rg.setStart(a, ao); rg.setEnd(b, bo); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(rg);
}, words);
const stored = (p) => p.getByTestId('board-type').getAttribute('data-value');
(async () => {
  const b = await chromium.launch(); const errors = [];
  const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage(); p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(BASE + '#/demo'); await p.waitForTimeout(1000);
  const reset = p.getByRole('button', { name: 'Reset demo data' }); if (await reset.isVisible().catch(() => false)) { await reset.click(); await p.getByRole('button', { name: 'Reset demo data' }).last().click(); await p.waitForTimeout(1500); }
  await p.getByTestId('demo-dina').click(); await p.waitForTimeout(1500);
  const openSams = async () => {
    await p.goto(BASE + '#/teach'); await p.waitForTimeout(1500);
    await p.getByText('Ordering & small talk at the café').first().click(); await p.waitForTimeout(500);
    await p.locator('[role=dialog]').getByTestId('booking-room').click(); await p.waitForURL(/#\/teach\/room\/lesson-bk-/, { timeout: 10000 }); await p.waitForTimeout(1500);
    return p.url().split('#/')[1];
  };
  const first = await openSams();
  ok(/^teach\/room\/lesson-bk-/.test(first), `the booked lesson opens its own lesson room (${first})`);
  ok(await p.getByTestId('whiteboard').isVisible() && await p.getByTestId('board-type').isVisible(), 'with nothing planned, it opens straight on the whiteboard');
  await p.getByTestId('board-type').click(); await p.keyboard.type('Hoy vamos a la playa'); await p.keyboard.press('Enter'); await p.keyboard.type('el sol = the sun');
  ok(!(await p.getByTestId('board-type').innerText()).includes('{{') && await stored(p) === 'Hoy vamos a la playa\nel sol = the sun', 'typing in the box (with a new line) puts the text on the board');
  // Accent keys: Dina could not type huésped or tamaño. Type them with the letter buttons.
  await p.getByTestId('board-type').evaluate((root) => { root.focus(); const r = document.createRange(); r.selectNodeContents(root); r.collapse(false); getSelection().removeAllRanges(); getSelection().addRange(r); });
  await p.keyboard.press('Enter'); await p.keyboard.type('hu');
  await p.getByTestId('board-type-key').filter({ hasText: /^é$/ }).click(); await p.keyboard.type('sped = guest, tama');
  await p.getByTestId('board-type-key').filter({ hasText: /^ñ$/ }).click(); await p.keyboard.type('o = size');
  ok((await stored(p)).endsWith('\nhuésped = guest, tamaño = size'), `the accent keys type é and ñ where the cursor is (${(await stored(p)).split('\n').pop()})`);
  await choose(p, 'board-type', 'la playa');
  await p.getByTestId('board-mark').click(); await p.waitForTimeout(800);
  ok((await stored(p)).includes('[[la playa]]'), 'Word bank marks the chosen words');
  ok(await p.locator('[data-testid="board-text"] [data-testid="board-marked"]').innerText() === 'la playa', 'the marked words show highlighted on the board, without the brackets');
  // Like Word: choose words, tap a colour or B / I / U. The box shows them formatted, with no codes.
  await choose(p, 'board-type', 'Hoy'); await p.getByTestId('board-type-colour-red').click(); await p.waitForTimeout(300);
  await choose(p, 'board-type', 'Hoy'); await p.getByTestId('board-type-bold').click(); await p.waitForTimeout(300);
  ok(await p.getByTestId('board-type-bold').getAttribute('aria-pressed') === 'true', 'with bold words chosen, the B button shows pressed');
  await choose(p, 'board-type', 'la playa'); await p.getByTestId('board-type-colour-blue').click(); await p.waitForTimeout(300);
  await choose(p, 'board-type', 'vamos'); await p.keyboard.press('Control+i'); await p.waitForTimeout(300);
  await choose(p, 'board-type', 'the sun'); await p.getByTestId('board-type-underline').click(); await p.waitForTimeout(600);
  const typed = await stored(p);
  ok(typed.startsWith('{{red|{{b|Hoy}}}} {{i|vamos}} a [[{{blue|la playa}}]]') && typed.includes('el sol = {{u|the sun}}'), `colour, bold, italic (Ctrl+I) and underline are kept (${typed.replace(/\n/g, ' / ')})`);
  const boxText = await p.getByTestId('board-type').innerText();
  const boxRed = await p.locator('[data-testid="board-type"] [data-colour="red"]').evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).fontWeight]).catch(() => null);
  ok(!/[{}[\]]/.test(boxText) && boxRed && boxRed[0] === 'rgb(185, 28, 28)' && Number(boxRed[1]) >= 700, `the text box itself shows the words red and bold, with no codes (${boxText.replace(/\n/g, ' / ')}; ${boxRed})`);
  const board = await p.getByTestId('board-text').evaluate((root) => ({ text: root.innerText, red: root.querySelector('[data-colour="red"]')?.textContent, italic: [...root.querySelectorAll('span')].find((e) => getComputedStyle(e).fontStyle === 'italic')?.textContent, under: [...root.querySelectorAll('span')].find((e) => getComputedStyle(e).textDecorationLine.includes('underline'))?.textContent }));
  ok(board.red === 'Hoy' && board.italic === 'vamos' && board.under === 'the sun' && !/[{}]/.test(board.text), `the board shows them the same way (${JSON.stringify(board)})`);
  await p.getByTestId('board-type-editor').screenshot({ path: OUT + '/booking-room-editor.png' });
  await p.getByTestId('whiteboard').screenshot({ path: OUT + '/booking-room-board.png' });
  await p.waitForTimeout(1500); // saved
  ok(await openSams() === first, 'opening the same booking again opens the same room');
  ok((await stored(p)).includes('el sol = {{u|the sun}}') && (await stored(p)).includes('{{red|{{b|Hoy}}}}'), 'with the notes and their formatting still on the whiteboard');
  // End the lesson: the marked word and the "word = meaning" line start ticked for Sam's bank.
  if (await p.getByTestId('start-lesson').isVisible().catch(() => false)) { await p.getByTestId('start-lesson').click(); await p.waitForTimeout(1200); }
  await p.getByTestId('end-lesson').click(); await p.waitForTimeout(800);
  const ticked = await p.locator('[data-testid="end-sheet"] [data-testid="bank-word"][data-on]').allInnerTexts();
  ok(ticked.some((t) => t.includes('la playa')) && ticked.some((t) => t.includes('el sol')), `marked words start ticked for the bank (${ticked.join(' | ').replace(/\n/g, ' ')})`);
  await p.getByTestId('end-sheet').screenshot({ path: OUT + '/booking-room-end.png' });
  await p.getByTestId('end-confirm').click(); await p.waitForTimeout(1500);
  // Sam
  await p.goto(BASE + '#/demo'); await p.waitForTimeout(800); await p.getByTestId('demo-sam').click(); await p.waitForTimeout(1500);
  await p.goto(BASE + '#/student'); await p.waitForTimeout(2000);
  await p.getByTestId('my-bank-open').click(); await p.waitForTimeout(400);
  const bank = await p.getByTestId('my-bank-words').innerText();
  ok(/la playa/.test(bank) && /el sol/.test(bank), 'the words are in Sam’s word bank');
  ok(/Ordering & small talk/.test(await p.getByTestId('lesson-notes').innerText()), 'the whiteboard-only lesson is in Sam’s notes from lessons');
  await p.getByTestId('lesson-notes').getByText('Ordering & small talk').first().click(); await p.waitForTimeout(1500);
  ok(await p.getByTestId('student-board').isVisible() && await p.getByTestId('room-waiting').count() === 0, 'Sam sees the whiteboard from the lesson');
  await p.getByTestId('student-room').screenshot({ path: OUT + '/booking-room-student.png' });
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
