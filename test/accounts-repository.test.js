'use strict';

/**
 * Repository / data access: accounts, one-time links and API keys (FR1.1,
 * FR1.2, FR7.2, FR8.3, FR9.3, NFR1).
 *
 * Each case opens its own SQLite file in a disposable directory.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');

const { openDatabase } = require('../src/db');
const accounts = require('../src/repositories/accounts');
const clients = require('../src/repositories/clients');
const { hashToken } = require('../src/domain/tokens');
const { makeClient, makeCompanyAccount, makeTempDir, removeTempDir } = require('./helpers');

const openDatabases = [];
const tempDirs = [];

function openTempDatabase() {
  const directory = makeTempDir('accounts-');
  tempDirs.push(directory);
  const db = openDatabase(`${directory}/clients.db`);
  openDatabases.push(db);
  return db;
}

test.afterEach(() => {
  while (openDatabases.length > 0) openDatabases.pop().close();
  while (tempDirs.length > 0) removeTempDir(tempDirs.pop());
});

test('creates the company, its owner and the one-time link in one transaction (FR1.1)', () => {
  const db = openTempDatabase();

  const { client, user, passwordToken } = accounts.createClientAccount(db, makeCompanyAccount());

  assert.ok(client.id > 0);
  assert.equal(client.isClient, true);
  assert.equal(clients.getClient(db, client.id).isClient, true);
  assert.equal(user.clientId, client.id);
  assert.equal(user.email, 'duena@acme.test');
  assert.equal(user.hasPassword, false);
  assert.ok(passwordToken.token.length >= 32);
  assert.ok(Date.parse(passwordToken.expiresAt) > Date.now());

  const stored = db.prepare('SELECT token_hash, used_at FROM password_setup_tokens').get();
  assert.equal(stored.token_hash, hashToken(passwordToken.token));
  assert.equal(stored.used_at, null);
});

test('refuses a duplicate owner email and leaves no company behind (FR1.1, FR9.3)', () => {
  const db = openTempDatabase();
  accounts.createClientAccount(db, makeCompanyAccount());
  const companiesBefore = db.prepare('SELECT COUNT(*) AS total FROM clients').get().total;

  assert.throws(
    () =>
      accounts.createClientAccount(
        db,
        makeCompanyAccount({ name: 'Globex', email: 'hola@globex.test', ownerEmail: 'DUENA@acme.test' }),
      ),
    (error) => error instanceof accounts.DuplicateAccountEmailError,
  );

  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM clients').get().total, companiesBefore);
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM users').get().total, 1);
  assert.equal(clients.listClients(db, { search: 'globex' }).length, 0);
});

test('consumes a one-time password token only once and refuses an expired one (FR1.2)', () => {
  const db = openTempDatabase();
  const { user, passwordToken } = accounts.createClientAccount(db, makeCompanyAccount());

  const consumed = accounts.consumePasswordToken(db, passwordToken.token);
  assert.equal(consumed.userId, user.id);
  assert.equal(consumed.email, 'duena@acme.test');
  assert.equal(accounts.consumePasswordToken(db, passwordToken.token), null);

  const fresh = accounts.issuePasswordToken(db, user.id);
  const expired = accounts.consumePasswordToken(db, fresh.token, {
    now: Date.now() + accounts.PASSWORD_TOKEN_TTL_MS + 1000,
  });
  assert.equal(expired, null);
  assert.equal(db.prepare('SELECT used_at FROM password_setup_tokens WHERE token_hash = ?').get(hashToken(fresh.token)).used_at, null);
});

test('stores an owner password as a bcrypt hash and refuses a short one (FR1.2, NFR1)', () => {
  const db = openTempDatabase();
  const { user } = accounts.createClientAccount(db, makeCompanyAccount());

  assert.throws(() => accounts.setPassword(db, user.id, 'corta'), (error) => error instanceof accounts.AccountValidationError);
  assert.equal(accounts.findPasswordHash(db, user.id), null);

  assert.equal(accounts.setPassword(db, user.id, 'clave-larga-2026'), true);
  const hash = accounts.findPasswordHash(db, user.id);
  assert.notEqual(hash, 'clave-larga-2026');
  assert.equal(bcrypt.compareSync('clave-larga-2026', hash), true);
  assert.equal(accounts.findUserByEmail(db, 'DUENA@ACME.TEST').hasPassword, true);
});

test('finds a company by its API key hash and not after rotation (FR7.2, NFR1)', () => {
  const db = openTempDatabase();
  const { client } = accounts.createClientAccount(db, makeCompanyAccount());

  assert.equal(accounts.findClientByApiKey(db, 'anx_inexistente'), null);
  assert.equal(accounts.describeApiKey(db, client.id), null);

  const first = accounts.rotateApiKey(db, client.id);
  assert.equal(accounts.findClientByApiKey(db, first.key).id, client.id);
  assert.equal(accounts.describeApiKey(db, client.id).prefix, first.prefix);
  assert.equal(
    db.prepare('SELECT COUNT(*) AS total FROM api_keys WHERE key_hash = ?').get(hashToken(first.key)).total,
    1,
  );
  assert.equal(
    db.prepare('SELECT COUNT(*) AS total FROM api_keys WHERE key_hash = ?').get(first.key).total,
    0,
  );

  const second = accounts.rotateApiKey(db, client.id);
  assert.notEqual(second.key, first.key);
  assert.equal(accounts.findClientByApiKey(db, first.key), null);
  assert.equal(accounts.findClientByApiKey(db, second.key).id, client.id);
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM api_keys WHERE client_id = ? AND revoked_at IS NULL').get(client.id).total, 1);
});

test('marks an existing prospect as a client company without duplicating it (FR8.3)', () => {
  const db = openTempDatabase();
  const prospect = clients.createClient(db, makeClient({ name: 'Prospecto Andino' }));
  assert.equal(prospect.isClient, false);

  const { client, user } = accounts.createClientAccount(
    db,
    makeCompanyAccount({ clientId: prospect.id, ownerEmail: 'andino@acme.test' }),
  );

  assert.equal(client.id, prospect.id);
  assert.equal(clients.listClients(db, { search: 'prospecto andino' }).length, 1);
  assert.equal(clients.getClient(db, prospect.id).isClient, true);
  assert.equal(user.clientId, prospect.id);
  assert.equal(accounts.markClientCompany(db, 9999), false);
});
