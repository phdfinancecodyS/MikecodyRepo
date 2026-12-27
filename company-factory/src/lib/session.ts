import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

export const SESSION_COOKIE = 'cf_session'
export const SESSION_SECONDS = 60 * 60 * 24 * 7

function settings() {
  const password = process.env.ADMIN_PASSWORD
  const secret = process.env.SESSION_SECRET
  // Missing settings must lock the door, never open it.
  return password && secret && secret.length >= 32 ? { password, secret } : null
}

function same(a: string, b: string) {
  const hash = (s: string) => createHash('sha256').update(s).digest()
  return timingSafeEqual(hash(a), hash(b))
}

// The password is part of the key, so changing it signs everyone out.
function sign(expires: string, s: { password: string; secret: string }) {
  return createHmac('sha256', `${s.secret}:${s.password}`).update(expires).digest('base64url')
}

export function isConfigured() {
  return settings() !== null
}

export function checkPassword(attempt: string) {
  const s = settings()
  return s !== null && same(attempt, s.password)
}

export function createToken(now = Date.now()) {
  const s = settings()
  if (!s) throw new Error('ADMIN_PASSWORD and SESSION_SECRET must be set')
  const expires = String(now + SESSION_SECONDS * 1000)
  return `${expires}.${sign(expires, s)}`
}

export function isValidToken(token: string | undefined, now = Date.now()) {
  const s = settings()
  const [expires, signature, extra] = (token ?? '').split('.')
  if (!s || !expires || !signature || extra !== undefined) return false
  return same(signature, sign(expires, s)) && Number(expires) > now
}
