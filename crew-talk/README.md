# Crew Talk

Voice messages between foremen and crews, in English and Spanish. Separate from Ask Anyway; it only shares the repo.

## Try it now (no accounts)

Needs Node 22.13 or newer.

```
cd crew-talk
npm install
cp .env.example .env      # set FOREMAN_PASSCODE
npm start                 # open http://localhost:3000
```

With no OpenAI key every recording gives the same sample text. With `SMS_MODE=log` no texts go out; use the "Open as..." buttons to be the worker.

## Put it on real phones

1. **Host it** with HTTPS and a persistent disk. On Railway: new service from this repo, Root Directory `crew-talk`, config file `/crew-talk/railway.toml`, a volume mounted at `/data`. Set `DATA_DIR=/data`, `TRUST_PROXY=1`, `BASE_URL=https://your-address`, `FOREMAN_PASSCODE`, `COMPANY_NAME`. Run one copy only (it uses SQLite).
2. **OpenAI:** set `OPENAI_API_KEY`. Set a monthly spending limit in the OpenAI dashboard.
3. **Twilio test:** `SMS_MODE=twilio-test` with the **test** SID and token.
4. **Voice (optional):** a Google Cloud key restricted to the Text-to-Speech API, as `GOOGLE_TTS_KEY`.

### Before `SMS_MODE=live`

- Register your number with the carriers in Twilio (A2P 10DLC, or toll-free verification). Unregistered texts to US phones get blocked.
- Get each worker's OK to be texted.
- Have a fluent speaker check a batch of real job-site messages, especially numbers and safety warnings.
- Test a hold-to-record on a real iPhone and a real Android.

## How it works

- **Links:** one per worker per message, random (144 bits), expire after `LINK_HOURS`, and stop when the worker is removed. The code sits after `#`, so it stays out of server logs. Only its hash is stored. Anyone the worker forwards a link to can open it until it expires.
- **Lost signal:** recordings, messages, answers and questions are saved on the phone, then resent until the server has them. Repeats are ignored, so nothing arrives twice. Phones only send while the page is open.
- **Times:** the log uses the time the worker tapped. If that reached the server over two minutes later, it shows both.
- **"Text failed"** covers refusals by Twilio. A carrier dropping a text later is not detected; it shows as "Not confirmed".
- **Data:** everything is in `DATA_DIR`. Worker question recordings are kept; foreman recordings are not. Back this folder up.
- **Sign-in:** one shared passcode per company; each foreman types their own name, which goes in the log.

## Tests

```
npm test                 # server, security, retries, PDF (needs pdftotext)
npm run test:phone       # phone-sized browser, fake mic, signal cut (needs Playwright)
```
