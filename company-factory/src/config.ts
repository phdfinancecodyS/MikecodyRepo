// Every number that decides a company's fate lives here. These are starting guesses.
export const TEST_RULES = {
  scalePaid: 5, // paid deposits needed for SCALE
  earlyKillSpendCents: 250_00, // this much spent with nobody paying is a KILL
  roundSpendCents: 500_00, // a round ends at this spend...
  roundDays: 30, // ...or after this many days live
  totalCapCents: 5_000_00, // all companies, all rounds
} as const
