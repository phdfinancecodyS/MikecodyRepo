import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { boot, fakeAi, PASS } from './helpers.js';
import { loadConfig } from '../src/config.js';
import { SmsRejected } from '../src/sms.js';
import { UnusableInput } from '../src/ai.js';

const setup = async (t, opts) => { const s = await boot(opts); t.after(s.close); await s.login(); return s; };

test('foreman to worker and back', async (t) => {
  const s = await setup(t);
  const heard = await s.call('POST', '/api/transcribe', { body: 'Move the pipe', headers: { 'content-type': 'audio/webm;codecs=opus' } });
  assert.deepEqual(heard.data, { original: 'Move the pipe', sourceLang: 'en', translation: 'ES(Move the pipe)' });

  const luis = await s.worker('Luis', '(555) 201-3344'), ana = await s.worker('Ana', '555-201-3345');
  assert.equal((await s.message([luis.id, ana.id])).status, 201);
  await s.jobs.kick();
  assert.deepEqual(s.texts.map((x) => x.to).sort(), ['+15552013344', '+15552013345']);
  assert.ok(!s.texts[0].body.includes('Dig') && !s.texts[0].body.includes('Caven'), 'the text itself never contains the message');
  assert.notEqual(s.token(0), s.token(1));

  s.logout();
  const tok = s.token();
  let m = (await s.link('GET', '/message', tok)).data;
  assert.equal(m.lang, null); assert.equal(m.original, 'Dig here'); assert.equal(m.translation, 'Caven aquí'); assert.equal(m.confirmedAt, null);
  await s.link('POST', '/lang', tok, { json: { lang: 'es' } });
  await s.link('POST', '/confirm', tok, { json: {} });
  m = (await s.link('GET', '/message', tok)).data;
  assert.equal(m.lang, 'es'); assert.ok(m.confirmedAt);

  const q = randomUUID();
  const ask = () => s.link('PUT', `/questions/${q}`, tok, { body: '¿Dónde?', headers: { 'content-type': 'audio/mp4' } });
  assert.equal((await ask()).status, 202); assert.equal((await ask()).status, 202);
  await s.jobs.kick();
  m = (await s.link('GET', '/message', tok)).data;
  assert.deepEqual(m.questions, [{ id: q, status: 'ready', sourceLang: 'es', original: '¿Dónde?', translation: 'EN(¿Dónde?)' }]);
  assert.equal((await s.link('GET', '/message', s.token(1))).data.questions.length, 0, 'one worker cannot see another worker’s question');
});

test('language is picked once, then remembered for the next link', async (t) => {
  const s = await setup(t); const w = await s.worker('Luis', '5552013344');
  await s.message([w.id]); await s.jobs.kick();
  await s.link('POST', '/lang', s.token(0), { json: { lang: 'es' } });
  await s.message([w.id]); await s.jobs.kick();
  assert.equal((await s.link('GET', '/message', s.token(1))).data.lang, 'es');
  assert.match(s.texts[1].body, /mensaje nuevo de Sam/);
});

test('links: unguessable, not stored, expire, and stop when a worker is removed', async (t) => {
  const s = await setup(t); const w = await s.worker('Luis', '5552013344');
  await s.message([w.id]); await s.message([w.id]); await s.jobs.kick();
  const [a, b] = [s.token(0), s.token(1)];
  assert.ok(a.length >= 22);
  assert.ok(!JSON.stringify(s.db.prepare('SELECT * FROM recipients').all()).includes(a));
  for (const bad of ['', 'nope', a.slice(0, -1)]) assert.equal((await s.link('GET', '/message', bad)).status, 410);
  s.db.prepare('UPDATE recipients SET expires_at=?').run(Date.now() - 1);
  for (const [m, u] of [['GET', '/message'], ['POST', '/confirm'], ['GET', '/speech?lang=es']]) {
    const r = await s.link(m, u, a, m === 'POST' ? { json: {} } : {}); assert.equal(r.status, 410); assert.deepEqual(r.data, { error: 'link_expired' });
  }
  s.db.prepare('UPDATE recipients SET expires_at=?').run(Date.now() + 1e6);
  assert.equal((await s.link('GET', '/message', b)).status, 200);
  await s.call('DELETE', `/api/workers/${w.id}`);
  assert.equal((await s.link('GET', '/message', b)).status, 410);
});

test('foreman side needs the passcode; worker links do not open it', async (t) => {
  const s = await boot(); t.after(s.close);
  for (const [m, u] of [['GET', '/api/me'], ['GET', '/api/workers'], ['POST', '/api/messages'], ['POST', '/api/transcribe'], ['POST', '/api/translate']]) {
    assert.equal((await s.call(m, u)).status, 401, u);
  }
  assert.equal((await s.call('GET', '/api/me', { headers: { cookie: 'foreman=eyJuYW1lIjoieCIsImV4cCI6OTk5OTk5OTk5OTk5OX0.bad' } })).status, 401);
  for (let i = 0; i < 10; i++) assert.equal((await s.call('POST', '/api/login', { json: { name: 'x', passcode: 'guess' } })).status, 403);
  assert.equal((await s.call('POST', '/api/login', { json: { name: 'x', passcode: PASS } })).status, 429);
});

test('a resent message goes out once', async (t) => {
  const s = await setup(t); const w = await s.worker('Luis', '5552013344'); const id = randomUUID();
  assert.equal((await s.message([w.id], { id })).status, 201);
  assert.equal((await s.message([w.id], { id })).status, 200);
  await s.jobs.kick();
  assert.equal(s.texts.length, 1);
});

test('texts retry with the same link, and stop on a hard refusal', async (t) => {
  let mode = 'down'; const got = [];
  const s = await setup(t, { sms: { send: async (_to, body) => { got.push(body); if (mode === 'down') throw new Error('network'); if (mode === 'no') throw new SmsRejected('bad number'); return 'SM'; } } });
  const w = await s.worker('Luis', '5552013344'); await s.message([w.id]); await s.jobs.kick();
  const row = () => s.db.prepare('SELECT * FROM recipients').get();
  assert.equal(row().sms_status, 'queued'); assert.equal(row().sms_attempts, 1);
  mode = 'ok'; s.db.exec('UPDATE recipients SET sms_next_at=0'); await s.jobs.kick();
  assert.equal(row().sms_status, 'sent'); assert.equal(got[0], got[1]);
  mode = 'no'; s.db.exec(`UPDATE recipients SET sms_status='queued'`); await s.jobs.kick();
  assert.equal(row().sms_status, 'failed');
});

test('a question survives a translator outage; unusable audio stays playable', async (t) => {
  const ai = fakeAi(); const real = ai.transcribe; ai.transcribe = async () => { throw new Error('down'); };
  const s = await setup(t, { ai }); const w = await s.worker('Luis', '5552013344'); await s.message([w.id]); await s.jobs.kick();
  const ask = () => s.link('PUT', `/questions/${randomUUID()}`, s.token(), { body: '¿Qué?', headers: { 'content-type': 'audio/webm' } });
  await ask(); await s.jobs.kick();
  const rows = () => s.db.prepare('SELECT * FROM questions ORDER BY created_at').all();
  assert.equal(rows()[0].status, 'processing');
  ai.transcribe = real; s.db.exec('UPDATE questions SET next_at=0'); await s.jobs.kick();
  assert.equal(rows()[0].status, 'ready');
  ai.transcribe = async () => { throw new UnusableInput('x'); }; await ask(); await s.jobs.kick();
  assert.equal(rows()[1].status, 'failed');
});

test('provider errors tell the phone to retry; silence does not', async (t) => {
  const ai = fakeAi(); const s = await setup(t, { ai });
  const post = () => s.call('POST', '/api/transcribe', { body: 'x', headers: { 'content-type': 'audio/webm' } });
  for (const status of [401, 429, 500]) { ai.transcribe = async () => { throw Object.assign(new Error('secret detail'), { status }); }; const r = await post(); assert.equal(r.status, 502); assert.deepEqual(r.data, { error: 'try_again' }); }
  ai.transcribe = async () => ''; assert.equal((await post()).status, 422);
});

test('bad input is refused', async (t) => {
  const s = await setup(t); const w = await s.worker('Luis', '5552013344');
  assert.equal((await s.call('POST', '/api/workers', { json: { name: 'B', phone: '123' } })).status, 400);
  assert.equal((await s.call('POST', '/api/workers', { json: { name: 'B', phone: '+1 555 201 3344' } })).status, 409);
  assert.equal((await s.message([])).status, 400);
  assert.equal((await s.message([w.id, randomUUID()])).status, 409);
  assert.equal((await s.message([w.id], { original: ' ' })).status, 400);
  assert.equal((await s.call('POST', '/api/transcribe', { body: 'x', headers: { 'content-type': 'text/plain' } })).status, 400);
});

test('test links show in test mode only, and live mode refuses an unsafe setup', async (t) => {
  const s = await setup(t); const w = await s.worker('Luis', '5552013344');
  assert.ok((await s.message([w.id])).data.recipients[0].testLink);
  s.cfg.smsMode = 'live';
  assert.equal((await s.message([w.id])).data.recipients[0].testLink, undefined);
  assert.throws(() => loadConfig({ FOREMAN_PASSCODE: PASS, SMS_MODE: 'live' }), /OPENAI_API_KEY[\s\S]*https/);
  assert.throws(() => loadConfig({ FOREMAN_PASSCODE: 'short' }), /FOREMAN_PASSCODE/);
});

test('nothing sent to phones mentions keys', () => {
  for (const f of ['common.js', 'foreman.js', 'worker.js', 'sw.js', 'index.html']) {
    assert.doesNotMatch(readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8'), /api\.openai|twilio\.com|googleapis|_KEY|AUTH_TOKEN/);
  }
});
