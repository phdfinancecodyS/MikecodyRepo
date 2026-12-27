import { beforeEach, expect, test, vi } from 'vitest'
import { checkPassword, createToken, isValidToken, SESSION_SECONDS } from '@/lib/session'

beforeEach(() => {
  vi.stubEnv('ADMIN_PASSWORD', 'right')
  vi.stubEnv('SESSION_SECRET', 'x'.repeat(32))
})

test('password check', () => {
  expect(checkPassword('right')).toBe(true)
  expect(checkPassword('wrong')).toBe(false)
  expect(checkPassword('')).toBe(false)
})

test('tokens expire and cannot be edited', () => {
  const token = createToken(0)
  expect(isValidToken(token, SESSION_SECONDS * 1000 - 1)).toBe(true)
  expect(isValidToken(token, SESSION_SECONDS * 1000)).toBe(false)
  expect(isValidToken(`9${token}`, 0)).toBe(false)
  for (const bad of [undefined, '', '.', 'a.b', `${token}.x`]) expect(isValidToken(bad, 0)).toBe(false)
})

test('changing the password signs everyone out', () => {
  const token = createToken()
  vi.stubEnv('ADMIN_PASSWORD', 'new')
  expect(isValidToken(token)).toBe(false)
})

test('missing settings lock the door', () => {
  const token = createToken()
  vi.stubEnv('ADMIN_PASSWORD', '')
  expect(checkPassword('')).toBe(false)
  expect(isValidToken(token)).toBe(false)
})
