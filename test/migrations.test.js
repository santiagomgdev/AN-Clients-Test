'use strict';

/**
 * Data model / database behaviour: the migration mechanism (FR9.1, FR9.2, FR9.3).
 *
 * Every case opens its own SQLite file in a disposable directory; the
 * preservation case builds a database at migration 1 only and never touches
 * ./data/clients.db.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');

const { openDatabase, SERVICES } = require('../src/db');
const { MIGRATIONS, LATEST_VERSION, applyMigrations } = require('../src/migrations');
const { makeTempDir, removeTempDir } = require('./helpers');

const openDatabases = [];
const tempDirs = [];

function tempDatabasePath(prefix = 'migrations-') {
  const directory = makeTempDir(prefix);
  tempDirs.push(directory);
  return `${directory}/clients.db`;
}

function openTempDatabase() {
  const db = openDatabase(tempDatabasePath());
  openDatabases.push(db);
  return db;
}

function tableNames(db) {
  return db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    )
    .all()
    .map((row) => row.name);
}

test.afterEach(() => {
  while (openDatabases.length > 0) openDatabases.pop().close();
  while (tempDirs.length > 0) removeTempDir(tempDirs.pop());
});

test('applies every migration to a fresh file and seeds the twelve services (FR9.1)', () => {
  const db = openTempDatabase();

  const recorded = db
    .prepare('SELECT version, name, applied_at FROM schema_migrations ORDER BY version')
    .all();
  assert.deepEqual(
    recorded.map((row) => row.version),
    MIGRATIONS.map((migration) => migration.version),
  );
  assert.equal(recorded.at(-1).version, LATEST_VERSION);
  assert.ok(
    recorded.every((row) => row.name.length > 0 && !Number.isNaN(Date.parse(row.applied_at))),
  );

  const tables = tableNames(db);
  for (const expected of [
    'api_keys',
    'client_services',
    'clients',
    'config_drafts',
    'config_overrides',
    'config_revision_values',
    'config_revisions',
    'entitlement_events',
    'entitlements',
    'password_setup_tokens',
    'schema_migrations',
    'services',
    'users',
  ]) {
    assert.ok(tables.includes(expected), `falta la tabla ${expected}`);
  }

  const services = db.prepare('SELECT name FROM services ORDER BY sort_order').all();
  assert.deepEqual(
    services.map((row) => row.name),
    SERVICES,
  );
});

test('records each version once and applies nothing on a second open (FR9.1)', () => {
  const dbPath = tempDatabasePath('migrations-second-');

  const first = openDatabase(dbPath);
  const ledgerBefore = first.prepare('SELECT * FROM schema_migrations ORDER BY version').all();
  first.close();

  const second = openDatabase(dbPath);
  openDatabases.push(second);
  const ledgerAfter = second.prepare('SELECT * FROM schema_migrations ORDER BY version').all();

  assert.deepEqual(ledgerAfter, ledgerBefore);
  assert.equal(second.prepare('SELECT COUNT(*) AS total FROM services').get().total, 12);
});

test('keeps every client, service and interest from the previous release (FR9.2)', () => {
  const dbPath = tempDatabasePath('migrations-legacy-');

  const legacy = new Database(dbPath);
  applyMigrations(legacy, [MIGRATIONS[0]]);
  const now = new Date().toISOString();
  const clientId = legacy
    .prepare(`
      INSERT INTO clients (name, company, email, phone, status, notes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run('Acme', 'Acme S.A.S.', 'acme@acme.test', null, 'won', 'Cliente histórico', now, now)
    .lastInsertRowid;
  const catalogue = legacy.prepare('SELECT id FROM services ORDER BY sort_order LIMIT 2').all();
  for (const service of catalogue) {
    legacy
      .prepare('INSERT INTO client_services (client_id, service_id) VALUES (?, ?)')
      .run(clientId, service.id);
  }
  assert.equal(legacy.prepare('SELECT MAX(version) AS version FROM schema_migrations').get().version, 1);
  legacy.close();

  const migrated = openDatabase(dbPath);
  openDatabases.push(migrated);

  assert.equal(
    migrated.prepare('SELECT MAX(version) AS version FROM schema_migrations').get().version,
    LATEST_VERSION,
  );
  const client = migrated.prepare('SELECT * FROM clients WHERE id = ?').get(clientId);
  assert.equal(client.name, 'Acme');
  assert.equal(client.notes, 'Cliente histórico');
  assert.equal(client.is_client, 0);
  assert.equal(migrated.prepare('SELECT COUNT(*) AS total FROM services').get().total, 12);
  assert.equal(
    migrated
      .prepare('SELECT COUNT(*) AS total FROM client_services WHERE client_id = ?')
      .get(clientId).total,
    2,
  );
});

test('rolls a failing step back and records nothing for it (FR9.1, FR9.3)', () => {
  const db = openTempDatabase();
  const before = db.prepare('SELECT COUNT(*) AS total FROM clients').get().total;

  const failing = {
    version: LATEST_VERSION + 1,
    name: 'paso-que-falla',
    up(connection) {
      connection.exec('CREATE TABLE paso_a_medias (id INTEGER PRIMARY KEY)');
      connection.prepare(
        'INSERT INTO clients (name, email, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
      ).run('Parcial', 'parcial@acme.test', 'lead', 'x', 'x');
      throw new Error('fallo intencional');
    },
  };

  assert.throws(() => applyMigrations(db, [...MIGRATIONS, failing]), /fallo intencional/);

  assert.equal(
    db.prepare('SELECT COUNT(*) AS total FROM schema_migrations WHERE version = ?').get(failing.version)
      .total,
    0,
  );
  assert.equal(tableNames(db).includes('paso_a_medias'), false);
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM clients').get().total, before);
});
