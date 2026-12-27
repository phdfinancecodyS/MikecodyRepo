import { describe, expect, test } from 'vitest'
import { daysLive, getVerdict } from '@/lib/verdict'

const v = (paid: number, dollars: number, days: number, alreadyFixed = false) =>
  getVerdict({ paid, spentCents: Math.round(dollars * 100), daysLive: days, alreadyFixed }).verdict

describe('getVerdict', () => {
  test.each([
    // paid, dollars, days, fixed, expected
    [0, 0, 0, false, 'KEEP TESTING'],
    [0, 249.99, 29, false, 'KEEP TESTING'],
    [0, 250, 0, false, 'KILL'],
    [0, 500, 1, false, 'KILL'],
    [0, 0, 29, false, 'KEEP TESTING'],
    [0, 0, 30, false, 'KILL'],
    [1, 250, 5, false, 'KEEP TESTING'],
    [1, 499.99, 29, false, 'KEEP TESTING'],
    [1, 500, 5, false, 'FIX'],
    [1, 0, 30, false, 'FIX'],
    [4, 500, 30, false, 'FIX'],
    [4, 499.99, 29, false, 'KEEP TESTING'],
    [5, 0, 0, false, 'SCALE'],
    [5, 500, 30, false, 'SCALE'],
    [6, 900, 60, false, 'SCALE'],
    // Second round
    [4, 499.99, 29, true, 'KEEP TESTING'],
    [4, 500, 5, true, 'KILL'],
    [4, 0, 30, true, 'KILL'],
    [5, 500, 30, true, 'SCALE'],
    [0, 249.99, 29, true, 'KEEP TESTING'],
    [0, 250, 5, true, 'KILL'], // everyone from round one was refunded
  ] as const)('%i paid, $%d spent, %i days, fixed %s: %s', (paid, dollars, days, fixed, expected) => {
    expect(v(paid, dollars, days, fixed)).toBe(expected)
  })

  test('second-round KILL is checked before zero-paid KILL', () => {
    expect(getVerdict({ paid: 0, spentCents: 500_00, daysLive: 30, alreadyFixed: true }).reason).toContain('Fixed once')
  })
})

describe('daysLive', () => {
  const start = new Date('2026-01-01T12:00:00Z')
  test.each([
    ['2026-01-01T12:00:00Z', 0],
    ['2026-01-31T11:59:59Z', 29],
    ['2026-01-31T12:00:00Z', 30],
    ['2025-12-31T12:00:00Z', 0],
  ])('at %s: %i', (now, days) => expect(daysLive(start, new Date(now))).toBe(days))
  test('not launched', () => expect(daysLive(null, start)).toBe(0))
})
