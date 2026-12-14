'use strict';

/**
 * The staff surface this increment adds: accounts, the one-time link, API keys
 * and entitlement revocation (FR1.1, FR1.2, FR3.3, FR7.2, FR8.2, FR8.3).
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const clients = require('../src/repositories/clients');
const accounts = require('../src/repositories/accounts');
const entitlements = require('../src/repositories/entitlements');
const { createTestPanel } = require('./http-helpers');
const { makeClient, makeCompanyAccount } = require('./helpers');

const CLIENT_PASSWORD = 'clave-cliente-2026';
const panel = createTestPanel();

test.afterEach(() => panel.stopAll());

test('creates a company account, shows the one-time link once and lets the owner set a password (FR1.1, FR1.2)', async () => {
  const running = await panel.start();
  const staff = panel.staffSession(running);

  const created = await panel.post(
    running,
    '/accounts',
    { name: 'Acme', company: 'Acme S.A.S.', email: 'contacto@acme.test', ownerEmail: 'duena@acme.test' },
    { sessionValue: staff },
  );
  const createdBody = await created.text();
  assert.equal(created.status, 200);
  assert.match(createdBody, /data-testid="password-link-value"/);

  const link = /\/consola\/clave\/([A-Za-z0-9_-]+)/.exec(createdBody);
  assert.ok(link, 'la página debe mostrar el enlace de un solo uso');
  assert.equal(clients.listClients(running.db, { search: 'acme' }).length, 1);
  assert.equal(clients.listClients(running.db, { search: 'acme' })[0].isClient, true);

  const form = await panel.get(running, `/consola/clave/${link[1]}`);
  assert.equal(form.status, 200);
  assert.match(await form.text(), /Define tu contraseña/);

  const mismatch = await panel.post(running, `/consola/clave/${link[1]}`, {
    password: CLIENT_PASSWORD,
    passwordConfirm: 'otra-clave-distinta',
  });
  assert.equal(mismatch.status, 400);
  assert.equal(accounts.findPasswordHash(running.db, 1), null);

  const saved = await panel.post(running, `/consola/clave/${link[1]}`, {
    password: CLIENT_PASSWORD,
    passwordConfirm: CLIENT_PASSWORD,
  });
  assert.equal(saved.status, 302);
  assert.equal(saved.headers.get('location'), '/consola/entrar?aviso=clave');
  assert.notEqual(accounts.findPasswordHash(running.db, 1), null);

  const reused = await panel.get(running, `/consola/clave/${link[1]}`);
  assert.equal(reused.status, 410);
  assert.match(await reused.text(), /ya fue usado o venció/);

  const signIn = await panel.post(running, '/consola/entrar', {
    email: 'duena@acme.test',
    password: CLIENT_PASSWORD,
  });
  assert.equal(signIn.status, 302);
  assert.equal(signIn.headers.get('location'), '/consola');
});

test('refuses a duplicate owner email and shows the message beside the field (FR1.1)', async () => {
  const running = await panel.start();
  const staff = panel.staffSession(running);
  const payload = { name: 'Acme', email: 'contacto@acme.test', ownerEmail: 'duena@acme.test' };
  await panel.post(running, '/accounts', payload, { sessionValue: staff });

  const duplicate = await panel.post(
    running,
    '/accounts',
    { ...payload, name: 'Globex', email: 'hola@globex.test' },
    { sessionValue: staff },
  );
  const body = await duplicate.text();

  assert.equal(duplicate.status, 409);
  assert.match(body, /account-form-error-ownerEmail/);
  assert.match(body, /Ya existe una cuenta con ese correo/);
  assert.equal(clients.listClients(running.db, { search: 'globex' }).length, 0);
});

test('marks an existing prospect as a client company and reuses the row (FR8.3)', async () => {
  const running = await panel.start();
  const staff = panel.staffSession(running);
  const prospect = clients.createClient(running.db, makeClient({ name: 'Prospecto Andino' }));

  const form = await panel.get(running, `/clients/${prospect.id}/account`, { sessionValue: staff });
  assert.equal(form.status, 200);
  assert.match(await form.text(), /Prospecto Andino/);

  const created = await panel.post(
    running,
    `/clients/${prospect.id}/account`,
    { ownerEmail: 'andino@acme.test' },
    { sessionValue: staff },
  );
  assert.equal(created.status, 200);

  const stored = clients.getClient(running.db, prospect.id);
  assert.equal(stored.isClient, true);
  assert.equal(clients.listClients(running.db, { search: 'prospecto andino' }).length, 1);
  assert.equal(accounts.findUserByClientId(running.db, prospect.id).email, 'andino@acme.test');

  const detail = await panel.get(running, `/clients/${prospect.id}`, { sessionValue: staff });
  assert.match(await detail.text(), /client-account-section/);
});

test('revokes an entitlement for staff and records who did it (FR3.3)', async () => {
  const running = await panel.start();
  const staff = panel.staffSession(running);
  const account = accounts.createClientAccount(running.db, makeCompanyAccount());
  const product = entitlements.listProducts(running.db, account.client.id)[0];
  entitlements.setEntitlement(running.db, {
    clientId: account.client.id,
    serviceId: product.id,
    active: true,
    actor: { type: 'client', label: account.user.email },
  });

  const detail = await panel.get(running, `/clients/${account.client.id}`, { sessionValue: staff });
  assert.match(await detail.text(), new RegExp(`staff-entitlement-revoke-button-${product.id}`));

  const revoked = await panel.post(
    running,
    `/clients/${account.client.id}/entitlements/${product.id}/revoke`,
    {},
    { sessionValue: staff },
  );
  assert.equal(revoked.status, 302);
  assert.equal(entitlements.listProducts(running.db, account.client.id)[0].active, false);

  const events = entitlements.listEvents(running.db, account.client.id);
  assert.equal(events[0].action, 'revoke');
  assert.equal(events[0].actorType, 'staff');
  assert.equal(events.length, 2);
});

test('generates an API key once, shows it in full and keeps only its prefix afterwards (FR7.2, FR8.2)', async () => {
  const running = await panel.start();
  const staff = panel.staffSession(running);
  const account = accounts.createClientAccount(running.db, makeCompanyAccount());

  const generated = await panel.post(
    running,
    `/clients/${account.client.id}/api-key`,
    {},
    { sessionValue: staff },
  );
  const body = await generated.text();

  assert.equal(generated.status, 200);
  const revealed = /data-testid="api-key-value">(anx_[A-Za-z0-9_-]+)</.exec(body);
  assert.ok(revealed, 'la clave completa debe mostrarse una vez');
  assert.equal(body.includes(accounts.describeApiKey(running.db, account.client.id).prefix), true);

  const later = await panel.get(running, `/clients/${account.client.id}`, { sessionValue: staff });
  const laterBody = await later.text();
  assert.equal(laterBody.includes(revealed[1]), false);
  assert.match(laterBody, /api-key-state/);
});

test('issues a fresh password link from the client detail page (FR1.2, FR8.2)', async () => {
  const running = await panel.start();
  const staff = panel.staffSession(running);
  const account = accounts.createClientAccount(running.db, makeCompanyAccount());

  const response = await panel.post(
    running,
    `/clients/${account.client.id}/password-link`,
    {},
    { sessionValue: staff },
  );
  const body = await response.text();

  assert.equal(response.status, 200);
  assert.match(body, /\/consola\/clave\/[A-Za-z0-9_-]+/);
});

test('refuses a staff action without a CSRF token (NFR2)', async () => {
  const running = await panel.start();
  const staff = panel.staffSession(running);

  const response = await panel.post(
    running,
    '/accounts',
    { name: 'Acme', email: 'contacto@acme.test', ownerEmail: 'duena@acme.test' },
    { sessionValue: staff, csrf: 'token-invalido' },
  );

  assert.equal(response.status, 403);
  assert.equal(clients.listClients(running.db).length, 0);
  assert.equal(accounts.findUserByEmail(running.db, 'duena@acme.test'), null);
});
