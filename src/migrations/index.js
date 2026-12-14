'use strict';

/**
 * Ordered, idempotent schema migrations (FR9.1, FR9.2).
 *
 * `applyMigrations` runs every step whose version is not yet in
 * `schema_migrations`, each step inside its own transaction: a step that throws
 * leaves the schema and the ledger untouched. Steps are append-only — an
 * already released step is never edited.
 */

const { seedServices } = require('../db/catalogue');

/** The schema the panel shipped before this increment (FR9.2). */
const INITIAL_SCHEMA = `
CREATE TABLE IF NOT EXISTS services (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS clients (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL CHECK (length(trim(name)) > 0),
  company    TEXT,
  email      TEXT    NOT NULL,
  phone      TEXT,
  status     TEXT    NOT NULL DEFAULT 'lead'
                     CHECK (status IN ('lead', 'contacted', 'won', 'lost')),
  notes      TEXT,
  created_at TEXT    NOT NULL,
  updated_at TEXT    NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_clients_email_unique
  ON clients (email COLLATE NOCASE);

CREATE INDEX IF NOT EXISTS idx_clients_status
  ON clients (status);

CREATE TABLE IF NOT EXISTS client_services (
  client_id  INTEGER NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
  service_id INTEGER NOT NULL REFERENCES services (id) ON DELETE CASCADE,
  PRIMARY KEY (client_id, service_id)
);
`;

/** Accounts, entitlements and configuration for the client console. */
const CONSOLE_SCHEMA = `
ALTER TABLE clients ADD COLUMN is_client INTEGER NOT NULL DEFAULT 0;

CREATE TABLE users (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id       INTEGER NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
  email           TEXT    NOT NULL,
  password_hash   TEXT,
  password_set_at TEXT,
  created_at      TEXT    NOT NULL
);

CREATE UNIQUE INDEX idx_users_email_unique ON users (email COLLATE NOCASE);
CREATE UNIQUE INDEX idx_users_client_unique ON users (client_id);

CREATE TABLE password_setup_tokens (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash TEXT    NOT NULL UNIQUE,
  created_at TEXT    NOT NULL,
  expires_at TEXT    NOT NULL,
  used_at    TEXT
);

CREATE INDEX idx_password_tokens_user ON password_setup_tokens (user_id);

CREATE TABLE api_keys (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id  INTEGER NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
  key_hash   TEXT    NOT NULL UNIQUE,
  prefix     TEXT    NOT NULL,
  created_at TEXT    NOT NULL,
  revoked_at TEXT
);

CREATE INDEX idx_api_keys_client ON api_keys (client_id);
CREATE UNIQUE INDEX idx_api_keys_active ON api_keys (client_id) WHERE revoked_at IS NULL;

CREATE TABLE entitlements (
  client_id  INTEGER NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
  service_id INTEGER NOT NULL REFERENCES services (id) ON DELETE CASCADE,
  active     INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0, 1)),
  updated_at TEXT    NOT NULL,
  updated_by TEXT    NOT NULL,
  PRIMARY KEY (client_id, service_id)
);

CREATE TABLE entitlement_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id   INTEGER NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
  service_id  INTEGER NOT NULL REFERENCES services (id) ON DELETE CASCADE,
  action      TEXT    NOT NULL CHECK (action IN ('activate', 'deactivate', 'revoke')),
  actor_type  TEXT    NOT NULL CHECK (actor_type IN ('client', 'staff')),
  actor_label TEXT    NOT NULL,
  created_at  TEXT    NOT NULL
);

CREATE INDEX idx_entitlement_events_client
  ON entitlement_events (client_id, created_at DESC);

CREATE TABLE config_overrides (
  client_id  INTEGER NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
  param_key  TEXT    NOT NULL,
  value      TEXT    NOT NULL,
  updated_at TEXT    NOT NULL,
  updated_by TEXT    NOT NULL,
  PRIMARY KEY (client_id, param_key)
);

CREATE TABLE config_drafts (
  client_id  INTEGER NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
  param_key  TEXT    NOT NULL,
  value      TEXT    NOT NULL,
  updated_at TEXT    NOT NULL,
  PRIMARY KEY (client_id, param_key)
);

CREATE TABLE config_revisions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id  INTEGER NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
  number     INTEGER NOT NULL,
  created_at TEXT    NOT NULL,
  created_by TEXT    NOT NULL,
  UNIQUE (client_id, number)
);

CREATE INDEX idx_config_revisions_client ON config_revisions (client_id, number DESC);

CREATE TABLE config_revision_values (
  revision_id INTEGER NOT NULL REFERENCES config_revisions (id) ON DELETE CASCADE,
  param_key   TEXT    NOT NULL,
  value       TEXT    NOT NULL,
  PRIMARY KEY (revision_id, param_key)
);
`;

/**
 * The migration ledger, in apply order.
 *
 * @type {Array<{version: number, name: string, up: (db: object) => void}>}
 */
const MIGRATIONS = [
  {
    version: 1,
    name: 'initial-panel-schema',
    up(db) {
      db.exec(INITIAL_SCHEMA);
      seedServices(db);
    },
  },
  {
    version: 2,
    name: 'client-console',
    up(db) {
      db.exec(CONSOLE_SCHEMA);
    },
  },
];

const LATEST_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;

const LEDGER_SCHEMA = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version    INTEGER PRIMARY KEY,
  name       TEXT NOT NULL,
  applied_at TEXT NOT NULL
);
`;

/**
 * Apply every migration the database has not recorded yet (FR9.1).
 *
 * Each step and its ledger row commit together, so a failing step is invisible
 * to the next open (FR9.3).
 *
 * @param {import('better-sqlite3').Database} db an open connection.
 * @param {Array<object>} [migrations] the steps to apply; defaults to the
 *   release's own list. Tests pass a narrower or failing list.
 * @returns {{applied: number[], current: number}} the versions applied now and
 *   the version the database ends at.
 */
function applyMigrations(db, migrations = MIGRATIONS) {
  db.exec(LEDGER_SCHEMA);

  const appliedBefore = new Set(
    db
      .prepare('SELECT version FROM schema_migrations')
      .all()
      .map((row) => row.version),
  );
  const record = db.prepare(
    'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
  );
  const applied = [];

  for (const migration of migrations) {
    if (appliedBefore.has(migration.version)) continue;

    const step = db.transaction(() => {
      migration.up(db, {});
      record.run(migration.version, migration.name, new Date().toISOString());
    });
    step();
    applied.push(migration.version);
  }

  const { version } = db
    .prepare('SELECT MAX(version) AS version FROM schema_migrations')
    .get();

  return { applied, current: version ?? 0 };
}

/** The versions this release knows about, newest last. */
function knownVersions() {
  return MIGRATIONS.map((migration) => migration.version);
}

module.exports = { MIGRATIONS, LATEST_VERSION, applyMigrations, knownVersions };
