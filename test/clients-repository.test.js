'use strict';

/**
 * Repository / data access (FR2.2, FR3.3, FR7.1).
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { openDatabase } = require('../src/db');
const repository = require('../src/repositories/clients');
const { makeClient, makeTempDir, removeTempDir } = require('./helpers');

const openDatabases = [];
const tempDirs = [];

function openTempDatabase() {
  const directory = makeTempDir('repo-');
  tempDirs.push(directory);
  const db = openDatabase(`${directory}/clients.db`);
  openDatabases.push(db);
  return db;
}

test.afterEach(() => {
  while (openDatabases.length > 0) openDatabases.pop().close();
  while (tempDirs.length > 0) removeTempDir(tempDirs.pop());
});

test('stores, reads back, updates and deletes one client (FR3.1, FR4.1, FR5.1)', () => {
  const db = openTempDatabase();

  const created = repository.createClient(db, makeClient());
  assert.ok(created.id > 0);
  assert.equal(created.name, 'Acme');
  assert.equal(created.status, 'lead');

  const remembered = makeClient({ phone: '+57 300 111 2233', notes: 'Llamar el lunes' });
  const updated = repository.updateClient(db, created.id, remembered);
  assert.equal(updated.phone, '+57 300 111 2233');
  assert.equal(updated.notes, 'Llamar el lunes');
  assert.equal(repository.getClient(db, created.id).phone, '+57 300 111 2233');

  assert.equal(repository.deleteClient(db, created.id), true);
  assert.equal(repository.getClient(db, created.id), null);
  assert.deepEqual(repository.listClients(db), []);
});

test('filters the list by a search term over name, company and email (FR2.2)', () => {
  const db = openTempDatabase();
  repository.createClient(db, makeClient({ name: 'Acme', company: 'Acme S.A.S.', email: 'uno@acme.test' }));
  repository.createClient(db, makeClient({ name: 'Globex', company: 'Globex Ltda.', email: 'dos@globex.test' }));

  const byName = repository.listClients(db, { search: 'acm' });
  assert.deepEqual(byName.map((client) => client.name), ['Acme']);

  const byCompany = repository.listClients(db, { search: 'globex ltda' });
  assert.deepEqual(byCompany.map((client) => client.name), ['Globex']);

  const byEmail = repository.listClients(db, { search: 'uno@' });
  assert.deepEqual(byEmail.map((client) => client.name), ['Acme']);
});

test('filters the list by status (FR2.2)', () => {
  const db = openTempDatabase();
  repository.createClient(db, makeClient({ name: 'Acme', email: 'a@acme.test', status: 'contacted' }));
  repository.createClient(db, makeClient({ name: 'Globex', email: 'b@globex.test', status: 'won' }));

  const contacted = repository.listClients(db, { status: 'contacted' });
  assert.deepEqual(contacted.map((client) => client.name), ['Acme']);

  const all = repository.listClients(db, { status: 'no-existe' });
  assert.equal(all.length, 2);
});

test('rejects a duplicate email and leaves the existing client unchanged (FR3.3)', () => {
  const db = openTempDatabase();
  const original = repository.createClient(db, makeClient({ email: 'a@b.com', company: 'Original' }));

  assert.throws(
    () => repository.createClient(db, makeClient({ name: 'Impostor', email: 'A@B.COM' })),
    (error) => error instanceof repository.DuplicateEmailError,
  );

  const stored = repository.getClient(db, original.id);
  assert.equal(stored.company, 'Original');
  assert.equal(repository.listClients(db).length, 1);
});

test('replaces the interest set and returns it ordered by catalogue position (FR7.1)', () => {
  const db = openTempDatabase();
  const created = repository.createClient(db, makeClient());
  const catalogue = repository.listServices(db);
  assert.equal(catalogue.length, 12);

  const [first, , third] = catalogue;
  repository.setClientServices(db, created.id, [third.id, first.id]);
  assert.deepEqual(
    repository.getClient(db, created.id).services.map((service) => service.name),
    [first.name, third.name],
  );

  repository.setClientServices(db, created.id, [third.id]);
  assert.deepEqual(
    repository.getClient(db, created.id).services.map((service) => service.name),
    [third.name],
  );

  repository.setClientServices(db, created.id, []);
  assert.deepEqual(repository.getClient(db, created.id).services, []);
});
