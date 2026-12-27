import { TEST_RULES } from '@/config'
import { getDb } from '@/db'
import { requireAdmin } from '@/lib/auth'
import { getDashboard, type DashboardRow } from '@/lib/dashboard'
import { formatCents } from '@/lib/money'
import type { Verdict } from '@/lib/verdict'
import { logout } from './actions'

export const metadata = { title: 'Dashboard | Company Factory' }

const VERDICT_STYLE: Record<Verdict, string> = {
  SCALE: 'bg-go text-white',
  KILL: 'bg-stop text-white',
  FIX: 'bg-fix text-white',
  'KEEP TESTING': 'border border-soft text-ink',
}

function VerdictCell({ row }: { row: DashboardRow }) {
  if (!row.verdict) return <span className="text-soft">{row.status === 'killed' ? 'Killed' : 'Not live yet'}</span>
  const { verdict, reason } = row.verdict
  return (
    <>
      <span className={`inline-block rounded px-2 py-0.5 text-sm font-bold ${VERDICT_STYLE[verdict]}`}>{verdict}</span>
      <span className="mt-1 block text-sm text-soft">{reason}</span>
    </>
  )
}

function numbers(row: DashboardRow): [label: string, value: string | number][] {
  return [
    ['Days live', row.daysLive ?? '-'],
    ['Visits', row.visits],
    ['Signups', row.signups],
    ['Paid', row.paid],
    ['Spend', formatCents(row.spentCents)],
    ['Cost per paid', row.costPerPaidCents === null ? '-' : formatCents(row.costPerPaidCents)],
  ]
}

const STATUS_LABEL = { draft: 'Draft', approved: 'Approved', live: 'Live', fixing: 'Fixing', scaling: 'Scaling', killed: 'Killed' }
const HEADINGS = ['Company', 'Status', 'Days live', 'Visits', 'Signups', 'Paid', 'Spend', 'Cost per paid', 'Verdict']

export default async function DashboardPage() {
  await requireAdmin()
  const { rows, totalSpentCents } = await getDashboard(getDb())
  const cap = TEST_RULES.totalCapCents
  const live = rows.filter((r) => r.verdict).length

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Company Factory</h1>
          <p className="mt-1 text-soft">{rows.length} companies, {live} live</p>
        </div>
        <form action={logout}>
          <button className="rounded-md border border-soft px-3 py-2 text-sm font-medium">Sign out</button>
        </form>
      </header>

      <section aria-label="Total spend" className="mt-6 max-w-md">
        <p><strong className="text-xl">{formatCents(totalSpentCents)}</strong> spent of the {formatCents(cap)} cap</p>
        <meter className="mt-1 h-3 w-full" min={0} max={cap} value={totalSpentCents} aria-label="Spend against the cap" />
        {totalSpentCents >= cap && <p className="font-semibold text-stop">Cap reached. Stop spending.</p>}
      </section>

      {rows.length === 0 && <p className="mt-8">No companies yet. Stop the app and run: node start.mjs</p>}

      {/* Phones and tablets: one card each */}
      <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:hidden">
        {rows.map((row) => (
          <li key={row.id} className="rounded-lg border border-line bg-white p-4">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-lg font-semibold">{row.name}</h2>
              <span className="text-sm text-soft">{STATUS_LABEL[row.status]}</span>
            </div>
            <p className="mt-1">{row.promise}</p>
            <p className="text-sm text-soft">{row.offer}</p>
            <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2">
              {numbers(row).map(([label, value]) => (
                <div key={label}>
                  <dt className="text-sm text-soft">{label}</dt>
                  <dd className="font-semibold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-3 border-t border-line pt-3"><VerdictCell row={row} /></div>
          </li>
        ))}
      </ul>

      {/* Computers: one table */}
      <div className="mt-6 hidden rounded-lg border border-line bg-white lg:block">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-line text-sm text-soft">
              {HEADINGS.map((h, i) => (
                <th key={h} scope="col" className={`px-4 py-3 font-medium ${i >= 2 && i <= 7 ? 'text-right' : ''}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-line align-top last:border-0">
                <th scope="row" className="px-4 py-3 font-normal">
                  <span className="block font-semibold">{row.name}</span>
                  <span className="block text-sm">{row.promise}</span>
                  <span className="block text-sm text-soft">{row.offer}</span>
                </th>
                <td className="px-4 py-3">{STATUS_LABEL[row.status]}</td>
                {numbers(row).map(([label, value]) => (
                  <td key={label} className="px-4 py-3 text-right tabular-nums">{value}</td>
                ))}
                <td className="px-4 py-3"><VerdictCell row={row} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  )
}
