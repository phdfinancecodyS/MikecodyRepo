# Company Factory

## What we are building

One app that launches many small business tests, measures which ones get paying customers, kills the losers, and puts more behind the winners.

The bet: a few winners pay for all the losers. We do not argue about which idea is best. We launch cheaply and let paying customers decide.

**Owner:** Cody Sullivan. Works fast, wants plain language, and wants finished work instead of long question lists. Make sensible choices, note them in `DECISIONS.md`, and keep moving. Stop only for the items under "Ask Cody first."

**Writing style for all copy and docs:** short, plain, direct. No em dashes. No buzzwords.

## Goal for version 1

Launch 10 tests in 30 days, with no more than $500 spent on each and $5,000 in total.

Version 1 is done when Cody can:

1. Type an idea and get a draft company: name, offer, price, landing page, and ad copy
2. Edit it and approve it
3. Publish it at its own web address
4. Take a refundable deposit
5. See visits, signups, deposits, and spend for every company on one screen
6. See a clear verdict for each: KILL, FIX, or SCALE

Do not build version 2 features until all six work.

## How it works

```
Idea -> Draft -> Cody approves -> Live -> Measure -> KILL / FIX / SCALE
```

- **One app, many companies.** Each company is a database record shown at `/c/[slug]`. Never create a separate codebase for a test.
- **AI drafts. Cody approves.** Nothing goes public by itself.
- **Deliver by hand first.** The first customers can be served manually. Automate a company only after it earns SCALE.

## Tech stack

- Next.js (App Router) with TypeScript
- Tailwind CSS
- Drizzle ORM with SQLite locally and hosted libSQL (Turso) in production
- Anthropic API for drafting, with the model name set by `ANTHROPIC_MODEL`
- Stripe Checkout for deposits, in test mode until Cody approves going live
- Vitest for logic, Playwright for the main user path
- Vercel for hosting

Check current official docs for each tool before installing or configuring it. The app must run locally with no outside accounts. If an API key is missing, use sample drafts and a fake checkout that is clearly labeled as a demo.

## Data model

**companies**: id, slug, name, status, customer, problem, promise, offer, price_cents, deposit_cents, page_json, ad_copy_json, budget_cents, launched_at, created_at

Status is one of: `draft`, `approved`, `live`, `fixing`, `scaling`, `killed`

**events**: id, company_id, type (`visit`, `signup`, `checkout_started`), visitor_id, source, created_at

**leads**: id, company_id, email, answer, source, created_at

**payments**: id, company_id, lead_id, amount_cents, status (`paid`, `refunded`), stripe_id, created_at

**spend**: id, company_id, amount_cents, channel, note, spent_on

**decisions**: id, company_id, verdict, reason, decided_by, created_at

Rules:

- Store money as whole cents
- Count a payment only after a verified Stripe webhook
- Process each Stripe event once, even if it arrives twice
- Refunded payments do not count toward a verdict

## Verdict rules

Put these in one pure function, `getVerdict()`, with tests for every edge.

| Situation | Verdict |
|---|---|
| 5 or more paid deposits | SCALE |
| $250 or more spent and 0 paid | KILL |
| $500 spent or 30 days live, with 1 to 4 paid | FIX once, then relaunch |
| $500 spent or 30 days live, with 0 paid | KILL |
| Already fixed once and still under 5 paid at the limit | KILL |
| Anything else | KEEP TESTING |

Check them in this order: SCALE, second-round KILL, zero-paid KILL, FIX, KEEP TESTING.

A relaunch after FIX gets a fresh $500 and 30 days only if Cody approves it. It still counts against the $5,000 total cap.

These thresholds are starting guesses. Keep them in one config file so they are easy to change. The app recommends a verdict. Cody makes the final call.

## Screens

1. **Dashboard `/admin`**: every company with status, days live, visits, signups, paid deposits, spend, cost per paying customer, and verdict. Show total spend against the $5,000 cap.
2. **New company `/admin/new`**: one text box for the idea and one button to draft it.
3. **Company editor `/admin/c/[id]`**: edit the draft, preview the page, approve, publish, log spend, pause, or kill.
4. **Public page `/c/[slug]`**: headline, problem, how it works in three steps, price, deposit button, email signup, common questions, contact, privacy, and refund terms.

Protect every `/admin` page and admin API route with a login. The public page must look great on a phone, load fast, and make one clear ask. Give each company its own look. Avoid ten copies of the same template.

## The first 10 companies

Seed these as drafts. Prices are guesses to test.

| # | Company | Customer | Promise | First offer | Serve the first customers by |
|---|---|---|---|---|---|
| 1 | Card to Business | Local service owners | Snap your card and get a working website | $99 setup, then $50 a month | Building from the card photo with AI, then a human check |
| 2 | Money Hunter | Busy households | We find money you are owed | $29, refunded if we find nothing | Working from a questionnaire and bills the customer uploads |
| 3 | Drawing to Toy | Parents and grandparents | Your kid's drawing becomes a real plush | $89 | Using an outside plush maker |
| 4 | Garage to Cash | People cleaning out a house | Snap the garage, we price and list it | $49 plus a share of sales | Pricing from photos and writing the listings |
| 5 | Fence Cam | Youth baseball teams | Every kid gets a highlight reel | $99 a team per tournament | Editing uploaded game video with AI help |
| 6 | Haggle | Car buyers | We make dealers compete for you | $199 flat | Contacting dealers for the buyer, by hand |
| 7 | One-Time App | Anyone with an annoying task | A tiny app made just for your problem | $20 | Generating it, testing it, and sending a link |
| 8 | Notes In, Report Out | Inspectors and restoration companies | Talk or scribble, get a finished report | $299 pilot | Processing non-medical notes and checking each report |
| 9 | Truth Score | Used car buyers | Know what the seller is not telling you | $39 | Researching the listing and writing a plain report |
| 10 | Sketch to Product | Inventors | Turn a sketch into a 3D model and a pitch page | $249 | Making the model and page with AI and a human check |

Launch in this order: 1, 2, 7, 3, 5. Then do the other five.

**Limits for specific companies**

- **Money Hunter:** no inbox access and no percentage fee in version 1. Inbox access brings a security review, and finder fees are regulated in some states. Tell customers to black out account numbers and Social Security numbers.
- **Card to Business:** sell the website first. AI calls, texts, and payments come later, after a legal check on consent rules.
- **Fence Cam:** get a parent's or guardian's permission for every child shown. Keep videos private by default.
- **Drawing to Toy:** accept only original drawings, not known characters. Confirm toy safety testing requirements before shipping anything.
- **Haggle:** check state auto broker rules before taking real money.
- **Notes In, Report Out:** no patient or health information in version 1.
- **Truth Score:** report facts with sources. Do not offer a cash guarantee.
- **Sketch to Product:** do not give patent advice or call anything patentable.

## Honesty rules

These are product requirements. Enforce them in the drafting prompt and in the approval checklist.

- If the service is new or done by hand, the page says "early access"
- State the expected delivery date and refund terms next to the deposit button
- Refund the deposit if we cannot deliver
- No fake reviews, customers, logos, counts, or countdown timers
- No income, savings, legal, medical, or safety claims without proof
- Collect only what is needed, and delete it when asked

## Ask Cody first

Always stop and get a clear yes before:

- Publishing a page or deploying to production
- Turning on live payments
- Spending money or starting an ad
- Emailing, texting, or calling anyone
- Buying a domain or creating an account
- Launching a second round after FIX

Never put API keys in code, logs, or commits. Use `.env.local`, keep it out of git, and maintain `.env.example`.

## Build order

Finish and show each step before starting the next.

**Step 1: Runs on Cody's computer**
Set up the project, database, admin login, seed data for all 10 companies, and dashboard. Write `getVerdict()` with tests.
Done when: one command starts it and all 10 companies appear.

**Step 2: The first page**
Build the public page and finish Card to Business in full, including a card photo upload that produces a website preview. Let the visitor correct anything read from the card.
Done when: a photo of a sample card becomes a good-looking preview on a phone. Report the measured time. Aim for under 60 seconds.

**Step 3: The idea machine**
Build the text box that drafts a full company. Validate AI output against a schema, retry once if it fails, and show a useful error after that.
Done when: a one-line idea becomes an editable draft.

**Step 4: Money and tracking**
Add test-mode deposits, webhooks, refunds, signups, visits, traffic sources, and spend logging.
Done when: a test payment changes the dashboard, and a refund reverses it.

**Step 5: Ready to launch**
Add basic spam limits, privacy and refund pages, an approval checklist, and a deployment guide. Test the full path on mobile.
Done when: Cody can approve and publish Card to Business.

**Step 6: The rest**
Finish the pages for companies 2, 7, 3, and 5, then the remaining five.

## Not in version 1

- AI agents that run a company without review
- Automatic ad buying
- AI phone calls or texts
- Separate legal entities for each test
- Customer logins
- Native phone apps

## How to work

- Start by reading this file and giving Cody a plan of 10 lines or fewer, then begin Step 1
- Commit after each working step
- Run tests, type checks, and lint before calling a step done
- After each step, report what works, what does not, and the one thing Cody should try
- Say plainly when something is mocked, untested, or broken
