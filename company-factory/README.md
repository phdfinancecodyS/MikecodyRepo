# Company Factory

Launch small business tests, see which ones get paying customers, kill the rest. The full plan is in [CLAUDE.md](CLAUDE.md). Choices are in [DECISIONS.md](DECISIONS.md).

## Run it

You need [Node](https://nodejs.org) 22.12 or newer (the LTS version is fine). No accounts or keys.

```
node start.mjs
```

It installs what it needs, sets up the database, adds the 10 companies, and prints the address and your password. Run the same command every time. It keeps your data.

- Your password is in `.env.local`. Change it there, then restart.
- Your data is in `data/`. Neither one goes to GitHub.

## Check it

```
npm run check                      # lint, types, tests
npx playwright install chromium    # once
npm run test:e2e                   # real browser, computer and phone size
```

## Change the KILL / FIX / SCALE numbers

Edit `src/config.ts`.
