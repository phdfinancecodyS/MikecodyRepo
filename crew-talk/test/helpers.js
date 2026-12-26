import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { loadConfig } from '../src/config.js';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';

export const PASS = 'test-passcode';
export const fakeAi = () => ({
  demo: false,
  transcribe: async (b) => b.toString(),
  translate: async (t) => (t.startsWith('¿') ? { sourceLang: 'es', translation: `EN(${t})` } : { sourceLang: 'en', translation: `ES(${t})` }),
  speak: async () => null,
});

export async function boot({ env = {}, ai = fakeAi(), sms } = {}) {
  const dataDir = mkdtempSync(path.join(tmpdir(), 'crew-'));
  const cfg = loadConfig({ FOREMAN_PASSCODE: PASS, DATA_DIR: dataDir, ...env });
  const texts = [];
  const db = openDb(dataDir);
  const { app, jobs } = createApp({ cfg, db, ai, sms: sms ?? { send: async (to, body) => { texts.push({ to, body }); return 'SM1'; } } });
  const server = await new Promise((ok) => { const s = app.listen(0, () => ok(s)); });
  const base = `http://localhost:${server.address().port}`;
  let cookie = '';
  const call = async (method, url, { json, body, headers = {} } = {}) => {
    const res = await fetch(base + url, { method, headers: { cookie, ...(json && { 'content-type': 'application/json' }), ...headers }, body: json ? JSON.stringify(json) : body });
    const buf = Buffer.from(await res.arrayBuffer());
    let data = null; try { data = JSON.parse(buf); } catch {}
    return { status: res.status, data, buf, headers: res.headers };
  };
  const t = {
    cfg, db, jobs, texts, call, ai, port: server.address().port,
    login: async (name = 'Sam') => {
      const r = await call('POST', '/api/login', { json: { name, passcode: PASS } });
      cookie = r.headers.get('set-cookie').split(';')[0];
    },
    logout: () => { cookie = ''; },
    worker: async (name, phone) => (await call('POST', '/api/workers', { json: { name, phone } })).data,
    message: (workerIds, over = {}) => call('POST', '/api/messages', { json: { id: randomUUID(), sourceLang: 'en', original: 'Dig here', translation: 'Caven aquí', workerIds, ...over } }),
    token: (i = 0) => texts[i].body.split('#')[1],
    link: (method, url, token, opts = {}) => call(method, `/api/w${url}`, { ...opts, headers: { ...opts.headers, 'x-link-token': token } }),
    close: () => { server.close(); server.closeAllConnections(); db.close(); rmSync(dataDir, { recursive: true }); },
  };
  return t;
}
