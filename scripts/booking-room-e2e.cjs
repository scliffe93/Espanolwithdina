// Every booked lesson has a lesson room: Dina opens Sam's booked lesson (nothing planned), lands on the whiteboard,
// writes notes, marks a word for the word bank, ends the lesson, and Sam finds the whiteboard and the words.
// Needs the demo build served on :4173. Usage: node scripts/booking-room-e2e.cjs <outDir>
const path = require('path'); const { execSync } = require('child_process');
const { chromium } = require(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
const BASE = 'http://localhost:4173/'; const OUT = process.argv[2];
const ok = (c, l) => { console.log(c ? '✓' : '✗', l); if (!c) process.exitCode = 1; };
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
  await p.getByTestId('board-type').fill('Hoy vamos a la playa\nel sol = the sun');
  await p.getByTestId('board-type').evaluate((t) => { const i = t.value.indexOf('la playa'); t.focus(); t.setSelectionRange(i, i + 8); });
  await p.getByTestId('board-mark').click(); await p.waitForTimeout(800);
  ok((await p.getByTestId('board-type').inputValue()).includes('[[la playa]]'), 'Word bank marks the chosen words');
  ok(await p.getByTestId('board-marked').innerText() === 'la playa', 'the marked words show highlighted on the board, without the brackets');
  // Colour: choose "Hoy", tap red; then the marked words, tap blue.
  await p.getByTestId('board-type').evaluate((t) => { t.focus(); t.setSelectionRange(0, 3); });
  await p.getByTestId('board-colour-red').click(); await p.waitForTimeout(400);
  await p.getByTestId('board-type').evaluate((t) => { const i = t.value.indexOf('la playa'); t.focus(); t.setSelectionRange(i, i + 8); });
  await p.getByTestId('board-colour-blue').click(); await p.waitForTimeout(600);
  const typed = await p.getByTestId('board-type').inputValue();
  ok(typed.startsWith('{{red|Hoy}}') && typed.includes('{{blue|[[la playa]]}}'), `a colour button colours the chosen words (${typed.split('\n')[0]})`);
  const red = await p.locator('[data-testid="board-coloured"][data-colour="red"]').innerText().catch(() => '');
  const blueMark = await p.getByTestId('board-marked').evaluate((e) => getComputedStyle(e).color);
  ok(red === 'Hoy' && /rgb\(29, 78, 216\)|oklch/.test(blueMark) && await p.getByTestId('board-marked').innerText() === 'la playa', `the board shows the coloured words, without the colour marks (${red}, ${blueMark})`);
  await p.getByTestId('whiteboard').screenshot({ path: OUT + '/booking-room-board.png' });
  await p.waitForTimeout(1500); // saved
  ok(await openSams() === first, 'opening the same booking again opens the same room');
  ok((await p.getByTestId('board-type').inputValue()).includes('el sol = the sun'), 'with the notes still on the whiteboard');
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
