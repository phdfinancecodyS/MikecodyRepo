import { loadConfig } from './config.js';
import { openDb } from './db.js';
import { createAi } from './ai.js';
import { createSms } from './sms.js';
import { createApp } from './app.js';

let cfg;
try { cfg = loadConfig(); } catch (e) { console.error(e.message); process.exit(1); }

const db = openDb(cfg.dataDir);
const { app, jobs } = createApp({ cfg, db, ai: createAi(cfg), sms: createSms(cfg) });
const stopJobs = jobs.start();
const server = app.listen(cfg.port, () => {
  console.log(`Crew Talk on ${cfg.baseUrl}`);
  console.log(`  Texting: ${cfg.smsMode === 'live' ? 'LIVE - real texts will be sent' : `TEST (${cfg.smsMode}) - no real texts`}`);
  console.log(`  Speech and translation: ${cfg.openaiKey ? 'OpenAI' : 'DEMO - sample text only, set OPENAI_API_KEY'}`);
  console.log(`  Voice: ${cfg.googleTtsKey ? 'Google' : "the worker's own phone"}`);
});
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stopJobs(); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 5000).unref(); });
