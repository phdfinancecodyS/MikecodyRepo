import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';

const SMS_MODES = ['log', 'twilio-test', 'live'];

export function loadConfig(env = process.env) {
  const problems = [];
  const port = Number(env.PORT || 3000);
  const cfg = {
    port,
    baseUrl: (env.BASE_URL || `http://localhost:${port}`).replace(/\/+$/, ''),
    company: env.COMPANY_NAME || 'Crew Talk',
    passcode: env.FOREMAN_PASSCODE || '',
    dataDir: path.resolve(env.DATA_DIR || 'data'),
    linkHours: Number(env.LINK_HOURS || 72),
    trustProxy: Number(env.TRUST_PROXY || 0),
    smsMode: env.SMS_MODE || 'log',
    twilio: {
      sid: env.TWILIO_ACCOUNT_SID || '',
      token: env.TWILIO_AUTH_TOKEN || '',
      from: env.TWILIO_FROM || '',
    },
    openaiKey: env.OPENAI_API_KEY || '',
    transcribeModel: env.TRANSCRIBE_MODEL || 'gpt-transcribe',
    translateModel: env.TRANSLATE_MODEL || 'gpt-6.2-sol',
    googleTtsKey: env.GOOGLE_TTS_KEY || '',
  };

  if (cfg.passcode.length < 8) problems.push('FOREMAN_PASSCODE must be at least 8 characters.');
  if (!(cfg.linkHours > 0 && cfg.linkHours <= 24 * 30)) problems.push('LINK_HOURS must be between 1 and 720.');
  if (!SMS_MODES.includes(cfg.smsMode)) problems.push(`SMS_MODE must be one of: ${SMS_MODES.join(', ')}.`);
  if (cfg.smsMode !== 'log' && !(cfg.twilio.sid && cfg.twilio.token)) {
    problems.push('Twilio modes need TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN.');
  }
  // Twilio's test credentials only accept this sender.
  if (cfg.smsMode === 'twilio-test') cfg.twilio.from = '+15005550006';
  if (cfg.smsMode === 'live') {
    // Real workers must never get demo translations or a link that can be read in transit.
    if (!cfg.openaiKey) problems.push('SMS_MODE=live needs OPENAI_API_KEY.');
    if (!cfg.baseUrl.startsWith('https://')) problems.push('SMS_MODE=live needs an https:// BASE_URL.');
    if (!cfg.twilio.from) problems.push('SMS_MODE=live needs TWILIO_FROM.');
  }
  if (problems.length) throw new Error('Setup problem:\n - ' + problems.join('\n - '));

  mkdirSync(path.join(cfg.dataDir, 'questions'), { recursive: true });
  mkdirSync(path.join(cfg.dataDir, 'speech'), { recursive: true });
  const secretFile = path.join(cfg.dataDir, 'secret');
  if (!existsSync(secretFile)) writeFileSync(secretFile, randomBytes(32).toString('hex'), { mode: 0o600 });
  cfg.secret = readFileSync(secretFile, 'utf8').trim();
  return cfg;
}
