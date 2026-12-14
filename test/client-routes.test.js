'use strict';

/**
 * API / endpoint behaviour of the client console (FR1.3, FR1.4, FR2.2, FR2.3,
 * FR3.2, NFR2).
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const accounts = require('../src/repositories/accounts');
const entitlements = require('../src/repositories/entitlements');
const configuration = require('../src/repositories/configuration');
const session = require('../src/domain/session');
const { BLOCKED_MESSAGE } = require('../src/domain/throttle');
const { createTestPanel, STAFF_PASSWORD } = require('./http-helpers');
const { makeCompanyAccount } = require('./helpers');

const CLIENT_PASSWORD = 'clave-cliente-2026';
const panel = createTestPanel();

test.afterEach(() => panel.stopAll());

/** A company with a signable owner account, created through the repository. */
function companyWithAccount(db, overrides = {}) {
  const created = accounts.createClientAccount(db, makeCompanyAccount(overrides));
  accounts.consumePasswordToken(db, created.passwordToken.token);
  accounts.setPassword(db, created.user.id, CLIENT_PASSWORD);
  return { userId: created.user.id, clientId: created.client.id, email: created.user.email };
}

async function signIn(running, email, password = CLIENT_PASSWORD) {
  return panel.post(running, '/consola/entrar', { email, password });
}

test('signs a client in to the console and never to a staff route (FR1.3, FR2.3)', async () => {
  const running = await panel.start();
  const account = companyWithAccount(running.db);

  const signedIn = await signIn(running, account.email);
  assert.equal(signedIn.status, 302);
  assert.equal(signedIn.headers.get('location'), '/consola');
  const cookie = signedIn.headers.getSetCookie().join(';');
  assert.match(cookie, /panel_client_session=/);
  assert.match(cookie, /HttpOnly/);

  const clientSession = panel.clientSession(running, account);
  const home = await panel.get(running, '/consola', { sessionValue: clientSession, kind: 'client' });
  assert.equal(home.status, 200);
  assert.match(await home.text(), /console-home-page/);

  const staffRoute = await panel.get(running, '/', { sessionValue: clientSession, kind: 'client' });
  assert.equal(staffRoute.status, 302);
  assert.equal(staffRoute.headers.get('location'), '/login');

  const staffSession = panel.staffSession(running);
  const consoleRoute = await panel.get(running, '/consola', { sessionValue: staffSession });
  assert.equal(consoleRoute.status, 302);
  assert.equal(consoleRoute.headers.get('location'), '/consola/entrar');
});

test("answers 404 with no data for another company's revision (FR2.2)", async () => {
  const running = await panel.start();
  const mine = companyWithAccount(running.db, { email: 'a@acme.test', ownerEmail: 'duena@acme.test' });
  const other = companyWithAccount(running.db, {
    name: 'Globex',
    company: 'Globex Ltda.',
    email: 'b@globex.test',
    ownerEmail: 'dueno@globex.test',
  });

  configuration.setDraft(running.db, other.clientId, 'app_title', 'Titulo de Globex');
  configuration.publish(running.db, other.clientId, { author: 'dueno@globex.test' });

  const response = await panel.get(running, '/consola/revisiones/1', {
    sessionValue: panel.clientSession(running, mine),
    kind: 'client',
  });
  const body = await response.text();

  assert.equal(response.status, 404);
  assert.match(body, /console-not-found-page/);
  assert.equal(body.includes('Titulo de Globex'), false);
  assert.equal(body.includes('Globex'), false);

  const own = await panel.get(running, '/consola/revisiones/9', {
    sessionValue: panel.clientSession(running, other),
    kind: 'client',
  });
  assert.equal(own.status, 404);
});

test('activates and deactivates a product immediately, one event each (FR3.2)', async () => {
  const running = await panel.start();
  const account = companyWithAccount(running.db);
  const clientSession = panel.clientSession(running, account);
  const product = entitlements.listProducts(running.db, account.clientId)[0];
  assert.equal(product.active, false);

  const activated = await panel.post(running, `/consola/productos/${product.id}/activar`, {}, {
    sessionValue: clientSession,
    kind: 'client',
  });
  assert.equal(activated.status, 302);
  assert.equal(
    entitlements.listProducts(running.db, account.clientId)[0].active,
    true,
  );
  let events = entitlements.listEvents(running.db, account.clientId);
  assert.equal(events.length, 1);
  assert.equal(events[0].action, 'activate');
  assert.equal(events[0].actorType, 'client');

  const page = await panel.get(running, '/consola/productos', { sessionValue: clientSession, kind: 'client' });
  assert.match(await page.text(), new RegExp(`product-state-${product.id}"[^>]*data-active="true"`));

  await panel.post(running, `/consola/productos/${product.id}/desactivar`, {}, {
    sessionValue: clientSession,
    kind: 'client',
  });
  assert.equal(entitlements.listProducts(running.db, account.clientId)[0].active, false);
  events = entitlements.listEvents(running.db, account.clientId);
  assert.equal(events.length, 2);
  assert.equal(events[0].action, 'deactivate');
});

test('refuses a state-changing request without a CSRF token and writes nothing (NFR2)', async () => {
  const running = await panel.start();
  const account = companyWithAccount(running.db);
  const clientSession = panel.clientSession(running, account);
  const product = entitlements.listProducts(running.db, account.clientId)[0];

  const response = await panel.post(running, `/consola/productos/${product.id}/activar`, {}, {
    sessionValue: clientSession,
    kind: 'client',
    csrf: '',
  });

  assert.equal(response.status, 403);
  assert.match(await response.text(), /client-forbidden-page/);
  assert.equal(entitlements.listProducts(running.db, account.clientId)[0].active, false);
  assert.equal(entitlements.listEvents(running.db, account.clientId).length, 0);
});

test('refuses the sixth sign-in attempt even with the right password (FR1.3, NFR3)', async () => {
  const running = await panel.start();
  const account = companyWithAccount(running.db);

  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const failed = await signIn(running, account.email, 'clave-incorrecta');
    assert.equal(failed.status, 401);
  }

  const blocked = await signIn(running, account.email);
  const body = await blocked.text();
  assert.equal(blocked.status, 429);
  assert.match(body, new RegExp(BLOCKED_MESSAGE.slice(0, 24)));
  assert.equal(blocked.headers.getSetCookie().length, 0);

  const unknown = await signIn(running, 'nadie@acme.test', 'clave-incorrecta');
  assert.equal(unknown.status, 401);
  assert.match(await unknown.text(), /Correo o contraseña incorrectos/);
});

test('ends the session on sign-out and sends the visitor back to the console sign-in (FR1.4)', async () => {
  const running = await panel.start();
  const account = companyWithAccount(running.db);

  const response = await panel.post(running, '/consola/salir', {}, {
    sessionValue: panel.clientSession(running, account),
    kind: 'client',
  });

  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/consola/entrar');
  assert.match(response.headers.getSetCookie().join(';'), /panel_client_session=;.*Max-Age=0/);

  const anonymous = await panel.get(running, '/consola');
  assert.equal(anonymous.status, 302);
  assert.equal(anonymous.headers.get('location'), '/consola/entrar');
});

test('keeps the staff sign-in working with its own cookie (FR8.1)', async () => {
  const running = await panel.start();

  const response = await panel.post(
    running,
    '/login',
    { username: 'admin', password: STAFF_PASSWORD },
    { sessionValue: null },
  );

  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/');
  assert.match(response.headers.getSetCookie().join(';'), new RegExp(`^${session.SESSION_COOKIE_NAME}=`));
});
