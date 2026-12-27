import { sql } from 'drizzle-orm'
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

const id = () => integer('id').primaryKey({ autoIncrement: true })
const now = () => integer('created_at', { mode: 'timestamp_ms' }).notNull().default(sql`(unixepoch() * 1000)`)
const companyId = () => integer('company_id').notNull().references(() => companies.id)

export const COMPANY_STATUSES = ['draft', 'approved', 'live', 'fixing', 'scaling', 'killed'] as const
export type CompanyStatus = (typeof COMPANY_STATUSES)[number]

export const companies = sqliteTable('companies', {
  id: id(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  status: text('status', { enum: COMPANY_STATUSES }).notNull().default('draft'),
  customer: text('customer').notNull(),
  problem: text('problem').notNull(),
  promise: text('promise').notNull(),
  offer: text('offer').notNull(),
  priceCents: integer('price_cents').notNull(),
  depositCents: integer('deposit_cents').notNull(),
  pageJson: text('page_json', { mode: 'json' }),
  adCopyJson: text('ad_copy_json', { mode: 'json' }),
  budgetCents: integer('budget_cents').notNull(),
  /** Start of the current round. A relaunch after FIX resets it. */
  launchedAt: integer('launched_at', { mode: 'timestamp_ms' }),
  /** 1 for the first test, 2 after a FIX and relaunch. */
  round: integer('round').notNull().default(1),
  launchOrder: integer('launch_order'),
  /** Private notes: how to deliver by hand, and limits to respect. Never shown publicly. */
  notes: text('notes').notNull().default(''),
  createdAt: now(),
})

export const events = sqliteTable('events', {
  id: id(),
  companyId: companyId(),
  type: text('type', { enum: ['visit', 'signup', 'checkout_started'] }).notNull(),
  visitorId: text('visitor_id').notNull(),
  source: text('source'),
  createdAt: now(),
}, (t) => [index('events_company_type').on(t.companyId, t.type)])

export const leads = sqliteTable('leads', {
  id: id(),
  companyId: companyId(),
  email: text('email').notNull(),
  answer: text('answer'),
  source: text('source'),
  createdAt: now(),
}, (t) => [index('leads_company').on(t.companyId)])

export const payments = sqliteTable('payments', {
  id: id(),
  companyId: companyId(),
  leadId: integer('lead_id').references(() => leads.id),
  amountCents: integer('amount_cents').notNull(),
  status: text('status', { enum: ['paid', 'refunded'] }).notNull(),
  // Unique, so the same Stripe payment can never be counted twice.
  stripeId: text('stripe_id').notNull().unique(),
  createdAt: now(),
}, (t) => [index('payments_company').on(t.companyId)])

export const spend = sqliteTable('spend', {
  id: id(),
  companyId: companyId(),
  round: integer('round').notNull().default(1),
  amountCents: integer('amount_cents').notNull(),
  channel: text('channel').notNull(),
  note: text('note'),
  /** YYYY-MM-DD */
  spentOn: text('spent_on').notNull(),
}, (t) => [index('spend_company').on(t.companyId)])

export const decisions = sqliteTable('decisions', {
  id: id(),
  companyId: companyId(),
  verdict: text('verdict').notNull(),
  reason: text('reason').notNull(),
  decidedBy: text('decided_by').notNull(),
  createdAt: now(),
}, (t) => [index('decisions_company').on(t.companyId)])
