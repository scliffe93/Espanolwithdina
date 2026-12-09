// Lesson requests with real accounts on the local account server: Dina sets her hours, a student asks for a time and
// Dina accepts it by booking. Needs the account API on :8787 (TEACHER_USERNAMES=dina, ALLOWED_ORIGINS=http://localhost:4174)
// and a build made for it on :4174. Usage: node scripts/requests-cloud-e2e.cjs <outDir>
const path = require('path'); const { execSync } = require('child_process');
const { chromium } = require(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
const BASE = 'http://localhost:4174/'; const API = 'http://localhost:8787/account'; const OUT = process.argv[2] || '.';
const ok = (c, l) => { console.log(c ? '✓' : '✗', l); if (!c) process.exitCode = 1; };
const PW = 'tortilla de patatas 2026';
const api = async (p, body, token, method) => { const r = await fetch(`${API}/${p}`, { method: method ?? (body ? 'POST' : 'GET'), headers: { 'content-type': 'application/json', origin: 'http://localhost:4174', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); const t = await r.text(); return t ? JSON.parse(t) : null; };
async function login(p, user) {
  await p.goto(BASE + '#/account'); await p.waitForTimeout(900);
  await p.getByRole('radio', { name: 'Log in' }).click(); await p.waitForTimeout(300);
  await p.getByLabel('Username').fill(user); await p.getByLabel('Password', { exact: true }).fill(PW);
  await p.getByRole('button', { name: /^Log in/ }).last().click(); await p.waitForTimeout(2200);
  const cont = p.getByTestId('welcome-continue'); if (await cont.count()) { await cont.click().catch(() => {}); await p.waitForTimeout(500); }
}
(async () => {
  const tag = Date.now().toString(36).slice(-4); const name = `Rio${tag}`;
  await api('register', { username: 'dina', password: PW, firstName: 'Dina', remember: true });
  const d = await api('login', { username: 'dina', password: PW, remember: true });
  await api('platform/students', { username: name.toLowerCase(), firstName: name, password: PW }, d.token);
  const b = await chromium.launch(); const errors = [];
  const page = async () => { const p = await (await b.newContext({ viewport: { width: 1200, height: 900 } })).newPage(); p.on('pageerror', (e) => errors.push(String(e))); return p; };
  const t = await page(); await login(t, 'dina');
  await t.goto(BASE + '#/teach/calendar'); await t.waitForTimeout(1500);
  await t.getByTestId('availability-open-editor').click(); await t.getByTestId('availability-editor').waitFor();
  await t.getByTestId('availability-open').check();
  for (let i = 0; i < 7; i++) await t.getByTestId('availability-add').click();
  const rows = t.getByTestId('availability-row');
  for (let i = 0; i < 7; i++) { await rows.nth(i).getByLabel('Day').selectOption(String(i + 1)); await rows.nth(i).getByLabel('From').fill('10:00'); await rows.nth(i).getByLabel('Until').fill('13:00'); }
  await t.getByTestId('availability-save').click(); await t.waitForTimeout(1500);
  const slots = await api('platform/slots', null, d.token);
  ok(slots && slots.open === true && slots.slots.length > 20, `the server offers the hours Dina saved (${slots && slots.slots.length} free lessons)`);
  const s = await page(); await login(s, name.toLowerCase());
  await s.goto(BASE + '#/student'); await s.waitForTimeout(2500);
  ok(await s.getByTestId('request-lesson').count() === 1, 'the student sees “Ask Dina for a lesson”');
  await s.getByTestId('request-open').click(); await s.getByTestId('booking-calendar').waitFor({ timeout: 8000 }); await s.waitForTimeout(800);
  await s.getByTestId('cal-free').first().click({ position: { x: 8, y: 4 } }); await s.getByTestId('request-format-in-person').click(); await s.getByTestId('request-location').fill('Café Nero, Briggate'); await s.getByTestId('request-topic').fill('Para mi viaje'); await s.getByTestId('request-send').click(); await s.waitForTimeout(1800);
  ok(/Waiting for Dina/.test(await s.getByTestId('my-requests').innerText()), 'the request is saved on the server and shows as waiting');
  await t.goto(BASE + '#/teach'); await t.waitForTimeout(2500);
  ok((await t.getByTestId('lesson-request').count()) === 1 && /Para mi viaje/.test(await t.getByTestId('lesson-request').innerText()) && /Face to face: Café Nero, Briggate/.test(await t.getByTestId('lesson-request').innerText()), 'Dina sees it on her Today page, face to face, with where and what for');
  await t.getByTestId('request-accept').click(); await t.waitForTimeout(700);
  ok((await t.locator('[role=dialog] #bk-location').inputValue()) === 'Café Nero, Briggate', 'the booking form arrives with the meeting place');
  await t.locator('[role=dialog]').getByRole('button', { name: 'Book lesson' }).click(); await t.waitForTimeout(2000);
  ok((await t.getByTestId('lesson-request').count()) === 0, 'accepting books it and clears the list');
  await s.reload(); await s.waitForTimeout(3000);
  ok(/Booked/.test(await s.getByTestId('my-requests').innerText()) && (await s.getByTestId('cal-mine').count()) === 1, 'the student sees it booked, and in their calendar');
  const left = await api('platform/slots', null, d.token);
  ok(left.slots.length === slots.slots.length - 1, 'the booked time is no longer offered');

  // The student asks to move that lesson; Dina moves it with one tap; the server has it at the new time.
  await s.goto(BASE + '#/student/calendar'); await s.waitForTimeout(2500);
  await s.getByTestId('lesson-move').first().click();
  await s.locator('[data-testid="booking-calendar"][data-moving="true"]').waitFor({ timeout: 5000 }); await s.waitForTimeout(1500);
  for (let i = 0; i < 3 && (await s.getByTestId('cal-free').count()) < 2; i++) { await s.getByTestId('cal-week-next').click(); await s.waitForTimeout(300); }
  await s.getByTestId('cal-free').nth(1).click({ position: { x: 8, y: 4 } }); await s.getByTestId('request-note').fill('Ese día trabajo'); await s.getByTestId('request-send').click(); await s.waitForTimeout(1800);
  ok((await s.getByTestId('move-asked').count()) === 1 && /Move to/.test(await s.getByTestId('my-requests').innerText()), 'the move request is saved on the server and the lesson says a new time was asked for');
  const asked = (await api('platform/records?kind=request', null, d.token)).records.find((r) => r.moveOf && r.status === 'pending');
  await t.reload(); await t.waitForTimeout(3000);
  ok(/asks to move a lesson/.test(await t.getByTestId('lesson-request').innerText()), 'Dina sees the move request');
  await t.getByTestId('request-accept').click(); await t.waitForTimeout(2500);
  ok((await t.getByTestId('lesson-request').count()) === 0 && (await t.getByTestId('request-error').count()) === 0, 'Move it clears the request');
  const bk = (await api('platform/records?kind=booking', null, d.token)).records.find((x) => x.id === asked?.moveOf);
  ok(!!asked && bk && bk.startsAt === asked.startsAt && bk.status === 'scheduled', 'the lesson is at the new time on the server');
  ok((await api('platform/slots', null, d.token)).slots.length === left.slots.length, 'the old time is free again and the new one taken');
  await s.reload(); await s.waitForTimeout(3000);
  ok(/Moved/.test(await s.getByTestId('my-requests').innerText()), 'the student sees it moved');
  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors[0] : ''}`);
  await b.close();
})();
