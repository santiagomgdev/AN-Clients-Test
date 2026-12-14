'use strict';

/**
 * Sessions: the shared staff account and the per-company client accounts
 * (FR1.3, FR1.4, FR2.3, NFR3).
 *
 * A session is a signed cookie value: no session store, no server-side state.
 * The staff and the client surface use *different* cookie names and a `kind`
 * claim inside the payload, so neither cookie can satisfy the other's
 * middleware (FR2.3).
 */

const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

/** The two session kinds and where an anonymous request is sent (FR2.3). */
const SESSION_KINDS = {
  staff: { cookie: 'panel_session', signInPath: '/login' },
  client: { cookie: 'panel_client_session', signInPath: '/consola/entrar' },
};

const SESSION_COOKIE_NAME = SESSION_KINDS.staff.cookie;
const CLIENT_SESSION_COOKIE_NAME = SESSION_KINDS.client.cookie;

function signatureFor(body, secret) {
  return crypto.createHmac('sha256', secret).update(body).digest('base64url');
}

/**
 * Compare a submitted password with the configured bcrypt hash (FR1.2).
 * A missing hash or password is simply not a match, never an exception.
 */
function verifyPassword(plain, hash) {
  if (typeof plain !== 'string' || plain === '') return false;
  if (typeof hash !== 'string' || hash === '') return false;
  try {
    return bcrypt.compareSync(plain, hash);
  } catch {
    return false;
  }
}

function signPayload(claim, secret, { expiresAt = Date.now() + SESSION_TTL_MS } = {}) {
  if (typeof secret !== 'string' || secret === '') {
    throw new Error('SESSION_SECRET no está configurado.');
  }
  const body = Buffer.from(JSON.stringify({ ...claim, exp: expiresAt }), 'utf8').toString('base64url');
  return `${body}.${signatureFor(body, secret)}`;
}

/**
 * Sign a staff session cookie value for `user` (NFR3).
 *
 * @param {string} user the signed-in staff account name.
 * @param {string} secret HMAC secret from configuration.
 * @param {{expiresAt?: number}} [options] absolute expiry in epoch milliseconds.
 * @returns {string} `<payload>.<signature>`, safe to place in a cookie.
 */
function signSession(user, secret, options = {}) {
  return signPayload({ kind: 'staff', user }, secret, options);
}

/**
 * Sign a client session cookie value (FR1.3).
 *
 * The company is carried inside the signed payload, so no request input can
 * name another company (FR2.1).
 *
 * @param {{userId: number, clientId: number, email: string}} account
 * @param {string} secret HMAC secret from configuration.
 * @param {{expiresAt?: number}} [options]
 * @returns {string}
 */
function signClientSession(account, secret, options = {}) {
  if (!Number.isInteger(account?.userId) || !Number.isInteger(account?.clientId)) {
    throw new Error('La sesión de cliente requiere userId y clientId.');
  }
  return signPayload(
    {
      kind: 'client',
      user: String(account.email ?? ''),
      userId: account.userId,
      clientId: account.clientId,
    },
    secret,
    options,
  );
}

/**
 * Read a session cookie value back.
 *
 * @returns {{kind: string, user: string, exp: number}|null} the payload, or null
 *   when the value is malformed, tampered with, signed by another secret or
 *   expired.
 */
function readSession(value, secret) {
  if (typeof value !== 'string' || value === '') return null;
  if (typeof secret !== 'string' || secret === '') return null;

  const separator = value.lastIndexOf('.');
  if (separator <= 0) return null;

  const body = value.slice(0, separator);
  const provided = Buffer.from(value.slice(separator + 1), 'utf8');
  const expected = Buffer.from(signatureFor(body, secret), 'utf8');
  if (provided.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(provided, expected)) return null;

  let payload;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!payload || typeof payload.user !== 'string' || typeof payload.exp !== 'number') return null;
  if (payload.exp <= Date.now()) return null;

  const kind = payload.kind ?? 'staff';
  if (!Object.hasOwn(SESSION_KINDS, kind)) return null;
  if (kind === 'client' && (!Number.isInteger(payload.userId) || !Number.isInteger(payload.clientId))) {
    return null;
  }

  return { ...payload, kind };
}

/** Cookies of one request as a plain object. */
function parseCookies(header) {
  const cookies = {};
  if (typeof header !== 'string') return cookies;

  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index <= 0) continue;
    const name = part.slice(0, index).trim();
    if (name === '') continue;
    cookies[name] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return cookies;
}

/** `Set-Cookie` value that stores the session (HttpOnly, SameSite=Lax, NFR3). */
function serializeSessionCookie(token, { secure = false, maxAgeMs = SESSION_TTL_MS, kind = 'staff' } = {}) {
  const attributes = [
    `${SESSION_KINDS[kind].cookie}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.floor(maxAgeMs / 1000)}`,
  ];
  if (secure) attributes.push('Secure');
  return attributes.join('; ');
}

/** `Set-Cookie` value that ends the session (FR1.4). */
function clearSessionCookie({ secure = false, kind = 'staff' } = {}) {
  const attributes = [
    `${SESSION_KINDS[kind].cookie}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (secure) attributes.push('Secure');
  return attributes.join('; ');
}

/** The raw cookie value one request carries for a session kind. */
function sessionValue(req, kind = 'staff') {
  return parseCookies(req.headers?.cookie)[SESSION_KINDS[kind].cookie] ?? '';
}

/** The session of a request for one kind, or null when absent, invalid or expired. */
function sessionFor(req, secret, kind = 'staff') {
  const payload = readSession(sessionValue(req, kind), secret);
  return payload && payload.kind === kind ? payload : null;
}

/** The staff session of a request, or null when it is absent, invalid or expired. */
function readRequestSession(req, secret) {
  return sessionFor(req, secret, 'staff');
}

/** The client session of a request, or null when it is absent, invalid or expired. */
function readClientSession(req, secret) {
  return sessionFor(req, secret, 'client');
}

/**
 * Express middleware: send an anonymous request to that kind's sign-in page.
 * Every surface sits behind its own kind, so neither cookie satisfies the other
 * (FR2.3).
 *
 * @param {'staff'|'client'} kind
 * @param {string} secret
 * @returns {Function} the middleware.
 */
function requireSession(kind, secret) {
  return function authenticate(req, res, next) {
    const session = sessionFor(req, secret, kind);
    if (!session) {
      res.redirect(SESSION_KINDS[kind].signInPath);
      return;
    }
    req.session = session;
    next();
  };
}

/** Staff-only middleware, kept as the name the panel routes already use (FR1.1). */
function requireAuth(secret) {
  return requireSession('staff', secret);
}

/** Client-only middleware (FR1.3, FR2.3). */
function requireClientAuth(secret) {
  return requireSession('client', secret);
}

module.exports = {
  SESSION_COOKIE_NAME,
  CLIENT_SESSION_COOKIE_NAME,
  SESSION_KINDS,
  SESSION_TTL_MS,
  verifyPassword,
  signSession,
  signClientSession,
  readSession,
  readRequestSession,
  readClientSession,
  parseCookies,
  serializeSessionCookie,
  clearSessionCookie,
  sessionValue,
  sessionFor,
  requireSession,
  requireAuth,
  requireClientAuth,
};
