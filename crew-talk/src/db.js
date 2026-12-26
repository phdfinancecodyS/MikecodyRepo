import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';

export function openDb(dataDir) {
  const db = new DatabaseSync(path.join(dataDir, 'crew-talk.db'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS workers (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL,
      lang TEXT, active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS one_active_phone ON workers(phone) WHERE active = 1;
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY, foreman TEXT NOT NULL, source_lang TEXT NOT NULL,
      original TEXT NOT NULL, translation TEXT NOT NULL, created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS recipients (
      id TEXT PRIMARY KEY,
      message_id TEXT NOT NULL REFERENCES messages(id),
      worker_id TEXT NOT NULL REFERENCES workers(id),
      worker_name TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at INTEGER NOT NULL,
      sms_status TEXT NOT NULL DEFAULT 'queued',
      sms_attempts INTEGER NOT NULL DEFAULT 0,
      sms_next_at INTEGER NOT NULL DEFAULT 0,
      sms_error TEXT, sms_sid TEXT,
      confirmed_at INTEGER, confirmed_tapped_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS recipients_by_message ON recipients(message_id);
    CREATE TABLE IF NOT EXISTS questions (
      id TEXT PRIMARY KEY,
      recipient_id TEXT NOT NULL REFERENCES recipients(id),
      mime TEXT NOT NULL, file TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'processing',
      attempts INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL DEFAULT 0,
      source_lang TEXT, original TEXT, translation TEXT,
      created_at INTEGER NOT NULL, recorded_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS questions_by_recipient ON questions(recipient_id);
  `);
  db.tx = (fn) => {
    db.exec('BEGIN IMMEDIATE');
    try { const out = fn(); db.exec('COMMIT'); return out; }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  };
  return db;
}
