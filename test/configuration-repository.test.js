'use strict';

/**
 * Repository / data access: drafts, publishing and revisions (FR4.4, FR6.1–
 * FR6.4, FR9.3).
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { openDatabase } = require('../src/db');
const clients = require('../src/repositories/clients');
const configuration = require('../src/repositories/configuration');
const { effectiveValues, defaults } = require('../src/domain/parameters');
const { makeClient, makeTempDir, removeTempDir } = require('./helpers');

const openDatabases = [];
const tempDirs = [];

function openTempDatabase() {
  const directory = makeTempDir('configuration-');
  tempDirs.push(directory);
  const db = openDatabase(`${directory}/clients.db`);
  openDatabases.push(db);
  return db;
}

function storedCompany(db, overrides = {}) {
  return clients.createClient(db, makeClient(overrides));
}

test.afterEach(() => {
  while (openDatabases.length > 0) openDatabases.pop().close();
  while (tempDirs.length > 0) removeTempDir(tempDirs.pop());
});

test('keeps a draft separate from the published values (FR6.1)', () => {
  const db = openTempDatabase();
  const company = storedCompany(db);

  configuration.setDraft(db, company.id, 'items_per_page', 50);

  assert.equal(effectiveValues(configuration.getOverride(db, company.id)).items_per_page, 20);
  assert.deepEqual(configuration.getDraft(db, company.id), { items_per_page: '50' });
  assert.equal(configuration.latestRevision(db, company.id), null);
});

test('publishes the draft as revision 1, then 2, and creates nothing when nothing changed (FR6.2)', () => {
  const db = openTempDatabase();
  const company = storedCompany(db);

  configuration.setDraft(db, company.id, 'app_title', 'Andes');
  const first = configuration.publish(db, company.id, { author: 'duena@acme.test' });
  assert.equal(first.created, true);
  assert.equal(first.revision.number, 1);
  assert.equal(first.revision.values.app_title, 'Andes');
  assert.equal(first.revision.createdBy, 'duena@acme.test');
  assert.deepEqual(first.changed, ['app_title']);
  assert.equal(Object.keys(first.revision.values).length, 6);
  assert.deepEqual(configuration.getDraft(db, company.id), {});

  configuration.setDraft(db, company.id, 'items_per_page', 40);
  const second = configuration.publish(db, company.id, { author: 'duena@acme.test' });
  assert.equal(second.revision.number, 2);
  assert.deepEqual(second.changed, ['items_per_page']);

  const unchanged = configuration.publish(db, company.id, { author: 'duena@acme.test' });
  assert.equal(unchanged.created, false);
  assert.equal(unchanged.revision.number, 2);
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM config_revisions WHERE client_id = ?').get(company.id).total, 2);

  const revisionOne = configuration.getRevision(db, company.id, 1);
  assert.equal(revisionOne.values.items_per_page, '20');
});

test('rolls back by publishing the old values as the next revision (FR6.3, FR6.4)', () => {
  const db = openTempDatabase();
  const company = storedCompany(db);

  configuration.setDraft(db, company.id, 'app_title', 'Andes');
  configuration.publish(db, company.id, { author: 'a' });
  configuration.setDraft(db, company.id, 'app_title', 'Andes 2');
  configuration.setDraft(db, company.id, 'primary_color', '#FF0000');
  configuration.publish(db, company.id, { author: 'a' });

  const rolled = configuration.rollback(db, company.id, 1, { author: 'staff' });
  assert.equal(rolled.created, true);
  assert.equal(rolled.revision.number, 3);
  assert.equal(rolled.revision.values.app_title, 'Andes');
  assert.equal(rolled.revision.values.primary_color, defaults().primary_color);
  assert.equal(rolled.revision.createdBy, 'staff');

  const history = configuration.listRevisions(db, company.id);
  assert.deepEqual(
    history.map((revision) => revision.number),
    [3, 2, 1],
  );
  assert.equal(history[1].values.app_title, 'Andes 2');
  assert.deepEqual(history[1].changedKeys.sort(), ['app_title', 'primary_color']);
  assert.equal(configuration.getOverride(db, company.id).primary_color, undefined);
});

test('removes an override when a parameter is reset (FR4.4)', () => {
  const db = openTempDatabase();
  const company = storedCompany(db);

  configuration.setDraft(db, company.id, 'primary_color', '#123456');
  configuration.publish(db, company.id, { author: 'a' });
  assert.equal(configuration.getOverride(db, company.id).primary_color, '#123456');

  assert.equal(configuration.clearOverride(db, company.id, 'primary_color'), true);
  assert.equal(effectiveValues(configuration.getOverride(db, company.id)).primary_color, defaults().primary_color);
  assert.equal(configuration.clearOverride(db, company.id, 'primary_color'), false);
});

test('leaves no partial revision when publishing fails half-way (FR9.3)', () => {
  const db = openTempDatabase();
  const company = storedCompany(db);
  configuration.setDraft(db, company.id, 'app_title', 'Andes');

  db.exec(`
    CREATE TRIGGER fallo_publicacion
    BEFORE INSERT ON config_revision_values
    WHEN NEW.param_key = 'show_advanced_options'
    BEGIN
      SELECT RAISE(ABORT, 'fallo de publicación');
    END;
  `);

  assert.throws(() => configuration.publish(db, company.id, { author: 'a' }), /fallo de publicación/);

  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM config_revisions').get().total, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM config_revision_values').get().total, 0);
  assert.deepEqual(configuration.getOverride(db, company.id), {});
  assert.deepEqual(configuration.getDraft(db, company.id), { app_title: 'Andes' });
});

test('answers null for a revision number that belongs to no company (FR2.2)', () => {
  const db = openTempDatabase();
  const company = storedCompany(db);

  configuration.setDraft(db, company.id, 'app_title', 'Andes');
  configuration.publish(db, company.id, { author: 'a' });

  assert.equal(configuration.getRevision(db, company.id, 9), null);
  assert.equal(configuration.rollback(db, company.id, 9), null);
  assert.equal(configuration.getRevision(db, company.id, 'no-es-numero'), null);
});
