// A lesson booked under the wrong student is moved to the right one from the teacher's student profile, with real
// accounts on the local account server. Needs the account API on :8787 (TEACHER_USERNAMES=dina,
// ALLOWED_ORIGINS=http://localhost:4174) and a build made for it on :4174. Usage: node scripts/booking-move-e2e.cjs <outDir>
const path = require('path'); const { execSync } = require('child_process');
const { chromium } = require(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
const BASE = 'http://localhost:4174/'; const API = 'http://localhost:8787/account'; const OUT = process.argv[2] || '.';
const ok = (c, l) => { console.log(c ? '✓' : '✗', l); if (!c) process.exitCode = 1; };
const PW = 'tortilla de patatas 2026';
const api = async (p, body, token, method) => { const r = await fetch(`${API}/${p}`, { method: method ?? (body ? 'POST' : 'GET'), headers: { 'content-type': 'application/json', origin: 'http://localhost:4174', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); const t = await r.text(); return t ? JSON.parse(t) : null; };
(async () => {
  const tag = Date.now().toString(36).slice(-4);
  await api('register', { username: 'dina', password: PW, firstName: 'Dina', remember: true });
  const d = await api('login', { username: 'dina', password: PW, remember: true });
  const a = (await api('platform/students', { username: `mia${tag}`, firstName: `Mia${tag}`, password: PW }, d.token)).user;
  const b2 = (await api('platform/students', { username: `leo${tag}`, firstName: `Leo${tag}`, password: PW }, d.token)).user;
  const b = await chromium.launch(); const errors = [];
  const p = await (await b.newContext({ viewport: { width: 1200, height: 900 } })).newPage(); p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(BASE + '#/account'); await p.waitForTimeout(900);
  await p.getByRole('radio', { name: 'Log in' }).click(); await p.getByLabel('Username').fill('dina'); await p.getByLabel('Password', { exact: true }).fill(PW);
  await p.getByRole('button', { name: /^Log in/ }).last().click(); await p.waitForTimeout(2200);
  { const cont = p.getByTestId('welcome-continue'); if (await cont.count()) { await cont.click().catch(() => {}); await p.waitForTimeout(500); } }
  // Book a lesson for Mia from her profile, by mistake.
  await p.goto(BASE + `#/teach/student/${a.id}?tab=lessons`); await p.waitForTimeout(1800);
  { const cont = p.getByTestId('welcome-continue'); if (await cont.count()) { await cont.click().catch(() => {}); await p.waitForTimeout(500); } }
  await p.locator('button.btn-ghost', { hasText: 'Book a lesson' }).first().click({ timeout: 10000 }); await p.waitForTimeout(600);
  const dlg = p.locator('[role=dialog]');
  await dlg.locator('#bk-date').fill(new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10));
  await dlg.locator('#bk-topic').fill(`Lección ${tag}`).catch(async () => { await dlg.getByLabel(/Topic/i).fill(`Lección ${tag}`); });
  await dlg.getByRole('button', { name: 'Book lesson' }).click(); await p.waitForTimeout(1800);
  await p.waitForTimeout(800); ok(new RegExp(`Lección ${tag}`).test(await p.locator('main').innerText()), 'the lesson is booked under Mia');
  // Open it and change the student to Leo.
  await p.getByRole('button', { name: /Edit · reschedule/ }).first().click(); await p.waitForTimeout(500);
  await dlg.locator('#bk-student').selectOption(b2.id);
  await dlg.getByRole('button', { name: /Save changes|Reschedule lesson/ }).click(); await p.waitForTimeout(1800);
  ok(/Lesson moved to Leo/.test(await p.locator('body').innerText()), 'saving says the lesson moved to Leo');
  await p.reload(); await p.waitForTimeout(2500);
  ok(!new RegExp(`Lección ${tag}`).test(await p.locator('main').innerText()), 'it is no longer under Mia');
  await p.goto(BASE + `#/teach/student/${b2.id}?tab=lessons`); await p.waitForTimeout(2000);
  ok(new RegExp(`Lección ${tag}`).test(await p.locator('main').innerText()), 'it is under Leo');
  const all = (await api('platform/records?kind=booking', null, d.token)).records.filter((x) => x.topic === `Lección ${tag}`);
  ok(all.length === 1 && all[0].studentId === b2.id, 'one lesson, now Leo’s (moved, not copied)');
  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors[0] : ''}`);
  await b.close();
})();
