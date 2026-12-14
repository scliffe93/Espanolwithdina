// The teacher's own homework, in the demo: Dina uploads an explanation (the learning) and a file of questions,
// Sam reads both, answers and hands in, and the explanation stays in his learning bank. Also: the assign sheet
// fits a short window and scrolls to its last row. Needs a build served on :4173. Usage: node scripts/own-homework-e2e.cjs <outDir>
const path = require('path'); const { execSync } = require('child_process');
const { chromium } = require(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
const BASE = 'http://localhost:4173/'; const OUT = process.argv[2] || '.';
const ok = (c, l) => { console.log(c ? '✓' : '✗', l); if (!c) process.exitCode = 1; };
const asActor = async (p, who) => { await p.goto(BASE + '#/demo'); await p.waitForTimeout(800); await p.getByTestId(`demo-${who}`).click(); await p.waitForTimeout(1600); };
const sheet = (title, body) => `<html><body style="font-family:sans-serif;padding:40px"><h1>${title}</h1>${body}</body></html>`;
(async () => {
  const b = await chromium.launch(); const errors = [];
  // Two small PDFs to upload.
  const maker = await b.newPage();
  await maker.setContent(sheet('Los pronombres', '<table border="1" cellpadding="10"><tr><td>yo</td><td>I</td></tr><tr><td>tú</td><td>you</td></tr><tr><td>él / ella</td><td>he / she</td></tr></table><p>We leave the pronoun out when the verb ending already says who.</p>'));
  await maker.pdf({ path: OUT + '/Los pronombres.pdf' });
  await maker.setContent(sheet('Ejercicios', '<ol><li>___ soy de Londres.</li><li>¿___ eres de Madrid?</li></ol>'));
  await maker.pdf({ path: OUT + '/Ejercicios.pdf' });
  await maker.close();
  // A small Word file with a table, as a teacher would make.
  const { zipSync, strToU8 } = require('fflate');
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const cell = (t) => `<w:tc><w:p><w:r><w:t>${t}</w:t></w:r></w:p></w:tc>`;
  require('fs').writeFileSync(OUT + '/Tabla de pronombres.docx', Buffer.from(zipSync({
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
    'word/document.xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?><w:document ${W}><w:body><w:p><w:r><w:t>Pronombres de sujeto</w:t></w:r></w:p><w:tbl><w:tr>${cell('yo')}${cell('I')}</w:tr><w:tr>${cell('nosotros')}${cell('we')}</w:tr></w:tbl></w:body></w:document>`),
  })));

  // A short, wide window, like a small laptop with the browser's bars taking room.
  const ctx = await b.newContext({ viewport: { width: 1280, height: 620 } }); const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(String(e)));
  await asActor(p, 'dina');
  await p.goto(BASE + '#/teach/student/demo-sam'); await p.waitForTimeout(1500);
  await p.getByRole('button', { name: 'Assign homework' }).first().click(); await p.waitForTimeout(900);
  ok(await p.getByTestId('hw-mode-own').isVisible() && await p.getByTestId('hw-mode-list').isVisible(), 'the sheet opens on two choices: my own homework, or an activity from the list');
  await p.screenshot({ path: OUT + '/own-1-choice.png' });

  // The list still works, and the sheet fits the window and scrolls to its last row.
  await p.getByTestId('hw-mode-list').click(); await p.waitForTimeout(400);
  ok(await p.locator('#hw-template').isVisible(), 'the list of activities is there');
  const dlg = p.getByRole('dialog');
  const box = await dlg.boundingBox();
  ok(box.y >= 0 && box.y + box.height <= 620 - 40, `the sheet stays clear of the bottom of the window (ends at ${Math.round(box.y + box.height)} of 620)`);
  await dlg.evaluate((el) => el.scrollTo(0, el.scrollHeight)); await p.waitForTimeout(300);
  const last = await p.locator('#hw-instructions').boundingBox();
  ok(last && last.y + last.height <= 620 - 60, `the last field scrolls well clear of the bottom (ends at ${last && Math.round(last.y + last.height)})`);
  await p.screenshot({ path: OUT + '/own-2-list-scrolled.png' });
  await dlg.evaluate((el) => el.scrollTo(0, 0));
  await p.getByTestId('hw-mode-back').click(); await p.waitForTimeout(300);

  // My own homework: the learning and the questions.
  await p.getByTestId('hw-mode-own').click(); await p.waitForTimeout(400);
  ok(!(await p.locator('#hw-template').count()), 'no activities or drills on this side');
  await p.getByTestId('hw-learning-input').setInputFiles(OUT + '/Los pronombres.pdf'); await p.waitForTimeout(900);
  await p.getByTestId('hw-questions-input').setInputFiles([OUT + '/Ejercicios.pdf']); await p.waitForTimeout(900);
  ok((await p.getByTestId('hw-learning-item').count()) === 1 && (await p.getByTestId('hw-questions-item').count()) === 1, 'both files are uploaded and listed');
  await p.getByTestId('hw-questions-input').setInputFiles({ name: 'notes.zip', mimeType: 'application/zip', buffer: Buffer.from('x') }); await p.waitForTimeout(400);
  ok(await p.getByText('can’t be used').count() > 0, 'a file the app cannot take is refused with a reason');
  ok((await p.locator('#hw-title').inputValue()) === 'Ejercicios', 'the title comes from the questions file');
  await p.screenshot({ path: OUT + '/own-3-form.png', fullPage: true });
  await p.getByTestId('hw-assign-submit').click({ noWaitAfter: true }); await p.waitForTimeout(1800); if (await p.getByTestId('hw-sent-done').count()) { await p.getByTestId('hw-sent-done').click(); await p.waitForTimeout(400); }
  ok(!(await p.getByTestId('hw-mode-back').count()), 'assigned and the sheet closed');
  await p.getByText('Homework', { exact: true }).last().click(); await p.waitForTimeout(800);
  ok(await p.getByTestId('teach-learning-bank').getByText('Los pronombres.pdf').count() > 0, 'Dina sees the explanation in Sam’s learning bank');

  // Learning only: no homework, straight to the bank.
  await p.getByRole('button', { name: 'Assign homework' }).first().click(); await p.waitForTimeout(700);
  await p.getByTestId('hw-mode-own').click(); await p.waitForTimeout(300);
  await p.getByTestId('hw-learning-input').setInputFiles({ name: 'Ser y estar.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64') }); await p.waitForTimeout(700);
  ok(!(await p.locator('#hw-due-date').count()), 'with learning only there is no deadline to set');
  ok(/learning bank/.test(await p.getByTestId('hw-assign-submit').innerText()), 'the button says it goes to the learning bank');
  await p.getByTestId('hw-assign-submit').click({ noWaitAfter: true }); await p.waitForTimeout(1500); if (await p.getByTestId('hw-sent-done').count()) { await p.getByTestId('hw-sent-done').click(); await p.waitForTimeout(400); }
  ok((await p.getByTestId('teach-learning-bank').getByTestId('file-card').count()) === 2, 'the bank now holds two items');

  // Straight into the bank from the student's page: a Word file and a JPEG whose type the device does not give.
  await p.getByTestId('bank-add-input').setInputFiles(OUT + '/Tabla de pronombres.docx'); await p.waitForTimeout(1500);
  await p.getByTestId('bank-add-input').setInputFiles({ name: 'Foto de la pizarra.JPG', mimeType: '', buffer: Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k=', 'base64') }); await p.waitForTimeout(1500);
  ok((await p.getByTestId('teach-learning-bank').getByTestId('file-card').count()) === 4, 'a Word file and a JPEG go straight into the bank from Sam’s page');
  await p.screenshot({ path: OUT + '/own-3b-teacher-bank.png', fullPage: true });

  // Sam: reads the learning, sees the questions, answers.
  await asActor(p, 'sam');
  await p.setViewportSize({ width: 820, height: 1100 });
  await p.goto(BASE + '#/student/homework'); await p.waitForTimeout(1500);
  const card = p.locator('article', { hasText: 'Ejercicios' }).first();
  ok(await card.isVisible(), 'Sam sees the homework');
  ok(/1 explanation to read and 1 file of questions/.test(await card.innerText()), 'the card says what is inside');
  await card.locator('[data-testid^="hw-start-"]').click(); await p.waitForTimeout(2500);
  ok(await p.getByTestId('hw-learning-files').isVisible() && await p.getByTestId('hw-question-files').isVisible(), 'the learning comes first, then the questions');
  ok((await p.getByTestId('hw-learning-files').getByTestId('file-page').count()) >= 1, 'the explanation PDF is drawn in the page');
  await p.getByTestId('hw-question-files').getByTestId('file-open').click(); await p.waitForTimeout(2000);
  ok((await p.getByTestId('hw-question-files').getByTestId('file-page').count()) >= 1, 'the questions PDF opens in the page');
  await p.screenshot({ path: OUT + '/own-4-student.png', fullPage: true });
  await p.getByTestId('hw-text').fill('1. Yo soy de Londres. 2. ¿Tú eres de Madrid?');
  await p.getByTestId('hw-submit').click(); await p.waitForTimeout(1500);
  ok(await p.getByTestId('hw-submitted').isVisible(), 'Sam hands in his answers');

  // The AI reader (the demo's sample stand-in): a Word file of questions becomes exercises Dina checks, previews and assigns.
  await asActor(p, 'dina');
  await p.setViewportSize({ width: 1280, height: 900 });
  const W2 = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const { zipSync: zip2, strToU8: u8 } = require('fflate');
  const para = (t) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`;
  require('fs').writeFileSync(OUT + '/Preguntas.docx', Buffer.from(zip2({
    '[Content_Types].xml': u8('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
    '_rels/.rels': u8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
    'word/document.xml': u8(`<?xml version="1.0" encoding="UTF-8"?><w:document ${W2}><w:body>${para('1. ___ somos de Leeds.')}${para('2. ___ es mi hermana.')}${para('3. Escribe una frase con ellos.')}</w:body></w:document>`),
  })));
  await p.goto(BASE + '#/teach/homework'); await p.waitForTimeout(500);
  await p.goto(BASE + '#/teach/student/demo-sam'); await p.waitForTimeout(1500);
  await p.getByRole('button', { name: 'Assign homework' }).first().click(); await p.waitForTimeout(700);
  await p.getByTestId('hw-mode-own').click(); await p.waitForTimeout(400);
  ok(await p.getByTestId('ai-reader').isVisible(), 'the AI reader is on the own-homework side');
  await p.getByTestId('hw-learning-input').setInputFiles(OUT + '/Los pronombres.pdf'); await p.waitForTimeout(900);
  await p.getByTestId('hw-questions-input').setInputFiles(OUT + '/Preguntas.docx'); await p.waitForTimeout(2500);
  ok((await p.getByTestId('ai-item').count()) === 3, 'it reads the upload by itself and lists three questions');
  ok((await p.locator('#hw-title').inputValue()) === 'Preguntas' && (await p.locator('#hw-instructions').inputValue()).length > 10, 'it fills the title and the instructions');
  ok(await p.getByTestId('ai-notes').isVisible(), 'it lists what to check');
  await p.getByTestId('hw-assign-submit').click({ noWaitAfter: true }); await p.waitForTimeout(600); if (await p.getByTestId('hw-sent-done').count()) { await p.getByTestId('hw-sent-done').click(); await p.waitForTimeout(400); }
  ok(/Question 1 has no answer yet/.test(await p.getByRole('alert').last().innerText()), 'a gap with no answer cannot be assigned');
  await p.getByTestId('ai-item-answer').nth(0).fill('Nosotros');
  await p.getByTestId('ai-item-answer').nth(1).fill('Él');
  // The third becomes a choice. A blank line is not an option, and the right answer must be one of the options.
  await p.getByLabel('Type of question 3').selectOption('choice'); await p.waitForTimeout(200);
  await p.getByTestId('ai-item-options').fill('Ellos\nNosotros\n');
  await p.getByTestId('hw-assign-submit').click({ noWaitAfter: true }); await p.waitForTimeout(500); if (await p.getByTestId('hw-sent-done').count()) { await p.getByTestId('hw-sent-done').click(); await p.waitForTimeout(400); }
  ok(/Question 3: choose the right answer/.test(await p.getByRole('alert').last().innerText()), 'a choice with no right answer picked cannot be assigned');
  await p.getByTestId('ai-item-answer').nth(2).selectOption('Ellos');
  await p.getByTestId('ai-item-options').fill('Ellas\nNosotros\n'); await p.waitForTimeout(200);
  ok((await p.getByTestId('ai-item-answer').nth(2).inputValue()) === '' && await p.getByTestId('ai-item-needs').isVisible(), 'changing the options away from the right answer clears it and says so');
  await p.getByTestId('ai-item-options').fill('Ellos\nNosotros\n'); await p.getByTestId('ai-item-answer').nth(2).selectOption('Ellos');
  // Going back to the two choices and returning keeps the checked draft: nothing is read again.
  await p.getByTestId('hw-mode-back').click(); await p.waitForTimeout(300); await p.getByTestId('hw-mode-own').click(); await p.waitForTimeout(1500);
  ok((await p.getByTestId('ai-item').count()) === 3 && (await p.getByTestId('ai-item-answer').nth(0).inputValue()) === 'Nosotros', 'leaving the form’s first step and coming back keeps the corrected draft');
  await p.getByTestId('hw-preview-toggle').click(); await p.waitForTimeout(500);
  ok((await p.getByTestId('preview-item').count()) === 3 && /somos de Leeds/.test(await p.getByTestId('student-preview-frame').innerText()), 'the student view shows the three questions');
  ok((await p.getByTestId('preview-item').nth(2).locator('span[lang="es"]').count()) === 2, 'with two options on the choice, not a blank third');
  ok(await p.getByTestId('preview-original').isVisible(), 'and the original worksheet, which the student is given too');
  await p.getByTestId('ai-original').uncheck(); await p.waitForTimeout(300);
  ok(!(await p.getByTestId('preview-original').count()), 'unless she unticks it (a file that shows the answers)');
  await p.getByTestId('ai-original').check(); await p.waitForTimeout(200);
  const frame = await p.getByTestId('student-preview-frame').boundingBox();
  ok(Math.round(frame.width) === 375, 'at the width of a phone');
  await p.getByTestId('student-preview').scrollIntoViewIfNeeded(); await p.screenshot({ path: OUT + '/own-7-ai.png', fullPage: true });
  await p.getByTestId('hw-assign-submit').click({ noWaitAfter: true }); await p.waitForTimeout(1800); if (await p.getByTestId('hw-sent-done').count()) { await p.getByTestId('hw-sent-done').click(); await p.waitForTimeout(400); }
  ok(!(await p.getByTestId('hw-mode-back').count()), 'assigned');
  // The teacher just uses it: no switch and no choice of students on her screen (those are the administrator's).
  await p.getByRole('button', { name: 'Assign homework' }).first().click(); await p.waitForTimeout(700);
  await p.getByTestId('hw-mode-own').click(); await p.waitForTimeout(400);
  ok(await p.getByTestId('ai-reader').isVisible() && !(await p.getByTestId('ai-turn-off').count()) && !(await p.getByTestId('ai-students-change').count()), 'the teacher’s panel has no off switch and no choice of students');
  await p.getByRole('group', { name: 'Students', exact: true }).getByRole('button', { name: 'Anneka' }).click(); await p.waitForTimeout(300);
  await p.getByTestId('hw-questions-input').setInputFiles(OUT + '/Preguntas.docx'); await p.waitForTimeout(2500);
  ok((await p.getByTestId('ai-item').count()) === 3, 'it reads for any student: with Sam and Anneka chosen the upload is read');
  await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  // Sam does the AI-made exercises.
  await asActor(p, 'sam');
  await p.goto(BASE + '#/student/homework'); await p.waitForTimeout(1500);
  const aiCard = p.locator('article', { hasText: 'Preguntas' }).first();
  ok(/3 questions from your teacher, with an explanation to read first/.test(await aiCard.innerText()), 'Sam’s card says what it is');
  await aiCard.locator('[data-testid^="hw-start-"]').click(); await p.waitForTimeout(2500);
  ok(await p.getByTestId('material-files').isVisible() && (await p.getByTestId('file-page').count()) >= 1, 'he is shown the explanation first');
  await p.locator('[data-testid^="hw-start-"]').first().click(); await p.waitForTimeout(800);
  ok(await p.getByTestId('material-runner').isVisible(), 'then the exercises start');
  ok(await p.getByTestId('material-files-again').isVisible(), 'with the teacher’s files still within reach');
  await p.screenshot({ path: OUT + '/own-8-ai-student.png', fullPage: true });
  await p.getByTestId('material-typed').fill('nosotros'); await p.getByTestId('material-check').click(); await p.waitForTimeout(500);
  ok(/Eso es/.test(await p.getByTestId('material-feedback').innerText()) && !(await p.getByTestId('material-accent').count()), 'a right answer is right');
  await p.getByTestId('material-next').click(); await p.waitForTimeout(500);
  await p.getByTestId('material-typed').fill('el'); await p.getByTestId('material-check').click(); await p.waitForTimeout(500);
  ok(/Mind the accent/.test(await p.getByTestId('material-feedback').innerText()) && (await p.getByTestId('material-accent').innerText()) === 'Él', 'a missing accent counts as right but is pointed out');
  await p.getByTestId('material-next').click(); await p.waitForTimeout(500);
  ok((await p.getByRole('group', { name: 'Choose the answer' }).getByRole('button').count()) === 2, 'the choice shows its two options');
  await p.getByRole('group', { name: 'Choose the answer' }).getByRole('button', { name: 'Ellos' }).click(); await p.waitForTimeout(500);
  await p.getByTestId('material-next').click(); await p.waitForTimeout(1800);
  ok(/3\/3 correct/.test(await p.getByTestId('hw-submitted').innerText()), 'and it hands in, three out of three');

  // The learning bank: always there.
  await p.goto(BASE + '#/student/learning'); await p.waitForTimeout(1500);
  ok((await p.getByTestId('student-learning').getByTestId('file-card').count()) === 5, 'Sam’s learning bank holds its files');
  await p.getByTestId('file-card').filter({ hasText: 'Los pronombres' }).first().getByTestId('file-open').click(); await p.waitForTimeout(2000);
  ok((await p.getByTestId('file-page').count()) >= 1, 'an explanation opens from the bank');
  await p.getByTestId('file-card').filter({ hasText: 'Ser y estar' }).getByTestId('file-open').click(); await p.waitForTimeout(800);
  ok(await p.getByTestId('file-image').isVisible(), 'a photo opens too');
  await p.getByTestId('file-card').filter({ hasText: 'Tabla de pronombres' }).getByTestId('file-open').click(); await p.waitForTimeout(2500);
  ok(/nosotros/.test(await p.getByTestId('file-word').innerText()) && (await p.getByTestId('file-word').locator('table').count()) === 1, 'a Word file is shown in the page with its table');
  ok((await p.getByTestId('file-card').filter({ hasText: 'Foto de la pizarra' }).innerText()).includes('Photo'), 'the JPEG with no type is taken as a photo');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.getByTestId('file-card').filter({ hasText: 'Tabla de pronombres' }).getByTestId('file-download').first().click()]);
  ok(dl.suggestedFilename() === 'Tabla de pronombres.docx', 'Download saves the file under its own name: ' + dl.suggestedFilename());
  await p.screenshot({ path: OUT + '/own-5-bank.png', fullPage: true });

  // Dina deletes the homework: the explanation stays in the bank. She can mark the answers first.
  await asActor(p, 'dina');
  await p.setViewportSize({ width: 1280, height: 900 });
  await p.goto(BASE + '#/teach/homework'); await p.waitForTimeout(1500);
  ok(await p.getByText('Ejercicios').count() > 0, 'the handed-in homework reaches Dina');

  // A phone and an iPad: the sheet fits the visible window.
  for (const [name, w, h] of [['phone', 390, 700], ['ipad', 1024, 700]]) {
    await p.setViewportSize({ width: w, height: h });
    await p.goto(BASE + '#/teach/homework'); await p.waitForTimeout(500);
    await p.goto(BASE + '#/teach/student/demo-sam'); await p.waitForTimeout(1200);
    await p.getByRole('button', { name: 'Assign homework' }).first().click(); await p.waitForTimeout(700);
    await p.getByTestId('hw-mode-list').click(); await p.waitForTimeout(400);
    const d = p.getByRole('dialog'); const r = await d.boundingBox();
    ok(r.y >= 0 && r.y + r.height <= h, `${name}: the sheet is inside the window (${Math.round(r.y)} to ${Math.round(r.y + r.height)} of ${h})`);
    await d.evaluate((el) => el.scrollTo(0, el.scrollHeight)); await p.waitForTimeout(300);
    const btn = await p.getByTestId('hw-assign-submit').boundingBox();
    ok(btn && btn.y + btn.height <= h - 30, `${name}: the Assign button scrolls clear of the bottom (ends at ${btn && Math.round(btn.y + btn.height)})`);
    await p.screenshot({ path: `${OUT}/own-6-${name}.png` });
  }
  ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close();
})();
