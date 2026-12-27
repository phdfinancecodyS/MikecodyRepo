import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { eq } from 'drizzle-orm'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { connect, type Db } from '@/db/client'
import { companies, events, payments, spend } from '@/db/schema'
import { seed, SEED_COMPANIES } from '@/db/seed'
import { getDashboard } from '@/lib/dashboard'

const now = new Date('2026-03-01T00:00:00Z')
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000)
let db: Db
let dir: string

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'company-factory-'))
  db = connect(`file:${join(dir, 'test.db')}`)
  await migrate(db, { migrationsFolder: './drizzle' })
  await seed(db)
})
afterEach(() => {
  db.$client.close()
  rmSync(dir, { recursive: true, force: true })
})

const find = async (slug: string) => (await getDashboard(db, now)).rows.find((r) => r.slug === slug)!
const pay = (companyId: number, n: number, status: 'paid' | 'refunded' = 'paid') =>
  db.insert(payments).values(Array.from({ length: n }, (_, i) => ({ companyId, amountCents: 2500, status, stripeId: `${companyId}-${status}-${i}` })))

test('seeds 10 drafts in launch order with no verdicts', async () => {
  const { rows, totalSpentCents } = await getDashboard(db, now)
  expect(rows.map((r) => r.name)).toEqual([
    'Card to Business', 'Money Hunter', 'One-Time App', 'Drawing to Toy', 'Fence Cam',
    'Garage to Cash', 'Haggle', 'Notes In, Report Out', 'Truth Score', 'Sketch to Product',
  ])
  expect(rows.every((r) => r.status === 'draft' && r.verdict === null)).toBe(true)
  expect(totalSpentCents).toBe(0)
})

test('seeding again adds nothing and keeps edits', async () => {
  await db.update(companies).set({ name: 'Renamed' }).where(eq(companies.slug, 'haggle'))
  expect(await seed(db)).toBe(0)
  expect((await find('haggle')).name).toBe('Renamed')
})

test('totals are not multiplied, repeat visits count once, refunds do not count', async () => {
  const { id } = await find('haggle')
  await db.update(companies).set({ status: 'live', launchedAt: daysAgo(10) }).where(eq(companies.id, id))
  await db.insert(events).values([
    { companyId: id, type: 'visit', visitorId: 'a' }, { companyId: id, type: 'visit', visitorId: 'a' },
    { companyId: id, type: 'visit', visitorId: 'b' }, { companyId: id, type: 'signup', visitorId: 'b' },
  ])
  await pay(id, 4)
  await pay(id, 1, 'refunded')
  await db.insert(spend).values([
    { companyId: id, amountCents: 100_00, channel: 'ads', spentOn: '2026-02-20' },
    { companyId: id, amountCents: 50_00, channel: 'ads', spentOn: '2026-02-21' },
  ])
  expect(await find('haggle')).toMatchObject({
    daysLive: 10, visits: 2, signups: 1, paid: 4, spentCents: 150_00, costPerPaidCents: 37_50,
    verdict: { verdict: 'KEEP TESTING' },
  })
  expect((await getDashboard(db, now)).totalSpentCents).toBe(150_00)
})

test('a second round gets a fresh limit, but old spend still counts toward the cap', async () => {
  const { id } = await find('haggle')
  await db.update(companies).set({ status: 'live', launchedAt: daysAgo(5), round: 2 }).where(eq(companies.id, id))
  await pay(id, 2)
  await db.insert(spend).values([
    { companyId: id, round: 1, amountCents: 500_00, channel: 'ads', spentOn: '2026-01-20' },
    { companyId: id, round: 2, amountCents: 100_00, channel: 'ads', spentOn: '2026-02-27' },
  ])
  expect(await find('haggle')).toMatchObject({ spentCents: 600_00, verdict: { verdict: 'KEEP TESTING' } })
})

test('the same Stripe payment cannot be stored twice', async () => {
  const { id } = await find('haggle')
  await pay(id, 1)
  await expect(pay(id, 1)).rejects.toThrow()
})

test('seed copy has no em dashes, and a deposit never exceeds the price', () => {
  expect(JSON.stringify(SEED_COMPANIES)).not.toMatch(/[\u2013\u2014]/)
  for (const c of SEED_COMPANIES) expect(c.depositCents).toBeLessThanOrEqual(c.priceCents)
})
