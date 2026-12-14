'use strict';

/**
 * The published configuration API (FR7.1–FR7.3).
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const accounts = require('../src/repositories/accounts');
const configuration = require('../src/repositories/configuration');
const { PARAMETER_KEYS } = require('../src/domain/parameters');
const { createTestPanel } = require('./http-helpers');
const { makeCompanyAccount } = require('./helpers');

const panel = createTestPanel();

test.afterEach(() => panel.stopAll());

function companyWithKey(db, overrides = {}) {
  const created = accounts.createClientAccount(db, makeCompanyAccount(overrides));
  const key = accounts.rotateApiKey(db, created.client.id);
  return { clientId: created.client.id, key: key.key };
}

test('returns the six published values with the revision and the company (FR7.1)', async () => {
  const running = await panel.start();
  const { clientId, key } = companyWithKey(running.db, { name: 'Acme' });

  configuration.setDraft(running.db, clientId, 'app_title', 'Consola Acme');
  configuration.setDraft(running.db, clientId, 'items_per_page', 50);
  configuration.publish(running.db, clientId, { author: 'duena@acme.test' });

  const response = await fetch(`${running.base}/api/v1/config`, { headers: { 'x-api-key': key } });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.company, 'Acme');
  assert.equal(body.revision, 1);
  assert.deepEqual(Object.keys(body.config).sort(), [...PARAMETER_KEYS].sort());
  assert.equal(body.config.app_title, 'Consola Acme');
  assert.equal(body.config.items_per_page, 50);
  assert.equal(body.config.default_currency, 'COP');
});

test('accepts the key as a bearer token too (FR7.1)', async () => {
  const running = await panel.start();
  const { key } = companyWithKey(running.db);

  const response = await fetch(`${running.base}/api/v1/config`, {
    headers: { authorization: `Bearer ${key}` },
  });

  assert.equal(response.status, 200);
});

test('answers 401 with no company data for a missing or wrong key (FR7.1)', async () => {
  const running = await panel.start();
  companyWithKey(running.db, { name: 'Acme' });

  const missing = await fetch(`${running.base}/api/v1/config`);
  const missingBody = await missing.text();
  assert.equal(missing.status, 401);
  assert.equal(missingBody.includes('Acme'), false);
  assert.equal(JSON.parse(missingBody).config, undefined);

  const wrong = await fetch(`${running.base}/api/v1/config`, { headers: { 'x-api-key': 'anx_inventada' } });
  assert.equal(wrong.status, 401);
  assert.equal((await wrong.text()).includes('Acme'), false);
});

test('never serves a draft value (FR7.3)', async () => {
  const running = await panel.start();
  const { clientId, key } = companyWithKey(running.db);

  configuration.setDraft(running.db, clientId, 'app_title', 'Publicado');
  configuration.publish(running.db, clientId, { author: 'a' });
  configuration.setDraft(running.db, clientId, 'app_title', 'Borrador secreto');
  configuration.setDraft(running.db, clientId, 'primary_color', '#123456');

  const body = await (await fetch(`${running.base}/api/v1/config`, { headers: { 'x-api-key': key } })).json();

  assert.equal(body.config.app_title, 'Publicado');
  assert.notEqual(body.config.primary_color, '#123456');
  assert.equal(body.revision, 1);
});

test('a rotated key stops working and the previous one is refused (FR7.2)', async () => {
  const running = await panel.start();
  const { clientId, key: firstKey } = companyWithKey(running.db);

  const rotated = accounts.rotateApiKey(running.db, clientId);

  const withOldKey = await fetch(`${running.base}/api/v1/config`, { headers: { 'x-api-key': firstKey } });
  assert.equal(withOldKey.status, 401);

  const withNewKey = await fetch(`${running.base}/api/v1/config`, { headers: { 'x-api-key': rotated.key } });
  assert.equal(withNewKey.status, 200);
});

test("returns only the calling company's configuration (FR7.1)", async () => {
  const running = await panel.start();
  const mine = companyWithKey(running.db, { name: 'Acme' });
  const other = companyWithKey(running.db, {
    name: 'Globex',
    company: 'Globex Ltda.',
    email: 'b@globex.test',
    ownerEmail: 'dueno@globex.test',
  });

  configuration.setDraft(running.db, other.clientId, 'app_title', 'Consola Globex');
  configuration.publish(running.db, other.clientId, { author: 'a' });

  const body = await (await fetch(`${running.base}/api/v1/config`, { headers: { 'x-api-key': mine.key } })).json();

  assert.equal(body.company, 'Acme');
  assert.equal(body.revision, 0);
  assert.equal(body.config.app_title, 'Atlantis-Nexus');
  assert.equal(JSON.stringify(body).includes('Globex'), false);
});
