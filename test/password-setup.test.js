'use strict';

/**
 * The one-time password page (FR1.1–FR1.5, FR2.1–FR2.3, NFR1).
 *
 * These tests drive the real rendered form: the CSRF token is read out of the
 * page HTML and never fabricated by a helper, which is the gap that let the
 * missing `_csrf` field through.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');

const accounts = require('../src/repositories/accounts');
const { hashToken } = require('../src/domain/tokens');
const { createTestPanel } = require('./http-helpers');
const { makeCompanyAccount } = require('./helpers');
const { INVALID_LINK, SHORT_PASSWORD, MISMATCHED_PASSWORD } = require('../src/routes/auth');

const NEW_PASSWORD = 'clave-nueva-2026';
const panel = createTestPanel();

test.afterEach(() => panel.stopAll());

/** A company with its owner and a fresh one-time link, through the repository. */
function companyWithLink(db, overrides = {}) {
  return accounts.createClientAccount(db, makeCompanyAccount(overrides));
}

/** Open the page behind a one-time link. */
async function openPage(running, token) {
  const response = await panel.get(running, `/consola/clave/${encodeURIComponent(token)}`);
  return { status: response.status, body: await response.text() };
}

/** Read the CSRF token the page itself rendered (FR2.1, FR2.2). */
function csrfTokenFromPage(html) {
  const match = /name="_csrf"\s+value="([^"]*)"/.exec(html);
  return match ? match[1] : null;
}

/** Post exactly the fields a browser would send, with no token added for it. */
async function submitForm(running, token, fields) {
  return fetch(`${running.base}/consola/clave/${encodeURIComponent(token)}`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
  });
}

function storedHash(db, userId) {
  return accounts.findPasswordHash(db, userId);
}

function tokenRow(db, userId) {
  return db.prepare('SELECT used_at FROM password_setup_tokens WHERE user_id = ?').get(userId);
}

test('renders the _csrf hidden field alongside the password inputs (FR1.1, FR2.1)', async () => {
  const running = await panel.start();
  const { user, passwordToken } = companyWithLink(running.db);

  const page = await openPage(running, passwordToken.token);
  assert.equal(page.status, 200);
  assert.match(page.body, /name="_csrf"/);
  assert.match(page.body, /name="password"/);
  assert.match(page.body, /name="passwordConfirm"/);

  const token = csrfTokenFromPage(page.body);
  assert.ok(token, 'la página debe renderizar un valor no vacío para _csrf');
  assert.notEqual(token.length, 0);
  assert.equal(user.hasPassword, false);
});

test('stores the password posted from the rendered form and marks the link used (FR1.2, FR2.2)', async () => {
  const running = await panel.start();
  const { user, passwordToken } = companyWithLink(running.db);

  const page = await openPage(running, passwordToken.token);
  const csrf = csrfTokenFromPage(page.body);
  assert.ok(csrf);

  const saved = await submitForm(running, passwordToken.token, {
    _csrf: csrf,
    password: NEW_PASSWORD,
    passwordConfirm: NEW_PASSWORD,
  });

  assert.equal(saved.status, 302);
  assert.equal(saved.headers.get('location'), '/consola/entrar?aviso=clave');

  const hash = storedHash(running.db, user.id);
  assert.ok(hash, 'la contraseña debe quedar almacenada');
  assert.equal(bcrypt.compareSync(NEW_PASSWORD, hash), true);
  assert.ok(tokenRow(running.db, user.id).used_at, 'el enlace debe quedar marcado como usado');
});

test('keeps the link single-use and leaves the stored hash unchanged (FR1.3)', async () => {
  const running = await panel.start();
  const { user, passwordToken } = companyWithLink(running.db);

  const page = await openPage(running, passwordToken.token);
  const csrf = csrfTokenFromPage(page.body);
  const fields = {
    _csrf: csrf,
    password: NEW_PASSWORD,
    passwordConfirm: NEW_PASSWORD,
  };

  const first = await submitForm(running, passwordToken.token, fields);
  assert.equal(first.status, 302);
  const hashBefore = storedHash(running.db, user.id);

  const second = await submitForm(running, passwordToken.token, fields);
  const body = await second.text();
  assert.equal(second.status, 410);
  assert.match(body, /ya fue usado o venció/);
  assert.equal(storedHash(running.db, user.id), hashBefore);
});

test('a short password re-renders a 400 with a valid token that still stores the corrected password (FR1.4, FR2.3)', async () => {
  const running = await panel.start();
  const { user, passwordToken } = companyWithLink(running.db);

  const page = await openPage(running, passwordToken.token);
  const csrf = csrfTokenFromPage(page.body);

  const rejected = await submitForm(running, passwordToken.token, {
    _csrf: csrf,
    password: 'corta',
    passwordConfirm: 'corta',
  });
  const rejectedBody = await rejected.text();

  assert.equal(rejected.status, 400);
  assert.match(rejectedBody, /data-testid="set-password-error">La contraseña debe tener al menos 10 caracteres\.</);
  assert.equal(SHORT_PASSWORD, 'La contraseña debe tener al menos 10 caracteres.');
  assert.equal(storedHash(running.db, user.id), null);

  const freshCsrf = csrfTokenFromPage(rejectedBody);
  assert.ok(freshCsrf, 'la página de error debe conservar un _csrf válido');

  const saved = await submitForm(running, passwordToken.token, {
    _csrf: freshCsrf,
    password: NEW_PASSWORD,
    passwordConfirm: NEW_PASSWORD,
  });
  assert.equal(saved.status, 302);
  assert.equal(saved.headers.get('location'), '/consola/entrar?aviso=clave');
  assert.equal(bcrypt.compareSync(NEW_PASSWORD, storedHash(running.db, user.id)), true);
});

test('a mismatched confirmation re-renders a 400 with the named message and a reusable token (FR1.4)', async () => {
  const running = await panel.start();
  const { user, passwordToken } = companyWithLink(running.db);

  const page = await openPage(running, passwordToken.token);
  const csrf = csrfTokenFromPage(page.body);

  const rejected = await submitForm(running, passwordToken.token, {
    _csrf: csrf,
    password: NEW_PASSWORD,
    passwordConfirm: 'otra-clave-distinta',
  });
  const rejectedBody = await rejected.text();

  assert.equal(rejected.status, 400);
  assert.match(rejectedBody, /data-testid="set-password-error">Las contraseñas no coinciden\.</);
  assert.equal(MISMATCHED_PASSWORD, 'Las contraseñas no coinciden.');
  assert.equal(storedHash(running.db, user.id), null);

  const freshCsrf = csrfTokenFromPage(rejectedBody);
  assert.ok(freshCsrf, 'la página de error debe conservar un _csrf válido');

  const saved = await submitForm(running, passwordToken.token, {
    _csrf: freshCsrf,
    password: NEW_PASSWORD,
    passwordConfirm: NEW_PASSWORD,
  });
  assert.equal(saved.status, 302);
  assert.equal(saved.headers.get('location'), '/consola/entrar?aviso=clave');
  assert.equal(bcrypt.compareSync(NEW_PASSWORD, storedHash(running.db, user.id)), true);
});

test('an expired link answers 410 with the invalid-link message and no form (FR1.5)', async () => {
  const running = await panel.start();
  const { user } = companyWithLink(running.db);

  const expiredToken = 'enlace-vencido-de-prueba';
  const now = Date.now();
  running.db
    .prepare(`
      INSERT INTO password_setup_tokens (user_id, token_hash, created_at, expires_at)
      VALUES (?, ?, ?, ?)
    `)
    .run(
      user.id,
      hashToken(expiredToken),
      new Date(now - 49 * 60 * 60 * 1000).toISOString(),
      new Date(now - 60 * 60 * 1000).toISOString(),
    );

  const page = await openPage(running, expiredToken);
  assert.equal(page.status, 410);
  assert.match(page.body, /ya fue usado o venció/);
  assert.equal(INVALID_LINK.includes('ya fue usado o venció'), true);
  assert.equal(page.body.includes('<form'), false, 'la página de enlace inválido no debe renderizar un formulario');
  assert.equal(page.body.includes('name="_csrf"'), false);
  assert.equal(page.body.includes('name="password"'), false);
});

test('a password POST with no token and with a wrong token still answers 403 and writes nothing (NFR1)', async () => {
  const running = await panel.start();
  const { user, passwordToken } = companyWithLink(running.db);

  const withoutToken = await submitForm(running, passwordToken.token, {
    password: NEW_PASSWORD,
    passwordConfirm: NEW_PASSWORD,
  });
  assert.equal(withoutToken.status, 403);
  assert.equal(storedHash(running.db, user.id), null);
  assert.ok(accounts.findPasswordToken(running.db, passwordToken.token), 'el enlace debe seguir vivo');

  const wrongToken = await submitForm(running, passwordToken.token, {
    _csrf: 'token-invalido',
    password: NEW_PASSWORD,
    passwordConfirm: NEW_PASSWORD,
  });
  assert.equal(wrongToken.status, 403);
  assert.equal(storedHash(running.db, user.id), null);
  assert.ok(tokenRow(running.db, user.id).used_at === null);
});
