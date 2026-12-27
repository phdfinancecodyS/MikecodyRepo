import { TEST_RULES } from '../config.ts'

export type Verdict = 'SCALE' | 'KILL' | 'FIX' | 'KEEP TESTING'

export type VerdictInput = {
  /** Deposits paid and not refunded, across all rounds. */
  paid: number
  /** Spend in the current round. */
  spentCents: number
  /** Whole days live in the current round. */
  daysLive: number
  /** True once the company has been through FIX and relaunched. */
  alreadyFixed: boolean
}

export type VerdictResult = { verdict: Verdict; reason: string }

/** Recommends what to do with a live company. Cody makes the final call. */
export function getVerdict(input: VerdictInput, rules = TEST_RULES): VerdictResult {
  const { paid, spentCents, daysLive, alreadyFixed } = input
  const atLimit = spentCents >= rules.roundSpendCents || daysLive >= rules.roundDays

  if (paid >= rules.scalePaid) {
    return { verdict: 'SCALE', reason: `${paid} paid deposits` }
  }
  if (alreadyFixed && atLimit) {
    return { verdict: 'KILL', reason: `Fixed once, still under ${rules.scalePaid} paid` }
  }
  if (paid === 0 && spentCents >= rules.earlyKillSpendCents) {
    return { verdict: 'KILL', reason: `$${Math.floor(spentCents / 100)} spent, nobody paid` }
  }
  if (paid === 0 && atLimit) {
    return { verdict: 'KILL', reason: `${daysLive} days live, nobody paid` }
  }
  if (atLimit) {
    return { verdict: 'FIX', reason: `Hit the limit with ${paid} paid` }
  }
  return { verdict: 'KEEP TESTING', reason: `${paid} of ${rules.scalePaid} paid so far` }
}

const DAY_MS = 86_400_000

export function daysLive(launchedAt: Date | null, now: Date): number {
  return launchedAt ? Math.max(0, Math.floor((now.getTime() - launchedAt.getTime()) / DAY_MS)) : 0
}
