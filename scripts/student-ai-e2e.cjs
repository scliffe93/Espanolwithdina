// The AI helper on a student's own pages, with real accounts on the local server and its stand-in for the model
// (no AI is called): it is off for everyone; the administrator turns it on for one student on the Admin page; that
// student gets Ask AI on every page, "Explain why" after a wrong answer, AI practice from their own mistakes and
// first comments on writing, each counted once; another student sees none of it; turned off, it is gone again.
// Needs the account API on :8787 started with
//   ALLOWED_ORIGINS=http://localhost:4174 TEACHER_USERNAMES=dina ADMIN_USERNAMES=admin LWD_FAKE_AI=1 npx tsx server/dev-server.ts 8787 memory
// and a build made with VITE_LWD_API_URL=http://localhost:8787/account served on :4174. Usage: node scripts/student-ai-e2e.cjs <outDir>
const path = require('path'); const { execSync } = require('child_process');
const { chromium } = require(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
const BASE = 'http://localhost:4174/'; const API = 'http://localhost:8787/account'; const OUT = process.argv[2] || '.';
const ok = (c, l) => { console.log(c ? '✓' : '✗', l); if (!c) process.exitCode = 1; };
const PW = 'tortilla de patatas 2026';
const api = async (p, body, token, method) => { const r = await fetch(`${API}/${p}`, { method: method ?? (body ? 'POST' : 'GET'), headers: { 'content-type': 'application/json', origin: 'http://localhost:4174', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); const t = await r.text(); return { status: r.status, json: t ? JSON.parse(t) : null }; };
const login = async (b, username, size = { width: 1280, height: 900 }) => {
  const p = await (await b.newContext({ viewport: size })).newPage();
  await p.goto(BASE + '#/account'); await p.waitForTimeout(900);
  await p.getByRole('radio', { name: 'Log in' }).click(); await p.waitForTimeout(300);
  await p.getByLabel('Username').fill(username); await p.getByLabel('Password', { exact: true }).fill(PW);
  await p.getByRole('button', { name: /^Log in/ }).last().click(); await p.waitForTimeout(2200);
  const cont = p.getByTestId('welcome-continue'); if (await cont.count()) { await cont.click().catch(() => {}); await p.waitForTimeout(500); }
  return p;
};
(async () => {
  const tag = Date.now().toString(36).slice(-4); const sam = `sam${tag}`; const lee = `lee${tag}`;
  await api('register', { username: 'dina', password: PW, firstName: 'Dina', remember: true });
  await api('register', { username: 'admin', password: PW, firstName: 'Owner', remember: true });
  const d = (await api('login', { username: 'dina', password: PW, remember: true })).json;
  const a = (await api('login', { username: 'admin', password: PW, remember: true })).json;
  const samId = (await api('platform/students', { username: sam, firstName: `Sam${tag}`, password: PW }, d.token)).json.user.id;
  const leeId = (await api('platform/students', { username: lee, firstName: `Lee${tag}`, password: PW }, d.token)).json.user.id;
  await api('platform/ai/switch', { on: true }, a.token);
  const due = new Date(Date.now() + 5 * 86400000).toISOString(); const now = new Date().toISOString();
  // Homework for both: two exercises (the first is easy to get wrong), and a piece of writing.
  const material = { title: `Práctica ${tag}`, excerpt: '', source: 'paste', words: 0, items: [{ kind: 'vocab', es: 'el pan', en: 'bread', options: ['bread', 'water'], id: `e2e-pan-${tag}` }, { kind: 'gap', sentence: 'Yo ___ de Leeds.', answer: 'soy' }] };
  for (const [sid, n] of [[samId, 1], [leeId, 2]]) {
    await api('platform/records', { kind: 'homework', id: `hw-ex-${tag}-${n}`, studentId: sid, data: { activity: { kind: 'material', title: `Práctica ${tag}`, material }, instructions: '', assignedAt: now, dueAt: due, status: 'assigned' } }, d.token, 'PUT');
    await api('platform/records', { kind: 'homework', id: `hw-wr-${tag}-${n}`, studentId: sid, data: { activity: { kind: 'written', title: `Escribe ${tag}`, prompt: 'Preséntate en tres frases.' }, instructions: '', assignedAt: now, dueAt: due, status: 'assigned' } }, d.token, 'PUT');
  }
  const samApi = (await api('login', { username: sam, password: PW, remember: true })).json;
  const used = async () => (await api('platform/ai/me', undefined, samApi.token)).json;
  ok((await used()).available === false, 'the helper is off for a student to begin with');

  const b = await chromium.launch(); const errors = [];
  // Off: Sam sees nothing of it.
  let s = await login(b, sam, { width: 820, height: 1100 }); s.on('pageerror', (e) => errors.push('sam: ' + e));
  await s.goto(BASE + '#/student'); await s.waitForTimeout(2200);
  ok(!(await s.getByTestId('ask-ai-open').count()) && !(await s.getByTestId('student-nav').getByText('AI practice').count()), 'while it is off there is no Ask AI button and no AI practice page');

  // The administrator turns it on for Sam only.
  const ad = await login(b, 'admin'); ad.on('pageerror', (e) => errors.push('admin: ' + e));
  await ad.goto(BASE + '#/admin'); await ad.waitForTimeout(2500);
  ok(await ad.getByTestId('admin-ai-students').isVisible(), 'the Admin page lists the students under the AI helper');
  await ad.getByTestId(`admin-ai-student-${sam}`).getByTestId('admin-ai-student-switch').click(); await ad.waitForTimeout(1200);
  ok(/0 of 300 uses this month/.test(await ad.getByTestId(`admin-ai-student-${sam}`).innerText()) && /off/.test(await ad.getByTestId(`admin-ai-student-${lee}`).innerText()), 'the administrator turns it on for Sam, and Lee stays off');
  await ad.screenshot({ path: OUT + '/student-ai-1-admin.png', fullPage: true });
  ok((await used()).available === true, 'the server now says it is on for Sam');

  // Ask AI on a page.
  await s.reload(); await s.waitForTimeout(2500);
  ok(await s.getByTestId('ask-ai-open').isVisible() && (await s.getByTestId('student-nav').getByText('AI practice').count()) === 1, 'Sam now has the Ask AI button and the AI practice page');
  await s.getByTestId('ask-ai-open').click(); await s.waitForTimeout(500);
  ok(await s.getByTestId('ask-ai-panel').isVisible() && (await used()).used === 0, 'opening the helper asks nothing by itself');
  await s.getByTestId('ask-ai-input').fill('¿Cuándo se usa por y cuándo para?'); await s.getByTestId('ask-ai-send').click(); await s.waitForTimeout(1800);
  ok(/Stand-in answer/.test(await s.getByTestId('ask-ai-answer').last().innerText()) && await s.getByTestId('ask-ai-panel').getByTestId('ai-note').isVisible(), 'a question is answered, marked as written by AI');
  ok((await used()).used === 1, 'one question, one use counted');
  await s.screenshot({ path: OUT + '/student-ai-2-ask.png' });
  await s.getByTestId('ask-ai-close').click(); await s.waitForTimeout(300);
  ok(!(await s.getByTestId('ask-ai-panel').count()) || !(await s.getByTestId('ask-ai-panel').isVisible()), 'the helper closes');

  // Explain why, after a wrong answer in homework.
  await s.goto(BASE + `#/homework/hw-ex-${tag}-1`); await s.waitForTimeout(2200);
  if (!(await s.getByTestId('material-runner').count())) { await s.locator('[data-testid^="hw-start-"]').first().click(); await s.waitForTimeout(800); }
  await s.getByTestId('material-option').filter({ hasText: 'water' }).click(); await s.waitForTimeout(600);
  ok(/Not quite/.test(await s.getByTestId('material-feedback').innerText()) && await s.getByTestId('explain-why').isVisible(), 'after a wrong answer there is an “Explain why” button');
  ok((await used()).used === 1, 'which costs nothing until it is pressed');
  await s.getByTestId('explain-why').click(); await s.waitForTimeout(1800);
  ok(/Stand-in explanation/.test(await s.getByTestId('explain-answer').innerText()) && !(await s.getByTestId('explain-why').count()), 'pressed, it explains once and the button is gone');
  ok((await used()).used === 2, 'two uses counted');
  await s.screenshot({ path: OUT + '/student-ai-3-explain.png', fullPage: true });
  await s.getByTestId('material-next').click(); await s.waitForTimeout(500);
  await s.getByTestId('material-typed').fill('soy'); await s.getByTestId('material-check').click(); await s.waitForTimeout(500);
  ok(!(await s.getByTestId('explain-why').count()), 'a right answer has no “Explain why”');
  await s.getByTestId('material-next').click(); await s.waitForTimeout(1800);
  ok(await s.getByTestId('hw-submitted').isVisible(), 'the homework still hands in as before');

  // First comments on writing.
  await s.goto(BASE + `#/homework/hw-wr-${tag}-1`); await s.waitForTimeout(2200);
  ok(await s.getByTestId('writing-ai').isDisabled(), 'the comments button waits until something is written');
  await s.getByTestId('hw-text').fill('Yo es de Leeds y vivo aquí con mi familia.'); await s.waitForTimeout(300);
  await s.getByTestId('writing-ai').click(); await s.waitForTimeout(1800);
  ok(/Stand-in praise/.test(await s.getByTestId('writing-ai-result').innerText()) && (await s.getByTestId('writing-ai-correction').count()) === 1, 'the AI gives first comments with a correction');
  ok(/Dina/.test(await s.getByTestId('writing-ai-result').innerText()) || /Dina/.test(await s.locator('body').innerText()), 'and says the marking is still Dina’s');
  ok((await used()).used === 3, 'three uses counted');
  await s.screenshot({ path: OUT + '/student-ai-4-writing.png', fullPage: true });
  await s.getByTestId('hw-submit').click(); await s.waitForTimeout(1800);
  ok(await s.getByTestId('hw-submitted').isVisible(), 'and the writing is still handed in to Dina as before');

  // AI practice, made from the mistake just made.
  await s.goto(BASE + '#/student/practice'); await s.waitForTimeout(2000);
  ok(await s.getByTestId('ai-practice-page').isVisible() && (await used()).used === 3, 'the AI practice page opens without asking for anything');
  await s.getByTestId('ai-practice-make').click(); await s.waitForTimeout(2000);
  ok((await s.getByTestId('ai-practice-item').count()) >= 1 && (await used()).used === 4, 'pressing the button makes a set: one more use');
  await s.screenshot({ path: OUT + '/student-ai-5-practice.png', fullPage: true });
  for (let i = 0; i < 6 && !(await s.getByTestId('ai-practice-done').count()); i++) {
    if (await s.getByTestId('ai-practice-typed').count()) { await s.getByTestId('ai-practice-typed').fill('fui'); await s.getByTestId('ai-practice-check').click(); }
    else await s.getByTestId('ai-practice-option').first().click();
    await s.waitForTimeout(500);
    await s.getByTestId('ai-practice-next').click(); await s.waitForTimeout(600);
  }
  ok(/2/.test(await s.getByTestId('ai-practice-done').innerText()), 'the set runs to the end and shows the result: ' + (await s.getByTestId('ai-practice-done').innerText()).replace(/\s+/g, ' ').slice(0, 90));
  ok((await used()).used === 4, 'working through it costs nothing more');

  // Lee, who it is not on for, sees none of it.
  const l = await login(b, lee, { width: 820, height: 1100 }); l.on('pageerror', (e) => errors.push('lee: ' + e));
  await l.goto(BASE + '#/student'); await l.waitForTimeout(2200);
  ok(!(await l.getByTestId('ask-ai-open').count()) && !(await l.getByTestId('student-nav').getByText('AI practice').count()), 'Lee has no Ask AI button and no AI practice page');
  await l.goto(BASE + `#/homework/hw-ex-${tag}-2`); await l.waitForTimeout(2200);
  if (!(await l.getByTestId('material-runner').count())) { await l.locator('[data-testid^="hw-start-"]').first().click(); await l.waitForTimeout(800); }
  await l.getByTestId('material-option').filter({ hasText: 'water' }).click(); await l.waitForTimeout(600);
  ok(/Not quite/.test(await l.getByTestId('material-feedback').innerText()) && !(await l.getByTestId('explain-why').count()), 'no “Explain why” for Lee');
  await l.goto(BASE + `#/homework/hw-wr-${tag}-2`); await l.waitForTimeout(2000);
  ok(await l.getByTestId('hw-text').isVisible() && !(await l.getByTestId('writing-ai').count()), 'and no AI comments on his writing');

  // The Admin page shows the count; turned off, it is gone for Sam.
  await ad.reload(); await ad.waitForTimeout(2500);
  ok(/4 of 300 uses this month/.test(await ad.getByTestId(`admin-ai-student-${sam}`).innerText()), 'the Admin page shows Sam’s four uses');
  await ad.getByTestId(`admin-ai-student-${sam}`).getByTestId('admin-ai-student-switch').click(); await ad.waitForTimeout(1200);
  await s.goto(BASE + '#/student'); await s.reload(); await s.waitForTimeout(2500);
  ok(!(await s.getByTestId('ask-ai-open').count()), 'turned off by the administrator, it is gone from Sam’s pages');
  ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close();
})();
