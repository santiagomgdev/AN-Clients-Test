'use strict';

/**
 * One-time links and API keys (FR1.2, FR7.2, NFR1).
 *
 * A raw token exists only twice: when it is generated (shown once, hand-carried
 * to the owner) and when the holder presents it. The database keeps a SHA-256
 * hash, and comparison is constant time so a wrong token leaks no timing
 * signal.
 */

const crypto = require('node:crypto');

const TOKEN_BYTES = 32;
const PREFIX_LENGTH = 12;

/** A single-use URL value: 256 bits of randomness, URL-safe. */
function generateOneTimeToken() {
  return crypto.randomBytes(TOKEN_BYTES).toString('base64url');
}

/** A per-company API key, recognisable by its prefix in logs and tickets. */
function generateApiKey() {
  return `anx_${generateOneTimeToken()}`;
}

/** The stored form of a token or API key (SHA-256, hex). */
function hashToken(raw) {
  return crypto.createHash('sha256').update(String(raw ?? ''), 'utf8').digest('hex');
}

/** The short, non-secret fragment shown instead of the full key (FR7.2). */
function prefixOf(raw, length = PREFIX_LENGTH) {
  return String(raw ?? '').slice(0, length);
}

/**
 * Compare a presented token with a stored hash without short-circuiting.
 *
 * @param {string} raw the presented token.
 * @param {string} expectedHash the stored SHA-256 hash.
 * @returns {boolean} true when they match.
 */
function tokensMatch(raw, expectedHash) {
  if (typeof raw !== 'string' || raw === '') return false;
  if (typeof expectedHash !== 'string' || expectedHash === '') return false;

  const provided = Buffer.from(hashToken(raw), 'utf8');
  const expected = Buffer.from(expectedHash, 'utf8');
  if (provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(provided, expected);
}

module.exports = {
  TOKEN_BYTES,
  PREFIX_LENGTH,
  generateOneTimeToken,
  generateApiKey,
  hashToken,
  prefixOf,
  tokensMatch,
};
