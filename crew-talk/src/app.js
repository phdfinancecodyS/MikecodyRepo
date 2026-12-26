import express from 'express';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { clearSession, linkToken, rateLimit, readSession, same, setSession, sha256 } from './auth.js';
import { audioExt, UnusableInput } from './ai.js';
import { createJobs, workerLink } from './jobs.js';
import { readLog, writePdf } from './log.js';

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const MAX_TEXT = 2000;
const MIN = 60_000;
const ID = /^[0-9a-f-]{36}$/;
const LANGS = ['en', 'es'];

class Bad extends Error { constructor(code, status = 400) { super(code); this.status = status; } }
const text = (v, max, code) => {
  if (typeof v !== 'string' || !v.trim() || v.trim().length > max) throw new Bad(code);
  return v.trim();
};
export function cleanPhone(v) {
  const raw = String(v ?? '').trim(), digits = raw.replace(/\D/g, '');
  if (raw.startsWith('+') && digits.length >= 8 && digits.length <= 15) return `+${digits}`;
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits[0] === '1') return `+${digits}`;
  throw new Bad('bad_phone');
}

export function createApp({ cfg, db, ai, sms }) {
  const jobs = createJobs({ cfg, db, ai, sms });
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', cfg.trustProxy);

  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; media-src 'self' blob:; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex, nofollow',
      'Permissions-Policy': 'microphone=(self), camera=(), geolocation=()',
    });
    if (cfg.baseUrl.startsWith('https://')) res.set('Strict-Transport-Security', 'max-age=31536000');
    if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
    next();
  });

  const json = express.json({ limit: '50kb' });
  const audio = express.raw({ type: 'audio/*', limit: '15mb' });
  const needAudio = (req) => {
    const mime = req.headers['content-type'] || '';
    if (!Buffer.isBuffer(req.body) || !req.body.length || !audioExt(mime)) throw new Bad('bad_audio');
    return mime;
  };

  app.get('/healthz', (_req, res) => res.json({ ok: true }));

  // ---------- Foreman ----------
  app.post('/api/login', rateLimit(10, 15 * MIN, (r) => r.ip), json, (req, res) => {
    const name = text(req.body?.name, 60, 'need_name');
    if (!same(String(req.body?.passcode ?? ''), cfg.passcode)) throw new Bad('wrong_passcode', 403);
    setSession(cfg, res, name);
    res.json({ ok: true });
  });
  app.post('/api/logout', (_req, res) => { clearSession(res); res.json({ ok: true }); });

  const foreman = express.Router();
  foreman.use((req, _res, next) => {
    req.foreman = readSession(cfg, req)?.name;
    next(req.foreman ? undefined : new Bad('login', 401));
  });
  const aiLimit = rateLimit(200, 60 * MIN, (r) => r.foreman);

  foreman.get('/me', (req, res) => res.json({
    name: req.foreman, company: cfg.company, demo: ai.demo, testTexting: cfg.smsMode !== 'live', linkHours: cfg.linkHours,
  }));

  foreman.get('/workers', (_req, res) =>
    res.json(db.prepare('SELECT id, name, phone, lang FROM workers WHERE active=1 ORDER BY name COLLATE NOCASE').all()));
  foreman.post('/workers', json, (req, res) => {
    const w = { id: randomUUID(), name: text(req.body?.name, 60, 'need_name'), phone: cleanPhone(req.body?.phone) };
    if (db.prepare('SELECT 1 FROM workers WHERE phone=? AND active=1').get(w.phone)) throw new Bad('phone_taken', 409);
    db.prepare('INSERT INTO workers (id,name,phone,created_at) VALUES (?,?,?,?)').run(w.id, w.name, w.phone, Date.now());
    res.status(201).json({ ...w, lang: null });
  });
  foreman.delete('/workers/:id', (req, res) => {
    db.prepare('UPDATE workers SET active=0 WHERE id=?').run(req.params.id);
    res.json({ ok: true });
  });

  foreman.post('/transcribe', aiLimit, audio, async (req, res) => {
    const original = await ai.transcribe(req.body, needAudio(req));
    if (!original) throw new Bad('no_speech', 422);
    res.json({ original, ...await ai.translate(original) });
  });
  foreman.post('/translate', aiLimit, json, async (req, res) => {
    res.json(await ai.translate(text(req.body?.text, MAX_TEXT, 'bad_text')));
  });

  const sentInfo = (id) => ({
    id,
    recipients: db.prepare('SELECT id, worker_name AS name FROM recipients WHERE message_id=?').all(id)
      // Links are only ever shown to the foreman while texting is in test mode.
      .map((r) => ({ name: r.name, ...(cfg.smsMode !== 'live' && { testLink: workerLink(cfg, r.id) }) })),
  });
  foreman.post('/messages', json, (req, res) => {
    const b = req.body ?? {};
    if (!ID.test(b.id)) throw new Bad('bad_id');
    // The phone resends the same id when it isn't sure the first try arrived.
    if (db.prepare('SELECT 1 FROM messages WHERE id=?').get(b.id)) return res.json(sentInfo(b.id));
    const original = text(b.original, MAX_TEXT, 'bad_text');
    const translation = text(b.translation, MAX_TEXT * 2, 'bad_text');
    if (!LANGS.includes(b.sourceLang)) throw new Bad('bad_lang');
    const ids = [...new Set(Array.isArray(b.workerIds) ? b.workerIds.map(String) : [])];
    const workers = ids.map((id) => db.prepare('SELECT id,name FROM workers WHERE id=? AND active=1').get(id));
    if (!workers.length) throw new Bad('no_workers');
    if (workers.some((w) => !w)) throw new Bad('worker_gone', 409);
    const now = Date.now();
    db.tx(() => {
      db.prepare('INSERT INTO messages VALUES (?,?,?,?,?,?)').run(b.id, req.foreman, b.sourceLang, original, translation, now);
      const add = db.prepare('INSERT INTO recipients (id,message_id,worker_id,worker_name,token_hash,expires_at) VALUES (?,?,?,?,?,?)');
      for (const w of workers) {
        const id = randomUUID();
        add.run(id, b.id, w.id, w.name, sha256(linkToken(cfg, id)), now + cfg.linkHours * 3600_000);
      }
    });
    jobs.kick();
    res.status(201).json(sentInfo(b.id));
  });

  const daysOf = (req) => { const d = Number(req.query.days ?? 7); if (![0, 1, 7, 30].includes(d)) throw new Bad('bad_days'); return d; };
  foreman.get('/log', (req, res) => {
    const log = readLog(db, daysOf(req));
    if (cfg.smsMode !== 'live') for (const m of log) for (const r of m.recipients) r.testLink = workerLink(cfg, r.id);
    res.json(log);
  });
  foreman.get('/log.pdf', (req, res) => {
    const days = daysOf(req), lang = req.query.lang === 'es' ? 'es' : 'en';
    let tz = String(req.query.tz || 'UTC');
    try { new Intl.DateTimeFormat('en', { timeZone: tz }); } catch { tz = 'UTC'; }
    res.type('application/pdf').attachment(`message-log-${new Date().toLocaleDateString('sv-SE', { timeZone: tz })}.pdf`);
    writePdf(res, { company: cfg.company, log: readLog(db, days), days, tz, lang, testTexting: cfg.smsMode !== 'live' });
  });
  foreman.get('/questions/:id/audio', (req, res) => {
    const q = db.prepare('SELECT file, mime FROM questions WHERE id=?').get(req.params.id);
    if (!q) throw new Bad('not_found', 404);
    res.sendFile(q.file, { root: path.join(cfg.dataDir, 'questions'), headers: { 'Content-Type': q.mime }, cacheControl: false });
  });
  foreman.post('/recipients/:id/retry', (req, res) => {
    db.prepare(`UPDATE recipients SET sms_status='queued', sms_attempts=0, sms_next_at=0 WHERE id=? AND sms_status='failed'`).run(req.params.id);
    jobs.kick();
    res.json({ ok: true });
  });

  // ---------- Worker (private link, no password) ----------
  const worker = express.Router();
  worker.use(rateLimit(300, 5 * MIN, (r) => r.ip), (req, _res, next) => {
    const r = db.prepare(`
      SELECT r.*, w.lang, w.active, m.foreman, m.source_lang, m.original, m.translation, m.created_at
      FROM recipients r JOIN workers w ON w.id=r.worker_id JOIN messages m ON m.id=r.message_id
      WHERE r.token_hash=?`).get(sha256(String(req.headers['x-link-token'] ?? '')));
    // Same answer for unknown, expired and removed, so a link reveals nothing.
    if (!r || !r.active || r.expires_at <= Date.now()) return next(new Bad('link_expired', 410));
    req.link = r;
    next();
  });
  const LINK_KEY = (r) => r.link.id;
  // Phones can hold an answer while offline. Trust their clock only when it makes sense.
  const phoneTime = (v, r) => { const t = Number(v), now = Date.now(); return t >= r.created_at && t <= now ? Math.round(t) : now; };

  worker.get('/message', (req, res) => {
    const r = req.link;
    res.json({
      company: cfg.company, demo: ai.demo, foreman: r.foreman, workerName: r.worker_name, lang: r.lang,
      sourceLang: r.source_lang, original: r.original, translation: r.translation,
      sentAt: r.created_at, expiresAt: r.expires_at, confirmedAt: r.confirmed_tapped_at,
      questions: db.prepare(`SELECT id, status, source_lang AS sourceLang, original, translation FROM questions WHERE recipient_id=? ORDER BY recorded_at`).all(r.id),
    });
  });
  worker.post('/lang', json, (req, res) => {
    if (!LANGS.includes(req.body?.lang)) throw new Bad('bad_lang');
    db.prepare('UPDATE workers SET lang=? WHERE id=?').run(req.body.lang, req.link.worker_id);
    res.json({ ok: true });
  });
  worker.get('/speech', async (req, res) => {
    const lang = req.query.lang;
    if (!LANGS.includes(lang)) throw new Bad('bad_lang');
    const r = req.link;
    const mp3 = await ai.speak(lang === r.source_lang ? r.original : r.translation, lang)
      .catch((e) => { console.error('Voice failed:', e.message); return null; });
    if (!mp3) return res.status(204).end(); // the phone's own voice takes over
    res.type('audio/mpeg').send(mp3);
  });
  worker.post('/confirm', json, (req, res) => {
    db.prepare('UPDATE recipients SET confirmed_at=?, confirmed_tapped_at=? WHERE id=? AND confirmed_at IS NULL')
      .run(Date.now(), phoneTime(req.body?.tappedAt, req.link), req.link.id);
    res.json({ ok: true });
  });
  worker.put('/questions/:id', rateLimit(30, 60 * MIN, LINK_KEY), audio, async (req, res) => {
    const { id } = req.params;
    if (!ID.test(id)) throw new Bad('bad_id');
    const mime = needAudio(req);
    const existing = db.prepare('SELECT recipient_id FROM questions WHERE id=?').get(id);
    if (existing && existing.recipient_id !== req.link.id) throw new Bad('bad_id', 409);
    if (!existing) {
      const file = `${id}.${audioExt(mime)}`;
      await writeFile(path.join(cfg.dataDir, 'questions', file), req.body);
      db.prepare('INSERT OR IGNORE INTO questions (id,recipient_id,mime,file,created_at,recorded_at) VALUES (?,?,?,?,?,?)')
        .run(id, req.link.id, mime, file, Date.now(), phoneTime(req.headers['x-recorded-at'], req.link));
      jobs.kick();
    }
    res.status(202).json({ ok: true });
  });

  app.use('/api/w', worker);
  app.use('/api', foreman);
  app.use('/api', (_req, _res, next) => next(new Bad('not_found', 404)));

  // ---------- Pages ----------
  const version = createHash('sha256');
  for (const f of readdirSync(PUBLIC).sort()) version.update(readFileSync(path.join(PUBLIC, f)));
  const swSource = readFileSync(path.join(PUBLIC, 'sw.js'), 'utf8').replace('__VERSION__', version.digest('hex').slice(0, 12));
  app.get('/sw.js', (_req, res) => res.type('js').set('Cache-Control', 'no-cache').send(swSource));
  app.get('/w', (_req, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(PUBLIC, 'worker.html')));
  app.use(express.static(PUBLIC, { setHeaders: (res) => res.set('Cache-Control', 'no-cache') }));

  app.use((err, _req, res, _next) => {
    if (err instanceof UnusableInput) return res.status(422).json({ error: 'no_speech' });
    if (err.status && err.status < 500) {
      // Only our own errors and body-parser limits land here; an AI provider's 4xx is our outage, not the phone's fault.
      if (err instanceof Bad) return res.status(err.status).json({ error: err.message });
      if (err.type) return res.status(err.status).json({ error: 'bad_request' });
    }
    console.error(err);
    res.status(502).json({ error: 'try_again' });
  });

  return { app, jobs };
}
