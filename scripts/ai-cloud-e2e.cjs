// The AI reader with real accounts, on the local server with its stand-in for the model (no AI is called):
// the teacher uploads questions and they are read through the server; she has no switch; the administrator turns it
// off and on from the Admin page; the student does the exercises and opens the file.
// Needs the account API on :8787 started with
//   ALLOWED_ORIGINS=http://localhost:4174 TEACHER_USERNAMES=dina ADMIN_USERNAMES=admin LWD_FAKE_AI=1 npx tsx server/dev-server.ts 8787 memory
// and a build made with VITE_LWD_API_URL=http://localhost:8787/account served on :4174. Usage: node scripts/ai-cloud-e2e.cjs <outDir>
const path = require('path'); const { execSync } = require('child_process');
const { chromium } = require(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
const BASE = 'http://localhost:4174/'; const API = 'http://localhost:8787/account'; const OUT = process.argv[2] || '.';
const ok = (c, l) => { console.log(c ? '✓' : '✗', l); if (!c) process.exitCode = 1; };
const PW = 'tortilla de patatas 2026';
const api = async (p, body, token) => { const r = await fetch(`${API}/${p}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', origin: 'http://localhost:4174', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); const t = await r.text(); return { status: r.status, json: t ? JSON.parse(t) : null }; };
const login = async (b, username, size = { width: 1280, height: 900 }) => {
  const p = await (await b.newContext({ viewport: size })).newPage();
  await p.goto(BASE + '#/account'); await p.waitForTimeout(900);
  await p.getByRole('radio', { name: 'Log in' }).click(); await p.waitForTimeout(300);
  await p.getByLabel('Username').fill(username); await p.getByLabel('Password', { exact: true }).fill(PW);
  await p.getByRole('button', { name: /^Log in/ }).last().click(); await p.waitForTimeout(2200);
  const cont = p.getByTestId('welcome-continue'); if (await cont.count()) { await cont.click().catch(() => {}); await p.waitForTimeout(500); }
  return p;
};
const TXT = '1. ___ somos de Leeds.\n2. ___ es mi hermana.\n3. Escribe una frase con ellos.';
(async () => {
  const tag = Date.now().toString(36).slice(-4); const sam = `sam${tag}`; const lee = `lee${tag}`;
  await api('register', { username: 'dina', password: PW, firstName: 'Dina', remember: true });
  await api('register', { username: 'admin', password: PW, firstName: 'Owner', remember: true });
  const d = (await api('login', { username: 'dina', password: PW, remember: true })).json;
  const a = (await api('login', { username: 'admin', password: PW, remember: true })).json;
  await api('platform/students', { username: sam, firstName: `Sam${tag}`, password: PW }, d.token);
  await api('platform/students', { username: lee, firstName: `Lee${tag}`, password: PW }, d.token);
  await api('platform/ai/switch', { on: true }, a.token);
  const used0 = (await api('platform/ai', undefined, d.token)).json.used;
  ok((await api('platform/ai/switch', { on: false }, d.token)).status === 403, 'the server refuses the switch to the teacher');

  const b = await chromium.launch(); const errors = [];
  const t = await login(b, 'dina'); t.on('pageerror', (e) => errors.push('teacher: ' + e));
  await t.goto(BASE + '#/teach/homework'); await t.waitForTimeout(1800);
  const open = async () => { await t.getByRole('button', { name: /Assign homework|^Assign$/ }).first().click(); await t.waitForTimeout(800); await t.getByTestId('hw-mode-own').click(); await t.waitForTimeout(900); };
  await open();
  ok(await t.getByTestId('ai-reader').isVisible(), 'the teacher sees the AI reader');
  ok(!(await t.getByTestId('ai-turn-off').count()) && !(await t.getByTestId('ai-students-change').count()) && !(await t.getByText('Turn off').count()), 'with no switch and no choice of students on it');
  ok(/reads used this month/.test(await t.getByTestId('ai-reader').innerText()), 'and this month’s count');
  // Both students chosen: it reads for any student.
  const who = t.getByRole('group', { name: 'Students', exact: true });
  for (const n of [`Sam${tag}`, `Lee${tag}`]) { const chip = who.getByRole('button', { name: n }); if ((await chip.getAttribute('aria-pressed')) !== 'true') await chip.click(); }
  await t.getByTestId('hw-questions-input').setInputFiles({ name: 'Preguntas.txt', mimeType: 'text/plain', buffer: Buffer.from(TXT, 'utf8') }); await t.waitForTimeout(3500);
  ok((await t.getByTestId('hw-questions-item').count()) === 1, 'the file uploads through the signed link');
  ok((await t.getByTestId('ai-item').count()) === 3, 'the upload is read through the server and three questions come back');
  ok((await api('platform/ai', undefined, d.token)).json.used === used0 + 1, 'one read is counted, once');
  await t.waitForTimeout(2500);
  ok((await api('platform/ai', undefined, d.token)).json.used === used0 + 1, 'and it is not read again by itself');
  // Back to the two choices and in again: the draft is kept and nothing is read (or charged) a second time.
  await t.getByTestId('hw-mode-back').click(); await t.waitForTimeout(300); await t.getByTestId('hw-mode-own').click(); await t.waitForTimeout(3000);
  ok((await t.getByTestId('ai-item').count()) === 3 && (await api('platform/ai', undefined, d.token)).json.used === used0 + 1, 'leaving the own-homework step and coming back does not read again');
  await t.getByTestId('hw-preview-toggle').click(); await t.waitForTimeout(400);
  ok((await t.getByTestId('preview-item').count()) === 3, 'the student view shows them');
  await t.screenshot({ path: OUT + '/ai-cloud-1-teacher.png', fullPage: true });
  await t.getByTestId('hw-assign-submit').click({ noWaitAfter: true }); await t.waitForTimeout(2500); if (await t.getByTestId('hw-sent-done').count()) { await t.getByTestId('hw-sent-done').click(); await t.waitForTimeout(400); }
  ok(!(await t.getByTestId('hw-mode-back').count()), 'assigned to both students');

  // The administrator: the card and the switch.
  const ad = await login(b, 'admin'); ad.on('pageerror', (e) => errors.push('admin: ' + e));
  await ad.goto(BASE + '#/admin'); await ad.waitForTimeout(2500);
  ok(await ad.getByTestId('admin-ai').isVisible() && /· on/.test(await ad.getByTestId('admin-ai-state').innerText()), 'the Admin page shows the AI reader, on');
  ok(new RegExp(`${used0 + 1} of \\d+ reads used`).test(await ad.getByTestId('admin-ai').innerText()), 'with this month’s count');
  await ad.screenshot({ path: OUT + '/ai-cloud-2-admin.png' });
  await ad.getByTestId('admin-ai-switch').click(); await ad.waitForTimeout(900);
  ok(/· off/.test(await ad.getByTestId('admin-ai-state').innerText()), 'the administrator turns it off');

  // Off for the teacher: nothing is read, and the form still works as before.
  await t.reload(); await t.waitForTimeout(2200); await open();
  ok(await t.getByTestId('ai-off').isVisible() && !(await t.getByTestId('ai-reader').count()), 'the teacher sees it is switched off, with nothing to switch back on');
  await t.getByTestId('hw-questions-input').setInputFiles({ name: 'Mas preguntas.txt', mimeType: 'text/plain', buffer: Buffer.from(TXT, 'utf8') }); await t.waitForTimeout(3000);
  ok((await t.getByTestId('hw-questions-item').count()) === 1 && !(await t.getByTestId('ai-item').count()), 'an upload is stored but not read');
  ok((await api('platform/ai', undefined, d.token)).json.used === used0 + 1, 'and nothing more is counted');
  await t.getByTestId('hw-assign-submit').click({ noWaitAfter: true }); await t.waitForTimeout(2500); if (await t.getByTestId('hw-sent-done').count()) { await t.getByTestId('hw-sent-done').click(); await t.waitForTimeout(400); }
  ok(!(await t.getByTestId('hw-mode-back').count()), 'she can still assign her file as it is');
  await ad.getByTestId('admin-ai-switch').click(); await ad.waitForTimeout(900);
  ok(/· on/.test(await ad.getByTestId('admin-ai-state').innerText()), 'the administrator turns it back on');

  // A long PDF is left out of the read with the reason, and a very large photo goes up as a lighter copy.
  const mk = await (await b.newContext()).newPage();
  await mk.setContent('<html><body>' + Array.from({ length: 20 }, (_, i) => `<div style="page-break-after:always;font:20px sans-serif">Página ${i + 1}: ___ es un verbo.</div>`).join('') + '</body></html>');
  await mk.pdf({ path: OUT + '/Unidad larga.pdf' });
  const png = Buffer.from((await mk.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 1800; c.height = 1400; const x = c.getContext('2d');
    const img = x.createImageData(1800, 1400); for (let o = 0; o < img.data.length; o += 65536) crypto.getRandomValues(img.data.subarray(o, Math.min(o + 65536, img.data.length))); for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255; x.putImageData(img, 0, 0); // noise: a heavy file, like a phone photo
    const blob = await new Promise((r) => c.toBlob(r, 'image/png')); const buf = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000)); return btoa(s);
  })), 'base64');
  await mk.context().close();
  await t.reload(); await t.waitForTimeout(2200); await open();
  await t.getByTestId('hw-learning-input').setInputFiles({ name: 'Pizarra grande.png', mimeType: 'image/png', buffer: png }); await t.waitForTimeout(3500);
  const shown = await t.getByTestId('hw-learning-item').innerText();
  ok(/Pizarra grande\.jpg/.test(shown), `a ${(png.length / 1048576).toFixed(1)} MB photo is uploaded as a lighter copy: ${shown.replace(/\s+/g, ' ')}`);
  const before = (await api('platform/ai', undefined, d.token)).json.used;
  await t.getByTestId('hw-questions-input').setInputFiles(OUT + '/Unidad larga.pdf'); await t.waitForTimeout(5000);
  ok(/Unidad larga\.pdf \(it has 20 pages and the AI reads PDFs of up to 15/.test(await t.getByTestId('ai-unread').innerText()), 'a 20-page PDF is left out of the read, with the reason');
  ok((await api('platform/ai', undefined, d.token)).json.used === before + 1, 'the photo is still read (one read)');
  await t.screenshot({ path: OUT + '/ai-cloud-4-left-out.png', fullPage: true });
  await t.keyboard.press('Escape'); await t.waitForTimeout(400);

  // The student: the AI-made exercises, and the teacher's file.
  const s = await login(b, sam, { width: 820, height: 1100 }); s.on('pageerror', (e) => errors.push('student: ' + e));
  await s.goto(BASE + '#/student/homework'); await s.waitForTimeout(2200);
  const card = s.locator('article', { hasText: '3 questions from your teacher' }).first();
  ok(await card.isVisible(), 'the student has the homework: three questions from the teacher');
  await card.locator('[data-testid^="hw-start-"]').click(); await s.waitForTimeout(2000);
  ok(await s.getByTestId('material-files').isVisible(), 'with the teacher’s worksheet attached');
  await s.getByTestId('material-files').getByTestId('file-open').first().click(); await s.waitForTimeout(1800);
  ok(/somos de Leeds/.test(await s.getByTestId('file-text').innerText()), 'which opens from the file store');
  await s.locator('[data-testid^="hw-start-"]').first().click(); await s.waitForTimeout(900);
  ok(await s.getByTestId('material-runner').isVisible(), 'and the exercises start');
  await s.screenshot({ path: OUT + '/ai-cloud-3-student.png', fullPage: true });
  ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close();
})();
