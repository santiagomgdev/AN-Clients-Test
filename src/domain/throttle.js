'use strict';

/**
 * Sign-in throttling (FR1.3, NFR3).
 *
 * Five failures for one email inside ten minutes close the door for the rest of
 * that window. The counter is keyed by the email as typed, lower-cased, and is
 * consulted before the password is compared, so the answer is the same whether
 * the account exists or not.
 */

const MAX_ATTEMPTS = 5;
const WINDOW_MS = 10 * 60 * 1000;

const BLOCKED_MESSAGE =
  'Demasiados intentos fallidos. Espera unos minutos antes de volver a intentarlo.';

/** The counter key for an email argument: trimmed, lower-cased, never empty. */
function keyOf(email) {
  const text = typeof email === 'string' ? email.trim().toLowerCase() : '';
  return text === '' ? '(anonimo)' : text;
}

/**
 * Build an in-memory failure counter.
 *
 * @param {{maxAttempts?: number, windowMs?: number, now?: () => number}} [options]
 *   `now` is injectable so a test can drive the window instead of waiting.
 * @returns {{isBlocked: Function, registerFailure: Function, clear: Function,
 *   failureCount: Function}}
 */
function createLoginThrottle({ maxAttempts = MAX_ATTEMPTS, windowMs = WINDOW_MS, now = Date.now } = {}) {
  /** @type {Map<string, number[]>} */
  const failures = new Map();

  function recentAttempts(key) {
    const cutoff = now() - windowMs;
    const kept = (failures.get(key) ?? []).filter((at) => at > cutoff);
    if (kept.length === 0) failures.delete(key);
    else failures.set(key, kept);
    return kept;
  }

  return {
    /** True when this email has used up its attempts in the current window. */
    isBlocked(email) {
      return recentAttempts(keyOf(email)).length >= maxAttempts;
    },

    /** Record one failed attempt and return the count in the window. */
    registerFailure(email) {
      const key = keyOf(email);
      const kept = [...recentAttempts(key), now()];
      failures.set(key, kept);
      return kept.length;
    },

    /** Forget an email after a successful sign-in. */
    clear(email) {
      failures.delete(keyOf(email));
    },

    /** Attempts still available in the window. */
    failureCount(email) {
      return recentAttempts(keyOf(email)).length;
    },
  };
}

module.exports = { MAX_ATTEMPTS, WINDOW_MS, BLOCKED_MESSAGE, createLoginThrottle };
