import { TEST_RULES } from '../config.ts'
import type { Db } from './client.ts'
import { companies } from './schema.ts'

type Seed = Pick<
  typeof companies.$inferInsert,
  'slug' | 'name' | 'customer' | 'problem' | 'promise' | 'offer' | 'priceCents' | 'depositCents' | 'launchOrder' | 'notes'
>

// Prices come from CLAUDE.md. Problems and deposits are first guesses to edit.
export const SEED_COMPANIES: Seed[] = [
  {
    slug: 'card-to-business', name: 'Card to Business', launchOrder: 1,
    customer: 'Local service owners',
    problem: 'You do good work, but people who look you up online find nothing.',
    promise: 'Snap your card and get a working website',
    offer: '$99 setup, then $50 a month', priceCents: 99_00, depositCents: 25_00,
    notes: 'Deliver: build from the card photo with AI, then a human check.\nLimit: sell the website first. AI calls, texts, and payments wait for a legal check on consent rules.',
  },
  {
    slug: 'money-hunter', name: 'Money Hunter', launchOrder: 2,
    customer: 'Busy households',
    problem: 'Refunds, credits, and overcharges slip by because nobody has time to check.',
    promise: 'We find money you are owed',
    offer: '$29, refunded if we find nothing', priceCents: 29_00, depositCents: 29_00,
    notes: 'Deliver: work from a questionnaire and bills the customer uploads.\nLimit: no inbox access and no percentage fee in version 1. Tell customers to black out account numbers and Social Security numbers.',
  },
  {
    slug: 'drawing-to-toy', name: 'Drawing to Toy', launchOrder: 4,
    customer: 'Parents and grandparents',
    problem: 'The best drawings end up in a drawer or the trash.',
    promise: "Your kid's drawing becomes a real plush",
    offer: '$89', priceCents: 89_00, depositCents: 25_00,
    notes: 'Deliver: use an outside plush maker.\nLimit: original drawings only, no known characters. Confirm toy safety testing requirements before shipping anything.',
  },
  {
    slug: 'garage-to-cash', name: 'Garage to Cash', launchOrder: 6,
    customer: 'People cleaning out a house',
    problem: 'Pricing and listing a garage full of stuff takes weeks, so it just sits there.',
    promise: 'Snap the garage, we price and list it',
    offer: '$49 plus a share of sales', priceCents: 49_00, depositCents: 25_00,
    notes: 'Deliver: price from photos and write the listings.',
  },
  {
    slug: 'fence-cam', name: 'Fence Cam', launchOrder: 5,
    customer: 'Youth baseball teams',
    problem: 'Hours of game video, and nobody has time to cut it up.',
    promise: 'Every kid gets a highlight reel',
    offer: '$99 a team per tournament', priceCents: 99_00, depositCents: 25_00,
    notes: "Deliver: edit uploaded game video with AI help.\nLimit: get a parent's or guardian's permission for every child shown. Keep videos private by default.",
  },
  {
    slug: 'haggle', name: 'Haggle', launchOrder: 7,
    customer: 'Car buyers',
    problem: 'Calling dealers one by one is slow, and they know the game better than you.',
    promise: 'We make dealers compete for you',
    offer: '$199 flat', priceCents: 199_00, depositCents: 50_00,
    notes: 'Deliver: contact dealers for the buyer, by hand.\nLimit: check state auto broker rules before taking real money.',
  },
  {
    slug: 'one-time-app', name: 'One-Time App', launchOrder: 3,
    customer: 'Anyone with an annoying task',
    problem: 'Your problem is too small for a software company and too annoying to keep doing by hand.',
    promise: 'A tiny app made just for your problem',
    offer: '$20', priceCents: 20_00, depositCents: 20_00,
    notes: 'Deliver: generate it, test it, and send a link.',
  },
  {
    slug: 'notes-in-report-out', name: 'Notes In, Report Out', launchOrder: 8,
    customer: 'Inspectors and restoration companies',
    problem: 'The job is done, but the report still eats your evening.',
    promise: 'Talk or scribble, get a finished report',
    offer: '$299 pilot', priceCents: 299_00, depositCents: 75_00,
    notes: 'Deliver: process the notes and check each report.\nLimit: no patient or health information in version 1.',
  },
  {
    slug: 'truth-score', name: 'Truth Score', launchOrder: 9,
    customer: 'Used car buyers',
    problem: 'The listing only tells you what the seller wants you to know.',
    promise: 'Know what the seller is not telling you',
    offer: '$39', priceCents: 39_00, depositCents: 39_00,
    notes: 'Deliver: research the listing and write a plain report.\nLimit: report facts with sources. No cash guarantee.',
  },
  {
    slug: 'sketch-to-product', name: 'Sketch to Product', launchOrder: 10,
    customer: 'Inventors',
    problem: 'It is hard to get anyone to take a napkin sketch seriously.',
    promise: 'Turn a sketch into a 3D model and a pitch page',
    offer: '$249', priceCents: 249_00, depositCents: 50_00,
    notes: 'Deliver: make the model and page with AI and a human check.\nLimit: no patent advice, and never call anything patentable.',
  },
]

/** Adds any missing companies. Never overwrites one that is already there. */
export async function seed(db: Db): Promise<number> {
  const added = await db
    .insert(companies)
    .values(SEED_COMPANIES.map((c) => ({ ...c, budgetCents: TEST_RULES.roundSpendCents })))
    .onConflictDoNothing({ target: companies.slug })
    .returning({ id: companies.id })
  return added.length
}
