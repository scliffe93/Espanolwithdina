// Sound on a phone: the voice and the beeps must start inside a tap (as iPhones require), play with the
// "playback" sound session (so the silent switch does not hide them), and come back after the phone
// interrupts sound (a call, Siri, switching apps). Speech and Web Audio are stubbed so the test can see them.
// Needs a build served on :4173. Usage: node scripts/sound-e2e.cjs <outDir>
const path = require('path'); const { execSync } = require('child_process');
const { chromium } = require(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
const BASE = 'http://localhost:4173/';
const ok = (c, l) => { console.log(c ? '✓' : '✗', l); if (!c) process.exitCode = 1; };
const stub = () => {
  window.__log = [];
  navigator.audioSession = { type: 'auto' };
  let voices = [];
  setTimeout(() => { voices = [{ name: 'Mónica', lang: 'es-ES', voiceURI: 'es1', localService: true, default: false }]; }, 4000);
  const s = window.speechSynthesis;
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  s.getVoices = () => voices;
  s.speak = (u) => { window.__log.push('speak:' + (u.text.trim() || '(warm-up)') + ':' + (navigator.userActivation.isActive ? 'in-tap' : 'no-tap') + ':' + navigator.audioSession.type); setTimeout(() => { u.onstart && u.onstart(); setTimeout(() => u.onend && u.onend(), 40); }, 5); };
  const AC = window.AudioContext;
  window.__interrupt = () => { window.__ctx.__fake = 'interrupted'; };
  window.AudioContext = class extends AC {
    constructor() { super(); window.__ctx = this; window.__log.push('ctx:' + super.state); }
    get state() { return this.__fake || super.state; }
    resume() { if (this.__fake) { this.__fake = null; window.__log.push('resumed'); } return super.resume(); }
    createOscillator() { const o = super.createOscillator(); const st = o.start.bind(o); o.start = (t) => { window.__log.push('beep:' + this.state + ':' + navigator.audioSession.type); st(t); }; return o; }
  };
};
async function answer(p) {
  // One exercise, answered any old way; returns its kind.
  const input = p.getByLabel('Your answer', { exact: true });
  if (await input.count()) { await input.fill('x'); await p.getByRole('button', { name: /^(Check|Comprobar)$/ }).tap(); return 'type'; }
  if (await p.getByText('Tap the words in order.').count()) {
    for (let k = 0; k < 20; k++) { const t = p.locator('.mt-3.flex.flex-wrap button:not(.invisible):not([disabled])'); if (!(await t.count())) break; await t.first().tap(); }
    await p.getByRole('button', { name: /^(Check|Comprobar)$/ }).tap(); return 'build';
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
        await pro.tap(); await form.tap(); await p.waitForTimeout(40);
      }
    }
    return 'match';
  }
  await p.locator('.grid.sm\\:grid-cols-2 button:not([disabled])').first().tap(); return 'options';
}

(async () => {
  const b = await chromium.launch(); const errors = [];
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })).newPage();
  await p.addInitScript(stub);
  p.on('pageerror', (e) => errors.push(String(e)));
  const take = () => p.evaluate(() => { const x = window.__log; window.__log = []; return x; });
  await p.goto(BASE + '#/demo'); await p.waitForTimeout(900); await p.getByTestId('demo-sam').tap(); await p.waitForTimeout(1500);
  let l = await take();
  ok(l.some((x) => x === 'speak:(warm-up):in-tap:playback'), 'the first tap wakes the voice, inside the tap');
  ok(l.includes('ctx:running'), 'the first tap wakes the sound effects');
  await p.goto(BASE + '#/verbs?start=1'); await p.waitForTimeout(1200); await take();
  // The phone has not listed its voices yet (they arrive after 4 s): the voice must still start inside the tap.
  await answer(p); await p.waitForTimeout(800); l = await take();
  ok(l.some((x) => /^speak:.+:in-tap:playback$/.test(x)), `an answer is spoken inside the tap, before the voice list has loaded (${l.filter((x) => x.startsWith('speak')).length} lines)`);
  ok(l.some((x) => x === 'beep:running:playback'), 'answering plays a sound, in the playback session');
  await p.evaluate(() => window.__interrupt());
  await p.getByRole('button', { name: /Continu(e|ar)/ }).tap(); await p.waitForTimeout(400);
  l = await take();
  ok(l.includes('resumed'), 'after the phone interrupts sound, the next tap brings it back');
  await answer(p); await p.waitForTimeout(800); l = await take();
  ok(l.some((x) => x === 'beep:running:playback'), 'sounds play again after the interruption');
  await p.goto(BASE + '#/settings'); await p.waitForTimeout(1200);
  const help = p.getByTestId('help-section'); if (!(await help.evaluate((d) => d.open))) await help.locator('summary').tap();
  await p.getByTestId('sound-test').tap(); await p.waitForTimeout(500); l = await take();
  ok(l.filter((x) => x.startsWith('beep:running')).length >= 3 && /volume/.test(await p.getByTestId('sound-test-result').innerText()), 'Settings: "Test the sound" plays a tune and says what to check');
  await p.getByTestId('voice-test').tap(); await p.waitForTimeout(800); l = await take();
  ok(l.some((x) => /^speak:Hola, soy Dina.*:in-tap:playback$/.test(x)), 'Settings: "Test the voice" speaks');
  // Sound off: no beeps, and the test button says so.
  await p.evaluate(() => { const c = document.querySelector('[data-testid="help-section"]'); c.scrollIntoView(); });
  const toggle = p.locator('label', { hasText: 'Sound effects' }).locator('input'); await toggle.tap(); await p.waitForTimeout(300);
  await p.getByTestId('sound-test').tap(); await p.waitForTimeout(400); l = await take();
  ok(!l.some((x) => x.startsWith('beep')) && /turned off/.test(await p.getByTestId('sound-test-result').innerText()), 'with Sound off nothing beeps, and the test says how to switch it on');
  await toggle.tap();
  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors[0] : ''}`);
  await b.close();
})();
