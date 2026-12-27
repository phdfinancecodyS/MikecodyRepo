# Decisions

Choices made while building, so nobody has to guess later.

## Step 1

- **Lives in `company-factory/` inside MikecodyRepo.** It shares nothing with Ask Anyway.
- **Runs on port 3100.** Ask Anyway already uses 3000.
- **TypeScript 6 and ESLint 9.** TypeScript 7 is out, but Next's lint setup does not support it yet.
- **Extra columns beyond CLAUDE.md.** `companies.round` and `spend.round` give a relaunch its fresh $500 while old spend still counts toward the $5,000 cap. `companies.launch_order` sorts the dashboard. `companies.notes` holds private delivery steps and limits.
- **A relaunch resets `launched_at`,** so the 30 days start over.
- **Paid deposits count across both rounds.** Two paid in round one plus three in round two is SCALE.
- **The $250 rule also applies in round two,** if every earlier deposit was refunded.
- **Visits and signups count people, not page loads.** One visitor counts once.
- **No verdict until a company is live.** Drafts say "Not live yet".
- **Deposits are guesses.** Full price at $39 or less, otherwise $25 to $75. Each problem line is a first draft too.
- **One admin password, no user accounts.** The start command makes a random one in `.env.local`. Login attempts are not limited yet. That must be added before this goes online.
