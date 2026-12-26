import { createHmac, createHash, timingSafeEqual } from 'node:crypto';

const hmac = (key, text) => createHmac('sha256', key).update(text).digest();
export const sha256 = (s) => createHash('sha256').update(s).digest('hex');
export const same = (a, b) => timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)));

/**
 * A 144-bit unguessable link token. Only its hash is stored, and it can be
 * rebuilt from the server secret, so a retried text carries the same link.
 */
export const linkToken = (cfg, recipientId) =>
  hmac(cfg.secret, `link:${recipientId}`).subarray(0, 18).toString('base64url');

const COOKIE = 'foreman';
const MAX_AGE = 30 * 24 * 3600;
// Changing the passcode signs everyone out.
const sessionKey = (cfg) => hmac(cfg.secret, `session:${cfg.passcode}`);

export function setSession(cfg, res, name) {
  const payload = Buffer.from(JSON.stringify({ name, exp: Date.now() + MAX_AGE * 1000 })).toString('base64url');
  const sig = hmac(sessionKey(cfg), payload).toString('base64url');
  res.cookie(COOKIE, `${payload}.${sig}`, {
    httpOnly: true, sameSite: 'strict', secure: cfg.baseUrl.startsWith('https://'), maxAge: MAX_AGE * 1000,
  });
}
export const clearSession = (res) => res.clearCookie(COOKIE);

export function readSession(cfg, req) {
  const raw = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  const [payload, sig] = (raw || '').split('.');
  if (!payload || !sig || !same(sig, hmac(sessionKey(cfg), payload).toString('base64url'))) return null;
  const s = JSON.parse(Buffer.from(payload, 'base64url').toString());
  return s.exp > Date.now() ? s : null;
}

export function rateLimit(max, windowMs, keyOf) {
  const hits = new Map();
  setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (v.until < now) hits.delete(k); }, windowMs).unref();
  return (req, res, next) => {
    const key = keyOf(req), now = Date.now();
    let h = hits.get(key);
    if (!h || h.until < now) hits.set(key, h = { n: 0, until: now + windowMs });
    if (++h.n > max) return res.status(429).json({ error: 'too_many' });
    next();
  };
}
