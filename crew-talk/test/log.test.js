import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { boot } from './helpers.js';
import { SmsRejected } from '../src/sms.js';

const setup = async (t, opts) => { const s = await boot(opts); t.after(s.close); await s.login(); return s; };
const pdfText = (buf) => execFileSync('pdftotext', ['-layout', '-', '-'], { input: buf }).toString();

test('log has both texts, who confirmed and when, and questions', async (t) => {
  const s = await setup(t);
  const luis = await s.worker('Luis Muñoz', '5552013344'), ana = await s.worker('Ana', '5552013345');
  await s.message([luis.id, ana.id], { original: 'Cut at 12 1/2 inches', translation: 'Corten a 12 1/2 pulgadas' }); await s.jobs.kick();
  const tok = s.texts.find((x) => x.to.endsWith('3344')).body.split('#')[1];
  // Tapped an hour ago without signal; the server keeps both times.
  s.db.exec('UPDATE messages SET created_at = created_at - 7200000');
  const tapped = Date.now() - 3600_000;
  await s.link('POST', '/confirm', tok, { json: { tappedAt: tapped } });
  await s.link('POST', '/confirm', tok, { json: { tappedAt: tapped + 5 } });
  const q = randomUUID(); await s.link('PUT', `/questions/${q}`, tok, { body: '¿Dónde está?', headers: { 'content-type': 'audio/webm' } }); await s.jobs.kick();

  const [m] = (await s.call('GET', '/api/log?days=7')).data;
  assert.equal(m.foreman, 'Sam'); assert.equal(m.original, 'Cut at 12 1/2 inches'); assert.equal(m.translation, 'Corten a 12 1/2 pulgadas');
  const [a, l] = m.recipients;
  assert.equal(a.name, 'Ana'); assert.equal(a.confirmedAt, null);
  assert.equal(l.confirmedAt, tapped); assert.ok(l.confirmReceivedAt > tapped + 3_500_000);
  assert.equal(l.questions[0].translation, 'EN(¿Dónde está?)');
  const audio = await s.call('GET', `/api/questions/${q}/audio`);
  assert.equal(audio.buf.toString(), '¿Dónde está?'); assert.match(audio.headers.get('content-type'), /audio\/webm/);

  const pdf = await s.call('GET', '/api/log.pdf?days=7&tz=America/Chicago');
  assert.match(pdf.headers.get('content-type'), /pdf/);
  const txt = pdfText(pdf.buf);
  for (const want of ['Cut at 12 1/2 inches', 'Corten a 12 1/2 pulgadas', 'Luis Muñoz: Got it', 'received', 'Ana: Not confirmed', '¿Dónde está?', 'America/Chicago', 'Page 1 of 1']) assert.ok(txt.includes(want), `${want}\n${txt}`);
  assert.match(txt, /Cut at 12 1\/2 inches\s+Corten a 12 1\/2 pulgadas/, 'side by side');
  assert.match(pdfText((await s.call('GET', '/api/log.pdf?lang=es&tz=nonsense')).buf), /Sin confirmar/);
});

test('a fake phone clock cannot confirm before the message or in the future', async (t) => {
  const s = await setup(t); const w = await s.worker('Luis', '5552013344');
  for (const [i, tappedAt] of [1, Date.now() + 1e8, 'x'].entries()) {
    await s.message([w.id]); await s.jobs.kick(); const before = Date.now();
    await s.link('POST', '/confirm', s.token(i), { json: { tappedAt } });
    const r = (await s.call('GET', '/api/log')).data.flatMap((m) => m.recipients).find((x) => x.confirmReceivedAt >= before);
    assert.ok(Math.abs(r.confirmedAt - r.confirmReceivedAt) < 50);
  }
});

test('long logs and very long messages lose nothing in the PDF', async (t) => {
  const s = await setup(t); const w = await s.worker('Luis', '5552013344');
  for (let i = 0; i < 40; i++) await s.message([w.id], { original: `Task number ${i}.`, translation: `Tarea número ${i}.` });
  const long = (p, max) => Array.from({ length: 400 }, (_, i) => `${p}${i}`).join(' ').slice(0, max);
  assert.equal((await s.message([w.id], { original: `${long('w', 1900)} ENDORIG`, translation: `${long('palabra', 3900)} ENDTRANS` })).status, 201);
  const txt = pdfText((await s.call('GET', '/api/log.pdf?days=0')).buf);
  for (let i = 0; i < 40; i++) assert.ok(txt.includes(`Task number ${i}.`) && txt.includes(`Tarea número ${i}.`));
  assert.ok(txt.includes('ENDORIG') && txt.includes('ENDTRANS'));
  const pages = Number(txt.match(/Page 1 of (\d+)/)[1]);
  assert.ok(pages >= 4 && pages <= 8, `${pages} pages`); assert.equal(txt.split('\f').length - 1, pages, 'no blank extra pages');
});

test('log, PDF and recordings need the foreman sign-in; failed texts can be sent again', async (t) => {
  let bad = true; const s = await setup(t, { sms: { send: async () => { if (bad) throw new SmsRejected('no'); return 'SM'; } } });
  const w = await s.worker('Luis', '5552013344'); await s.message([w.id]); await s.jobs.kick();
  const r = () => s.db.prepare('SELECT * FROM recipients').get();
  assert.equal(r().sms_status, 'failed'); bad = false;
  await s.call('POST', `/api/recipients/${r().id}/retry`); await s.jobs.kick(); assert.equal(r().sms_status, 'sent');
  s.cfg.smsMode = 'live'; assert.equal((await s.call('GET', '/api/log')).data[0].recipients[0].testLink, undefined);
  s.logout();
  for (const u of ['/api/log', '/api/log.pdf', `/api/questions/${randomUUID()}/audio`]) assert.equal((await s.call('GET', u)).status, 401);
});
