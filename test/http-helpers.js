'use strict';

/**
 * Shared HTTP harness for the route suites.
 *
 * Each suite builds its own harness, starts the app on an ephemeral port against
 * a temporary SQLite file, and closes everything in `afterEach`. Sessions are
 * signed directly with the suite's own secret (see unit-test-instructions.md).
 */

const { once } = require('node:events');
const bcrypt = require('bcryptjs');

const { createApp } = require('../src/app');
const { openDatabase } = require('../src/db');
const session = require('../src/domain/session');
const { csrfTokenFor } = require('../src/domain/csrf');
const { createLoginThrottle } = require('../src/domain/throttle');
const { makeTempDir, removeTempDir } = require('./helpers');

const SECRET = 'secreto-de-prueba-para-rutas-de-consola';
const STAFF_USER = 'admin';
const STAFF_PASSWORD = 'clave-compartida-2026';
const STAFF_PASSWORD_HASH = bcrypt.hashSync(STAFF_PASSWORD, 10);

function cookieHeader(sessionValue, kind) {
  return `${session.SESSION_KINDS[kind].cookie}=${sessionValue}`;
}

/**
 * One suite's worth of running apps and disposable directories.
 *
 * @param {{config?: object}} [options] config overrides for every app it starts.
 */
function createTestPanel({ config = {} } = {}) {
  const running = [];
  const directories = [];

  /** Start the app on an ephemeral port; resolves once it is listening. */
  async function start(overrides = {}) {
    const directory = makeTempDir('http-');
    directories.push(directory);
    const db = openDatabase(`${directory}/clients.db`);
    const appConfig = {
      sessionSecret: SECRET,
      adminUser: STAFF_USER,
      adminPasswordHash: STAFF_PASSWORD_HASH,
      secureCookies: false,
      ...config,
      ...overrides.config,
    };
    const throttle = overrides.throttle ?? config.throttle ?? createLoginThrottle();

    const server = createApp({ db, config: appConfig, throttle }).listen(0);
    await once(server, 'listening');

    const panel = {
      db,
      throttle,
      config: appConfig,
      base: `http://127.0.0.1:${server.address().port}`,
      server,
    };
    running.push(panel);
    return panel;
  }

  /** Close every app this harness started and delete its files. */
  function stopAll() {
    while (running.length > 0) {
      const panel = running.pop();
      panel.server.close();
      panel.db.close();
    }
    while (directories.length > 0) removeTempDir(directories.pop());
  }

  /** A signed staff session value for `panel`. */
  function staffSession(panel) {
    return session.signSession(STAFF_USER, panel.config.sessionSecret);
  }

  /** A signed client session value carrying one company (FR2.1). */
  function clientSession(panel, account) {
    return session.signClientSession(
      { userId: account.userId, clientId: account.clientId, email: account.email },
      panel.config.sessionSecret,
    );
  }

  /**
   * GET a page.
   *
   * @param {{sessionValue?: string|null, kind?: 'staff'|'client'}} [options]
   */
  async function get(panel, path, { sessionValue = null, kind = 'staff' } = {}) {
    const headers = sessionValue === null ? {} : { cookie: cookieHeader(sessionValue, kind) };
    return fetch(`${panel.base}${path}`, { redirect: 'manual', headers });
  }

  /**
   * POST a form with a CSRF token bound to the same session (NFR2).
   *
   * @param {object} fields form fields.
   * @param {{sessionValue?: string|null, kind?: 'staff'|'client', csrf?: string,
   *   headers?: object}} [options]
   */
  async function post(panel, path, fields = {}, { sessionValue = null, kind = 'staff', csrf, headers = {} } = {}) {
    const csrfToken = csrf ?? csrfTokenFor(sessionValue ?? '', panel.config.sessionSecret);
    const requestHeaders = {
      'content-type': 'application/x-www-form-urlencoded',
      ...(sessionValue === null ? {} : { cookie: cookieHeader(sessionValue, kind) }),
      ...headers,
    };

    return fetch(`${panel.base}${path}`, {
      method: 'POST',
      redirect: 'manual',
      headers: requestHeaders,
      body: new URLSearchParams({ ...fields, _csrf: csrfToken }).toString(),
    });
  }

  return { start, stopAll, staffSession, clientSession, get, post, SECRET };
}

module.exports = {
  createTestPanel,
  SECRET,
  STAFF_USER,
  STAFF_PASSWORD,
  STAFF_PASSWORD_HASH,
};
