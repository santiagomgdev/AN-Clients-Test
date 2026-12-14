'use strict';

/**
 * Business logic: shared sign-in and session cookie (FR1.1, FR1.2, NFR3).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');

const {
  SESSION_COOKIE_NAME,
  verifyPassword,
  signSession,
  readSession,
  requireAuth,
  serializeSessionCookie,
} = require('../src/domain/session');

const SECRET = 'secreto-de-prueba-suficientemente-largo';
const KNOWN_PASSWORD = 'clave-compartida-2026';
const PASSWORD_HASH = bcrypt.hashSync(KNOWN_PASSWORD, 10);

test('accepts the configured password hash and refuses any other password (FR1.2)', () => {
  assert.equal(verifyPassword(KNOWN_PASSWORD, PASSWORD_HASH), true);
  assert.equal(verifyPassword('otra-clave', PASSWORD_HASH), false);
  assert.equal(verifyPassword('', PASSWORD_HASH), false);
  assert.equal(verifyPassword(KNOWN_PASSWORD, ''), false);
});

test('round-trips a signed session and marks the cookie HttpOnly and SameSite=Lax (FR1.2, NFR3)', () => {
  const token = signSession('admin', SECRET);
  const cookie = serializeSessionCookie(token);

  assert.match(cookie, new RegExp(`^${SESSION_COOKIE_NAME}=`));
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);

  const session = readSession(token, SECRET);
  assert.equal(session.user, 'admin');
  assert.ok(session.exp > Date.now());
});

test('refuses a tampered or expired session cookie (NFR3)', () => {
  const token = signSession('admin', SECRET);
  const tampered = `${token.slice(0, -2)}xx`;
  assert.equal(readSession(tampered, SECRET), null);
  assert.equal(readSession(token, 'otro-secreto-distinto'), null);
  assert.equal(readSession('no-es-una-cookie', SECRET), null);

  const expired = signSession('admin', SECRET, { expiresAt: Date.now() - 1000 });
  assert.equal(readSession(expired, SECRET), null);
});

test('requireAuth redirects an anonymous request to the sign-in page (FR1.1)', () => {
  const redirects = [];
  const response = {
    redirect(location) {
      redirects.push(location);
    },
  };

  let reachedNext = false;
  requireAuth(SECRET)({ headers: {} }, response, () => {
    reachedNext = true;
  });

  assert.deepEqual(redirects, ['/login']);
  assert.equal(reachedNext, false);

  const request = { headers: { cookie: `${SESSION_COOKIE_NAME}=${signSession('admin', SECRET)}` } };
  requireAuth(SECRET)(request, response, () => {
    reachedNext = true;
  });

  assert.equal(reachedNext, true);
  assert.equal(request.session.user, 'admin');
});
