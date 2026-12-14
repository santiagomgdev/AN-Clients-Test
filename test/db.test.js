'use strict';

/**
 * Data model / database behaviour (FR7.2, FR9.1).
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { openDatabase, SERVICES } = require('../src/db');
const { makeTempDir, removeTempDir } = require('./helpers');

const openDatabases = [];
const tempDirs = [];

function openTempDatabase() {
  const directory = makeTempDir('db-');
  tempDirs.push(directory);
  const db = openDatabase(`${directory}/clients.db`);
  openDatabases.push(db);
  return db;
}

test.afterEach(() => {
  while (openDatabases.length > 0) openDatabases.pop().close();
  while (tempDirs.length > 0) removeTempDir(tempDirs.pop());
});

test('creates the schema and seeds the twelve services on first run (FR7.2, FR9.1)', () => {
  const db = openTempDatabase();

  const tables = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    )
    .all()
    .map((row) => row.name);
  // FR1–FR7 add the console tables; FR9.1 adds the migration ledger.
  assert.deepEqual(tables, [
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
  ]);

  const services = db.prepare('SELECT name FROM services ORDER BY sort_order').all();
  assert.equal(services.length, 12);
  assert.deepEqual(
    services.map((row) => row.name),
    SERVICES,
  );
});

test('reopening the database neither duplicates nor reorders the catalogue (FR7.2)', () => {
  const directory = makeTempDir('db-reopen-');
  tempDirs.push(directory);
  const dbPath = `${directory}/clients.db`;

  const first = openDatabase(dbPath);
  const before = first.prepare('SELECT id, name, sort_order FROM services ORDER BY sort_order').all();
  first.close();

  const second = openDatabase(dbPath);
  openDatabases.push(second);
  const after = second.prepare('SELECT id, name, sort_order FROM services ORDER BY sort_order').all();

  assert.deepEqual(after, before);
  assert.equal(after.length, 12);
});

test('rejects a client row without a name (FR6.1)', () => {
  const db = openTempDatabase();
  const insert = db.prepare(`
    INSERT INTO clients (name, company, email, phone, status, notes, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  assert.throws(
    () =>
      insert.run(
        '   ',
        'Acme S.A.S.',
        'sin-nombre@acme.test',
        null,
        'lead',
        '',
        new Date().toISOString(),
        new Date().toISOString(),
      ),
    /CHECK constraint failed/,
  );
});

test("deleting a client removes its client_services rows (FR7.1)", () => {
  const db = openTempDatabase();
  const now = new Date().toISOString();
  const clientId = db
    .prepare(`
      INSERT INTO clients (name, company, email, phone, status, notes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run('Acme', 'Acme S.A.S.', 'acme@acme.test', null, 'lead', '', now, now).lastInsertRowid;
  const service = db.prepare('SELECT id FROM services ORDER BY sort_order LIMIT 1').get();
  db.prepare('INSERT INTO client_services (client_id, service_id) VALUES (?, ?)').run(
    clientId,
    service.id,
  );

  db.prepare('DELETE FROM clients WHERE id = ?').run(clientId);

  const remaining = db
    .prepare('SELECT COUNT(*) AS total FROM client_services WHERE client_id = ?')
    .get(clientId);
  assert.equal(remaining.total, 0);
});
