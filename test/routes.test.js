'use strict';

/**
 * API / endpoint behaviour over real HTTP (FR1–FR5, FR8).
 *
 * The app runs on an ephemeral port against a temporary SQLite file; the only
 * shortcut taken is signing the session cookie directly (see
 * unit-test-instructions.md).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const bcrypt = require('bcryptjs');

const { createApp } = require('../src/app');
const { openDatabase } = require('../src/db');
const repository = require('../src/repositories/clients');
const { signSession, SESSION_COOKIE_NAME } = require('../src/domain/session');
const { csrfTokenFor } = require('../src/domain/csrf');
const { makeClient, makeTempDir, removeTempDir } = require('./helpers');

const SECRET = 'secreto-de-prueba-para-rutas';
const KNOWN_PASSWORD = 'clave-compartida-2026';
const PASSWORD_HASH = bcrypt.hashSync(KNOWN_PASSWORD, 10);

const running = [];
const tempDirs = [];

async function startPanel() {
  const directory = makeTempDir('routes-');
  tempDirs.push(directory);
  const db = openDatabase(`${directory}/clients.db`);
  const server = createApp({
    db,
    config: {
      sessionSecret: SECRET,
      adminUser: 'admin',
      adminPasswordHash: PASSWORD_HASH,
      secureCookies: false,
    },
  }).listen(0);
  await once(server, 'listening');
  const panel = { db, server, base: `http://127.0.0.1:${server.address().port}` };
  running.push(panel);
  return panel;
}

function sessionCookie() {
  return `${SESSION_COOKIE_NAME}=${signSession('admin', SECRET)}`;
}

async function get(panel, path, { session = true } = {}) {
  return fetch(`${panel.base}${path}`, {
    redirect: 'manual',
    headers: session ? { cookie: sessionCookie() } : {},
  });
}

async function post(panel, path, fields, { session = true } = {}) {
  // NFR2: a state-changing request needs a token bound to its own session, so
  // the cookie and the token are derived from one signed value.
  const cookieValue = session ? signSession('admin', SECRET) : '';
  return fetch(`${panel.base}${path}`, {
    method: 'POST',
    redirect: 'manual',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      ...(cookieValue === '' ? {} : { cookie: `${SESSION_COOKIE_NAME}=${cookieValue}` }),
    },
    body: new URLSearchParams({
      ...fields,
      _csrf: csrfTokenFor(cookieValue, SECRET),
    }).toString(),
  });
}

test.afterEach(async () => {
  while (running.length > 0) {
    const panel = running.pop();
    panel.server.close();
    panel.db.close();
  }
  while (tempDirs.length > 0) removeTempDir(tempDirs.pop());
});

test('sends an anonymous request to the sign-in page and renders no client data (FR1.1)', async () => {
  const panel = await startPanel();
  repository.createClient(panel.db, makeClient({ name: 'Acme' }));

  const response = await get(panel, '/', { session: false });
  const body = await response.text();

  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/login');
  assert.equal(body.includes('Acme'), false);
});

test('creates a session for the configured credentials and refuses any other pair (FR1.2)', async () => {
  const panel = await startPanel();

  const good = await post(panel, '/login', { username: 'admin', password: KNOWN_PASSWORD }, { session: false });
  assert.equal(good.status, 302);
  assert.equal(good.headers.get('location'), '/');
  const cookies = good.headers.getSetCookie();
  assert.equal(cookies.some((cookie) => cookie.startsWith(`${SESSION_COOKIE_NAME}=`)), true);
  assert.match(cookies.join(';'), /HttpOnly/);

  const bad = await post(panel, '/login', { username: 'admin', password: 'incorrecta' }, { session: false });
  const badBody = await bad.text();
  assert.equal(bad.status, 401);
  assert.equal(bad.headers.getSetCookie().length, 0);
  assert.match(badBody, /Usuario o contraseña incorrectos/);
});

test('renders every stored client and the empty state (FR2.1)', async () => {
  const panel = await startPanel();

  const empty = await (await get(panel, '/')).text();
  assert.match(empty, /No hay clientes registrados todavía/);

  repository.createClient(panel.db, makeClient({ name: 'Acme', email: 'acme@acme.test' }));
  repository.createClient(panel.db, makeClient({ name: 'Globex', email: 'globex@globex.test' }));

  const response = await get(panel, '/');
  const body = await response.text();
  assert.equal(response.status, 200);
  assert.match(body, /Acme/);
  assert.match(body, /Globex/);
  assert.match(body, /2 clientes/);
});

test('creates a client from the form and shows it in the list (FR3.1)', async () => {
  const panel = await startPanel();

  const response = await post(panel, '/clients', {
    name: 'Inversiones Andinas',
    company: 'Andinas',
    email: 'contacto@andinas.test',
    phone: '+57 300 123 4567',
    status: 'contacted',
    notes: 'Pidió una demo',
    serviceIds: '1',
  });

  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/?aviso=creado');

  const stored = repository.listClients(panel.db, { search: 'andinas' });
  assert.equal(stored.length, 1);
  assert.equal(stored[0].services.length, 1);

  const list = await (await get(panel, '/')).text();
  assert.match(list, /Inversiones Andinas/);
});

test('updates only the edited client (FR4.1)', async () => {
  const panel = await startPanel();
  const first = repository.createClient(panel.db, makeClient({ name: 'Acme', email: 'acme@acme.test' }));
  const second = repository.createClient(panel.db, makeClient({ name: 'Globex', email: 'globex@globex.test' }));

  const response = await post(panel, `/clients/${first.id}`, {
    name: 'Acme',
    company: 'Acme S.A.S.',
    email: 'acme@acme.test',
    phone: '+57 300 999 8877',
    status: 'won',
    notes: '',
  });

  assert.equal(response.status, 302);
  assert.equal(repository.getClient(panel.db, first.id).phone, '+57 300 999 8877');
  assert.equal(repository.getClient(panel.db, first.id).status, 'won');
  assert.equal(repository.getClient(panel.db, second.id).phone, '+57 300 000 0000');
});

test('removes a client only after the confirmation is posted (FR5.1)', async () => {
  const panel = await startPanel();
  const client = repository.createClient(panel.db, makeClient({ name: 'Acme' }));

  const confirmation = await get(panel, `/clients/${client.id}/delete`);
  assert.equal(confirmation.status, 200);
  assert.match(await confirmation.text(), /Sí, eliminar/);
  assert.notEqual(repository.getClient(panel.db, client.id), null);

  const removed = await post(panel, `/clients/${client.id}/delete`, {});
  assert.equal(removed.status, 302);
  assert.equal(repository.getClient(panel.db, client.id), null);

  const afterwards = await get(panel, `/clients/${client.id}`);
  assert.equal(afterwards.status, 404);
});

test('shows the "not found" page for an unknown or deleted id (FR8.1)', async () => {
  const panel = await startPanel();

  const response = await get(panel, '/clients/9999');
  const body = await response.text();

  assert.equal(response.status, 404);
  assert.match(body, /Cliente no encontrado/);
  assert.match(body, /data-testid="client-not-found-page"/);
});
