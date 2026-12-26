// Drives the real app in phone-sized Chromium with a fake microphone. Needs Playwright (not a dependency of the app).
// Usage: npm run test:phone [screenshot folder]
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { boot, PASS } from './helpers.js';
import { createAi } from '../src/ai.js';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const shots = process.argv[2]; if (shots) mkdirSync(shots, { recursive: true });
const step = (s) => console.log('ok -', s);

const demo = createAi({ openaiKey: '', googleTtsKey: '' });
const ai = { ...demo };
const s = await boot({ ai });
const stop = s.jobs.start();
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const problems = [];
async function phone(name, url) {
  const ctx = await browser.newContext({ ...devices['iPhone SE'], defaultBrowserType: undefined, permissions: ['microphone'], locale: 'en-US' });
  ctx.setDefaultTimeout(8000);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(`${name}: ${m.text()}`); });
  await page.goto(url);
  page.shot = async (n) => {
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(wide <= 0, `${n} scrolls sideways`);
    if (shots) await page.screenshot({ path: `${shots}/${n}.png` });
  };
  page.hold = async (sel, ms) => { const b = await page.locator(sel).boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(ms); };
  return { ctx, page };
}
const base = `http://localhost:${s.port}`;

try {
  const f = await phone('foreman', base), F = f.page;
  await F.fill('#name', 'Sam'); await F.fill('#passcode', 'wrong-one'); await F.click('.go');
  await F.getByText('Wrong passcode').waitFor();
  await F.shot('01-sign-in');
  await F.fill('#passcode', PASS); await F.click('.go'); await F.getByText('Wrong passcode').waitFor({ state: 'detached' });
  await F.getByRole('button', { name: 'Crew', exact: true }).click();
  for (const [n, p] of [['Luis', '555-201-3344'], ['Ana', '555-201-3345']]) {
    await F.fill('#w-name', n); await F.fill('#w-phone', p); await F.click('form .go'); await F.getByRole('heading', { name: n }).waitFor();
  }
  await F.shot('02-crew');
  step('foreman signs in and adds crew');

  await F.getByRole('button', { name: 'Talk', exact: true }).click();
  await F.shot('03-talk');
  await F.hold('#record', 1500); await F.getByText('Talk now').waitFor(); await F.shot('04-recording'); await F.mouse.up();
  await F.waitForSelector('#original');
  assert.match(await F.inputValue('#original'), /^Move the ladder/); assert.match(await F.inputValue('#translation'), /^Muevan/);
  assert.ok(await F.isDisabled('#send'), 'cannot send with nobody picked');
  await F.getByRole('button', { name: 'Everyone' }).click();
  await F.shot('05-review');
  step('hold to record shows text and translation');

  await F.fill('#original', 'Move the ladder to the west side.');
  assert.ok(await F.isDisabled('#send'), 'cannot send while the translation is out of date');
  await F.waitForFunction(() => document.querySelector('#translation').value.includes('west'));
  await F.click('#send'); await F.getByText('✓ Sent to').waitFor(); await F.shot('06-sent');
  step('edit updates the translation before sending');

  const link = await F.getByRole('link', { name: 'Open as Luis' }).getAttribute('href');
  const w = await phone('worker', base + link.slice(link.indexOf('/w#'))), W = w.page;
  await W.getByRole('button', { name: 'Español' }).waitFor(); await W.shot('07-language');
  await W.getByRole('button', { name: 'Español' }).click();
  await W.locator('#got-it').waitFor(); await W.shot('08-message');
  for (const sel of ['.said', '.other']) assert.ok(await W.locator(sel).evaluate((n) => n.getBoundingClientRect().top < document.querySelector('.dock').getBoundingClientRect().top - 20), `${sel} visible without scrolling`);
  assert.equal(await W.getByText('Español · Traducción').count(), 1); assert.equal(await W.getByText('English · Original').count(), 1);
  // Headless Chromium has no voices, so check what the phone would be asked to say.
  await W.evaluate(() => { window.said = []; speechSynthesis.getVoices = () => []; speechSynthesis.speak = (u) => said.push([u.lang, u.text]); });
  await W.click('#listen');
  const said = await W.evaluate(() => said);
  assert.equal(said[0][0], 'es-US'); assert.match(said[0][1], /west/); await W.click('#listen');
  step('worker opens link, picks a language, sees both texts, listens');

  await W.waitForFunction(() => navigator.serviceWorker.controller);
  await w.ctx.setOffline(true);
  await W.click('#got-it'); await W.locator('#confirm-waiting').waitFor();
  await W.hold('#ask', 1500); await W.mouse.up(); await W.getByText('Pregunta guardada').waitFor(); await W.shot('09-worker-no-signal');
  assert.equal(s.db.prepare('SELECT count(*) n FROM recipients WHERE confirmed_at IS NOT NULL').get().n, 0);
  await W.reload(); await W.locator('#confirm-waiting').waitFor();
  await W.getByText('Pregunta guardada').waitFor();
  step('with no signal the answer and question are kept, even after reloading');
  await w.ctx.setOffline(false);
  await W.locator('#confirmed').waitFor({ timeout: 15000 }); await W.getByText('Tu jefe puede ver').waitFor({ timeout: 20000 }); await W.shot('10-worker-done');
  assert.equal(s.db.prepare('SELECT count(*) n FROM recipients WHERE confirmed_at IS NOT NULL').get().n, 1);
  assert.equal(s.db.prepare('SELECT count(*) n FROM questions').get().n, 1);
  await W.reload(); await W.locator('#confirmed').waitFor();
  assert.equal(await W.getByRole('button', { name: 'Español' }).count(), 0, 'language is not asked twice');
  step('both arrive once when signal returns');

  await F.getByRole('button', { name: 'New message' }).click();
  await F.waitForFunction(() => navigator.serviceWorker.controller);
  await f.ctx.setOffline(true);
  await F.hold('#record', 1500); await F.mouse.up(); await F.getByText('Waiting for signal').waitFor(); await F.shot('11-foreman-no-signal');
  const inView = (page, sel) => page.locator(sel).evaluate((n) => { const b = n.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight && n.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)); });
  assert.ok(await inView(F, '#record'), 'record button stays reachable');
  await F.reload(); await F.getByText('Waiting for signal').waitFor();
  await f.ctx.setOffline(false);
  await F.waitForSelector('#original', { timeout: 15000 });
  await f.ctx.setOffline(true);
  await F.getByRole('button', { name: 'Luis' }).click(); await F.click('#send'); await F.getByText('On its way to').waitFor(); await F.shot('12-send-no-signal');
  await F.reload(); await F.getByText('It will send when you have signal').waitFor();
  const count = () => s.db.prepare('SELECT count(*) n FROM messages').get().n;
  assert.equal(count(), 1);
  await f.ctx.setOffline(false); await F.getByText('✓ Sent to Luis').waitFor({ timeout: 15000 });
  assert.equal(count(), 2);
  step('foreman recording and sending survive lost signal and a reload');

  await F.waitForFunction(() => document.querySelector('nav .dot')?.textContent === '1', null, { timeout: 15000 });
  await F.click('#tab-log'); await F.getByText('✓ Luis: Got it').first().waitFor(); await F.getByText('Where is the key to the truck?').waitFor();
  await F.locator('nav .dot').waitFor({ state: 'detached' });
  await F.locator('.question').scrollIntoViewIfNeeded(); await F.shot('14-log');
  const [file] = await Promise.all([F.waitForEvent('download'), F.evaluate(() => { navigator.canShare = () => false; document.querySelector('#pdf').click(); })]);
  assert.match(file.suggestedFilename(), /^message-log-.*\.pdf$/); if (shots) await file.saveAs(`${shots}/log.pdf`);
  const [audio] = await Promise.all([F.waitForResponse(/\/audio$/), F.getByRole('button', { name: 'Play' }).click()]);
  assert.ok([200, 206].includes(audio.status()));
  await F.getByRole('button', { name: 'Reply' }).click(); await F.getByText('Reply: Luis').waitFor();
  await F.hold('#record', 1200); await F.mouse.up(); await F.waitForSelector('#original');
  assert.equal((await F.textContent('#send')).trim(), 'Send to Luis');
  await F.getByRole('button', { name: 'Back' }).click(); await F.getByRole('button', { name: 'Review and send' }).waitFor();
  await F.getByRole('button', { name: 'Delete' }).click(); await F.getByRole('button', { name: 'Tap again to delete' }).click(); await F.getByRole('button', { name: 'Review and send' }).waitFor({ state: 'detached' });
  step('question badge, log, PDF, playback and reply');

  await F.hold('#record', 50); await F.mouse.up(); await F.getByText('Hold the button while you talk').waitFor();
  const small = await F.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.getBoundingClientRect().height < 48).map((b) => b.textContent));
  assert.deepEqual(small, []);
  step('quick tap explains itself; every button is big enough');

  s.db.exec('UPDATE recipients SET expires_at=1');
  await W.reload(); await W.getByText('This link has expired').waitFor();
  assert.equal(await W.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('msg:')).length), 0);
  await W.shot('13-expired');
  step('expired link shows nothing and clears the saved copy');

  assert.deepEqual(problems, []);
  console.log('All phone checks passed');
} catch (e) { console.error(e, problems); process.exitCode = 1; } finally { stop(); await browser.close(); s.close(); }
