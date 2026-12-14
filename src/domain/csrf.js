'use strict';

/**
 * CSRF protection for every state-changing request (NFR2).
 *
 * The token is an HMAC of the caller's session cookie value, so it is bound to
 * one session, cannot be guessed without the server secret, and cannot be read
 * by another origin (the session cookie is HttpOnly). Anonymous requests — the
 * sign-in form — bind to the empty value, which is still unforgeable without
 * the secret.
 */

const crypto = require('node:crypto');

const { parseCookies, CLIENT_SESSION_COOKIE_NAME, SESSION_COOKIE_NAME } = require('./session');

const CSRF_FIELD = '_csrf';
const CSRF_HEADER = 'x-csrf-token';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * The token that belongs to one session cookie value.
 *
 * @param {string} [sessionValue] the `panel_session` / `panel_client_session` value.
 * @param {string} secret HMAC secret from configuration.
 * @returns {string} the token to place in the form.
 */
function csrfTokenFor(sessionValue, secret) {
  if (typeof secret !== 'string' || secret === '') {
    throw new Error('SESSION_SECRET no está configurado.');
  }
  return crypto
    .createHmac('sha256', secret)
    .update(`csrf:${sessionValue ?? ''}`)
    .digest('base64url');
}

/**
 * Constant-time comparison of a presented token with the expected one.
 *
 * @returns {boolean}
 */
function verifyCsrfToken({ token, sessionValue = '', secret }) {
  if (typeof token !== 'string' || token === '') return false;
  if (typeof secret !== 'string' || secret === '') return false;

  const provided = Buffer.from(token, 'utf8');
  const expected = Buffer.from(csrfTokenFor(sessionValue, secret), 'utf8');
  if (provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(provided, expected);
}

/** The session cookie value a request carries for CSRF binding. */
function bindingValue(req) {
  const cookies = parseCookies(req.headers?.cookie);
  return cookies[CLIENT_SESSION_COOKIE_NAME] ?? cookies[SESSION_COOKIE_NAME] ?? '';
}

/** The token a page must embed for the request's own session (NFR2). */
function tokenForRequest(req, secret) {
  return csrfTokenFor(bindingValue(req), secret);
}

/**
 * Express middleware: reject a state-changing request without a valid token
 * before any route sees it (NFR2).
 *
 * @param {{secret: string, onReject: Function}} options
 * @returns {Function} the middleware.
 */
function requireCsrf({ secret, onReject }) {
  return function checkCsrf(req, res, next) {
    if (SAFE_METHODS.has(req.method)) {
      next();
      return;
    }

    const token = req.body?.[CSRF_FIELD] ?? req.headers?.[CSRF_HEADER];
    if (verifyCsrfToken({ token, sessionValue: bindingValue(req), secret })) {
      next();
      return;
    }

    onReject(req, res, next);
  };
}

module.exports = {
  CSRF_FIELD,
  CSRF_HEADER,
  SAFE_METHODS,
  csrfTokenFor,
  verifyCsrfToken,
  bindingValue,
  tokenForRequest,
  requireCsrf,
};
