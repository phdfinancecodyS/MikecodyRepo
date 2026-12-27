import { asc, count, countDistinct, eq, sql, sum } from 'drizzle-orm'
import type { Db } from '../db/client.ts'
import { companies, events, payments, spend, type CompanyStatus } from '../db/schema.ts'
import { daysLive, getVerdict, type VerdictResult } from './verdict.ts'

export type DashboardRow = {
  id: number
  slug: string
  name: string
  customer: string
  promise: string
  offer: string
  status: CompanyStatus
  round: number
  daysLive: number | null
  visits: number
  signups: number
  paid: number
  spentCents: number
  costPerPaidCents: number | null
  /** Null until the company is launched, and once it is killed. */
  verdict: VerdictResult | null
}

const TESTING: CompanyStatus[] = ['live', 'fixing', 'scaling']

export async function getDashboard(db: Db, now = new Date()) {
  // Counted table by table. One big join would multiply the totals.
  const [list, eventCounts, paidCounts, spendTotals] = await Promise.all([
    db.select().from(companies).orderBy(sql`${companies.launchOrder} is null`, asc(companies.launchOrder), asc(companies.id)),
    db.select({ companyId: events.companyId, type: events.type, n: countDistinct(events.visitorId) })
      .from(events).groupBy(events.companyId, events.type),
    db.select({ companyId: payments.companyId, n: count() })
      .from(payments).where(eq(payments.status, 'paid')).groupBy(payments.companyId),
    db.select({ companyId: spend.companyId, round: spend.round, cents: sum(spend.amountCents).mapWith(Number) })
      .from(spend).groupBy(spend.companyId, spend.round),
  ])

  const people = (companyId: number, type: string) =>
    eventCounts.find((e) => e.companyId === companyId && e.type === type)?.n ?? 0

  const rows = list.map((c): DashboardRow => {
    const paid = paidCounts.find((p) => p.companyId === c.id)?.n ?? 0
    const spends = spendTotals.filter((s) => s.companyId === c.id)
    const spentCents = spends.reduce((total, s) => total + s.cents, 0)
    const roundCents = spends.find((s) => s.round === c.round)?.cents ?? 0
    const days = c.launchedAt ? daysLive(c.launchedAt, now) : null
    return {
      id: c.id, slug: c.slug, name: c.name, customer: c.customer, promise: c.promise, offer: c.offer,
      status: c.status, round: c.round,
      daysLive: days,
      visits: people(c.id, 'visit'),
      signups: people(c.id, 'signup'),
      paid,
      spentCents,
      costPerPaidCents: paid > 0 ? Math.round(spentCents / paid) : null,
      verdict: days !== null && TESTING.includes(c.status)
        ? getVerdict({ paid, spentCents: roundCents, daysLive: days, alreadyFixed: c.round > 1 })
        : null,
    }
  })

  return { rows, totalSpentCents: rows.reduce((total, r) => total + r.spentCents, 0) }
}
