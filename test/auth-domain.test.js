'use strict';

/**
 * Business logic: tokens, CSRF, throttling and the two session kinds (FR1.2,
 * FR1.3, FR2.3, NFR1, NFR2, NFR3).
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  generateOneTimeToken,
  generateApiKey,
  hashToken,
  prefixOf,
  tokensMatch,
} = require('../src/domain/tokens');
const { csrfTokenFor, verifyCsrfToken, requireCsrf, CSRF_FIELD } = require('../src/domain/csrf');
const { createLoginThrottle, BLOCKED_MESSAGE, MAX_ATTEMPTS } = require('../src/domain/throttle');
const session = require('../src/domain/session');

const SECRET = 'secreto-de-prueba-para-dominio';

test('hashes a token, matches it in constant time and never stores the raw value (FR1.2, NFR1)', () => {
  const token = generateOneTimeToken();
  const hash = hashToken(token);

  assert.notEqual(hash, token);
  assert.equal(hash.length, 64);
  assert.equal(tokensMatch(token, hash), true);
  assert.equal(tokensMatch('otro-token', hash), false);
  assert.equal(tokensMatch('', hash), false);
  assert.equal(tokensMatch(token, ''), false);
  assert.notEqual(generateOneTimeToken(), token);
});

test('derives a short recognisable prefix from an API key (FR7.2)', () => {
  const key = generateApiKey();
  assert.match(key, /^anx_/);
  assert.equal(prefixOf(key), key.slice(0, 12));
  assert.equal(key.startsWith(prefixOf(key)), true);
  assert.notEqual(prefixOf(key), key);
});

test('accepts a CSRF token bound to the session and rejects any other (NFR2)', () => {
  const sessionValue = session.signSession('admin', SECRET);
  const token = csrfTokenFor(sessionValue, SECRET);

  assert.equal(verifyCsrfToken({ token, sessionValue, secret: SECRET }), true);
  assert.equal(verifyCsrfToken({ token, sessionValue: 'otra-sesion', secret: SECRET }), false);
  assert.equal(verifyCsrfToken({ token, sessionValue, secret: 'otro-secreto' }), false);
  assert.equal(verifyCsrfToken({ token: '', sessionValue, secret: SECRET }), false);
  assert.equal(verifyCsrfToken({ token, sessionValue, secret: '' }), false);
});

test('lets a safe request through and refuses a state-changing one without a token (NFR2)', () => {
  const middleware = requireCsrf({ secret: SECRET, onReject: (req, res) => res.reject() });
  const sessionValue = session.signSession('admin', SECRET);
  const cookie = `${session.SESSION_COOKIE_NAME}=${sessionValue}`;
  const token = csrfTokenFor(sessionValue, SECRET);

  const safe = { method: 'GET', headers: { cookie } };
  let nextCalls = 0;
  middleware(safe, {}, () => {
    nextCalls += 1;
  });
  assert.equal(nextCalls, 1);

  let rejected = 0;
  let accepted = 0;
  const response = { reject: () => (rejected += 1) };

  middleware({ method: 'POST', headers: { cookie }, body: {} }, response, () => (accepted += 1));
  middleware(
    { method: 'POST', headers: { cookie }, body: { [CSRF_FIELD]: 'falso' } },
    response,
    () => (accepted += 1),
  );
  assert.equal(rejected, 2);
  assert.equal(accepted, 0);

  middleware({ method: 'POST', headers: { cookie }, body: { [CSRF_FIELD]: token } }, response, () =>
    (accepted += 1),
  );
  assert.equal(accepted, 1);
});

test('refuses the sixth attempt in the window and forgives the fifth only after it passes (FR1.3, NFR3)', () => {
  let clock = Date.parse('2026-03-01T10:00:00.000Z');
  const throttle = createLoginThrottle({ now: () => clock });
  const email = 'Duena@Acme.test';

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    assert.equal(throttle.isBlocked(email), false);
    throttle.registerFailure(email);
  }
  assert.equal(throttle.isBlocked(email), true);
  assert.equal(throttle.isBlocked('duena@acme.test'), true);
  assert.equal(throttle.isBlocked('otra@acme.test'), false);
  assert.match(BLOCKED_MESSAGE, /Demasiados intentos/);

  clock += 10 * 60 * 1000 + 1;
  assert.equal(throttle.isBlocked(email), false);
  assert.equal(throttle.failureCount(email), 0);

  throttle.registerFailure(email);
  throttle.clear(email);
  assert.equal(throttle.failureCount(email), 0);
});

test('keeps the staff and the client session apart, and refuses the other kind (FR2.3)', () => {
  const staffToken = session.signSession('admin', SECRET);
  const clientToken = session.signClientSession(
    { userId: 4, clientId: 7, email: 'duena@acme.test' },
    SECRET,
  );

  assert.equal(session.readSession(staffToken, SECRET).kind, 'staff');
  const client = session.readSession(clientToken, SECRET);
  assert.equal(client.kind, 'client');
  assert.equal(client.clientId, 7);

  assert.equal(
    session.sessionFor({ headers: { cookie: `${session.CLIENT_SESSION_COOKIE_NAME}=${clientToken}` } }, SECRET, 'staff'),
    null,
  );
  assert.equal(
    session.sessionFor({ headers: { cookie: `${session.CLIENT_SESSION_COOKIE_NAME}=${clientToken}` } }, SECRET, 'client').clientId,
    7,
  );
  assert.equal(
    session.sessionFor({ headers: { cookie: `${session.SESSION_COOKIE_NAME}=${staffToken}` } }, SECRET, 'client'),
    null,
  );

  const redirects = [];
  session.requireSession('client', SECRET)(
    { headers: { cookie: `${session.SESSION_COOKIE_NAME}=${staffToken}` } },
    { redirect: (location) => redirects.push(location) },
    () => {
      throw new Error('no debería llegar al manejador');
    },
  );
  assert.deepEqual(redirects, ['/consola/entrar']);

  const clientCookie = `${session.CLIENT_SESSION_COOKIE_NAME}=${clientToken}`;
  assert.match(session.serializeSessionCookie(clientToken, { kind: 'client' }), /^panel_client_session=/);
  assert.match(session.clearSessionCookie({ kind: 'client' }), /^panel_client_session=;.*Max-Age=0/);
  assert.equal(
    session.readClientSession({ headers: { cookie: clientCookie } }, SECRET).userId,
    4,
  );
});

test('refuses a client session payload without the company claims (FR2.1)', () => {
  assert.throws(
    () => session.signClientSession({ userId: 1 }, SECRET),
    /userId y clientId/,
  );
  assert.equal(session.readSession(session.signSession('admin', SECRET), 'otro-secreto'), null);
});
