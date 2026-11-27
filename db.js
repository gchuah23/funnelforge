'use strict';
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(process.env.DB_FILE || path.join(DATA_DIR, 'funnels.db'));

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT, password_hash TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS funnels (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, slug TEXT UNIQUE NOT NULL, format TEXT, status TEXT NOT NULL DEFAULT 'draft',
  theme TEXT NOT NULL DEFAULT '{}', webhook_url TEXT, head_code TEXT, body_code TEXT, notes TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, published_at TEXT
);
CREATE TABLE IF NOT EXISTS steps (
  id INTEGER PRIMARY KEY, funnel_id INTEGER NOT NULL REFERENCES funnels(id) ON DELETE CASCADE,
  position INTEGER NOT NULL, name TEXT NOT NULL, slug TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'page',
  blocks TEXT NOT NULL DEFAULT '[]', settings TEXT NOT NULL DEFAULT '{}', updated_at TEXT NOT NULL,
  UNIQUE(funnel_id, slug)
);
CREATE TABLE IF NOT EXISTS leads (
  id INTEGER PRIMARY KEY, funnel_id INTEGER REFERENCES funnels(id) ON DELETE SET NULL, step_id INTEGER,
  visitor_id TEXT, email TEXT, name TEXT, phone TEXT, data TEXT NOT NULL DEFAULT '{}', utm TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'new', tags TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
  ip TEXT, user_agent TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS leads_funnel ON leads(funnel_id, created_at);
CREATE INDEX IF NOT EXISTS leads_visitor ON leads(funnel_id, visitor_id);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY, funnel_id INTEGER NOT NULL, step_id INTEGER, visitor_id TEXT, type TEXT NOT NULL,
  day TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_funnel ON events(funnel_id, day);
CREATE INDEX IF NOT EXISTS events_step ON events(step_id, type);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
`);

function now() { return new Date().toISOString(); }
function all(sql, ...p) { return db.prepare(sql).all(...p); }
function get(sql, ...p) { return db.prepare(sql).get(...p); }
function run(sql, ...p) { return db.prepare(sql).run(...p); }
function tx(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

module.exports = { db, all, get, run, tx, now };
