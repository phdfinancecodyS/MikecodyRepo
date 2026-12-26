import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { linkToken } from './auth.js';
import { SmsRejected } from './sms.js';
import { UnusableInput } from './ai.js';

const MAX_ATTEMPTS = 12;
const backoff = (n) => Math.min(5_000 * 2 ** n, 10 * 60_000);

export const workerLink = (cfg, recipientId) => `${cfg.baseUrl}/w#${linkToken(cfg, recipientId)}`;

// Kept free of accents so each text stays cheap, and free of message content so it stays private.
const smsBody = (cfg, r) => {
  const link = workerLink(cfg, r.id);
  if (r.lang === 'en') return `${cfg.company}: new message from ${r.foreman}. ${link}`;
  if (r.lang === 'es') return `${cfg.company}: mensaje nuevo de ${r.foreman}. ${link}`;
  return `${cfg.company}: new message / mensaje nuevo (${r.foreman}). ${link}`;
};

/** Texts and worker questions live in the database until done, so a restart or outage never loses one. */
export function createJobs({ cfg, db, ai, sms }) {
  let running = null, again = false;

  async function sendTexts() {
    const now = Date.now();
    const due = db.prepare(`
      SELECT r.id, r.sms_attempts, r.expires_at, w.phone, w.lang, w.active, m.foreman
      FROM recipients r JOIN workers w ON w.id = r.worker_id JOIN messages m ON m.id = r.message_id
      WHERE r.sms_status = 'queued' AND r.sms_next_at <= ? ORDER BY m.created_at`).all(now);
    for (const r of due) {
      const fail = (msg) => db.prepare(`UPDATE recipients SET sms_status='failed', sms_error=? WHERE id=?`).run(msg, r.id);
      if (!r.active) { fail('Worker was removed'); continue; }
      if (r.expires_at <= now) { fail('Link expired before the text could be sent'); continue; }
      try {
        const sid = await sms.send(r.phone, smsBody(cfg, r));
        db.prepare(`UPDATE recipients SET sms_status='sent', sms_sid=?, sms_error=NULL WHERE id=?`).run(sid ?? null, r.id);
      } catch (e) {
        console.error('Text failed:', e.message);
        if (e instanceof SmsRejected || r.sms_attempts + 1 >= MAX_ATTEMPTS) fail(e.message);
        else db.prepare(`UPDATE recipients SET sms_attempts=sms_attempts+1, sms_next_at=?, sms_error=? WHERE id=?`)
          .run(Date.now() + backoff(r.sms_attempts), e.message, r.id);
      }
    }
  }

  async function processQuestions() {
    const due = db.prepare(`SELECT * FROM questions WHERE status='processing' AND next_at <= ? ORDER BY created_at`).all(Date.now());
    for (const q of due) {
      try {
        let text = q.original;
        if (!text) {
          const audio = await readFile(path.join(cfg.dataDir, 'questions', q.file));
          text = await ai.transcribe(audio, q.mime, { fromWorker: true });
          if (!text) throw new UnusableInput('No speech heard');
          db.prepare('UPDATE questions SET original=? WHERE id=?').run(text, q.id);
        }
        const t = await ai.translate(text);
        db.prepare(`UPDATE questions SET status='ready', source_lang=?, translation=? WHERE id=?`).run(t.sourceLang, t.translation, q.id);
      } catch (e) {
        console.error('Question failed:', e.message);
        // The foreman can still play the recording when the text can't be made.
        const done = e instanceof UnusableInput || q.attempts + 1 >= MAX_ATTEMPTS;
        db.prepare('UPDATE questions SET status=?, attempts=attempts+1, next_at=? WHERE id=?')
          .run(done ? 'failed' : 'processing', Date.now() + backoff(q.attempts), q.id);
      }
    }
  }

  function kick() {
    if (running) { again = true; return running; }
    running = (async () => {
      do { again = false; await Promise.all([sendTexts(), processQuestions()]); } while (again);
    })().catch((e) => console.error('Background work failed:', e)).finally(() => { running = null; });
    return running;
  }
  return { kick, start: () => { kick(); const t = setInterval(kick, 3000); return () => clearInterval(t); } };
}
