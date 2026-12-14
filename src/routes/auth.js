'use strict';

/**
 * Sign-in surfaces: the shared staff account (unchanged, FR8.1), the per-company
 * client account (FR1.3, FR1.4) and the one-time password page (FR1.2).
 *
 * Only the client sign-in is throttled, because it is keyed by email (NFR3).
 */

const express = require('express');

const accounts = require('../repositories/accounts');
const session = require('../domain/session');
const { tokenForRequest } = require('../domain/csrf');
const { BLOCKED_MESSAGE } = require('../domain/throttle');
const { loginPage } = require('../views/login');
const { signInPage } = require('../views/console/signIn');
const { setPasswordPage } = require('../views/console/setPassword');

const LOGIN_ERROR = 'Usuario o contraseña incorrectos.';
const PASSWORD_SET_NOTICE = 'Tu contraseña quedó guardada. Ya puedes entrar.';
const WRONG_CREDENTIALS = 'Correo o contraseña incorrectos.';
const SHORT_PASSWORD = 'La contraseña debe tener al menos 10 caracteres.';
const MISMATCHED_PASSWORD = 'Las contraseñas no coinciden.';
const INVALID_LINK =
  'El enlace ya fue usado o venció. Pide al equipo de Atlantis-Nexus que emita uno nuevo.';

/**
 * Build the sign-in router.
 *
 * @param {{db: object, config: object, throttle: object}} dependencies
 * @returns {import('express').Router}
 */
function authRoutes({ db, config, throttle }) {
  const router = express.Router();
  const cookieOptions = { secure: config.secureCookies };
  const csrfToken = (req) => tokenForRequest(req, config.sessionSecret);

  // ---- Staff (FR8.1, unchanged behaviour) ---------------------------------

  router.get('/login', (req, res) => {
    if (session.readRequestSession(req, config.sessionSecret)) {
      res.redirect('/');
      return;
    }
    res.type('html').send(loginPage({ csrfToken: csrfToken(req) }));
  });

  router.post('/login', (req, res) => {
    const username = String(req.body?.username ?? '').trim();
    const password = String(req.body?.password ?? '');
    const isKnownUser = username === config.adminUser;
    const isKnownPassword = session.verifyPassword(password, config.adminPasswordHash);

    if (!isKnownUser || !isKnownPassword) {
      res
        .status(401)
        .type('html')
        .send(loginPage({ error: LOGIN_ERROR, username, csrfToken: csrfToken(req) }));
      return;
    }

    const token = session.signSession(username, config.sessionSecret);
    res.setHeader('Set-Cookie', session.serializeSessionCookie(token, cookieOptions));
    res.redirect('/');
  });

  router.post('/logout', (req, res) => {
    res.setHeader('Set-Cookie', session.clearSessionCookie(cookieOptions));
    res.redirect('/login');
  });

  // ---- Client sign-in (FR1.3, NFR3) ---------------------------------------

  router.get('/consola/entrar', (req, res) => {
    if (session.readClientSession(req, config.sessionSecret)) {
      res.redirect('/consola');
      return;
    }
    const notice = req.query.aviso === 'clave' ? PASSWORD_SET_NOTICE : '';
    res.type('html').send(signInPage({ notice, csrfToken: csrfToken(req) }));
  });

  router.post('/consola/entrar', (req, res) => {
    const email = String(req.body?.email ?? '').trim();
    const password = String(req.body?.password ?? '');
    const csrf = csrfToken(req);

    if (throttle.isBlocked(email)) {
      res.status(429).type('html').send(signInPage({ error: BLOCKED_MESSAGE, email, csrfToken: csrf }));
      return;
    }

    const user = accounts.findUserByEmail(db, email);
    const hash = user ? accounts.findPasswordHash(db, user.id) : null;
    if (!session.verifyPassword(password, hash)) {
      throttle.registerFailure(email);
      res.status(401).type('html').send(signInPage({ error: WRONG_CREDENTIALS, email, csrfToken: csrf }));
      return;
    }

    throttle.clear(email);
    const token = session.signClientSession(
      { userId: user.id, clientId: user.clientId, email: user.email },
      config.sessionSecret,
    );
    res.setHeader(
      'Set-Cookie',
      session.serializeSessionCookie(token, { ...cookieOptions, kind: 'client' }),
    );
    res.redirect('/consola');
  });

  // ---- One-time password link (FR1.2) -------------------------------------

  router.get('/consola/clave/:token', (req, res) => {
    const pending = accounts.findPasswordToken(db, req.params.token);
    if (!pending) {
      res
        .status(410)
        .type('html')
        .send(setPasswordPage({ token: req.params.token, error: INVALID_LINK, formEnabled: false }));
      return;
    }
    res.type('html').send(
      setPasswordPage({
        token: req.params.token,
        email: pending.email,
        csrfToken: csrfToken(req),
      }),
    );
  });

  router.post('/consola/clave/:token', (req, res) => {
    const password = String(req.body?.password ?? '');
    const confirmation = String(req.body?.passwordConfirm ?? '');
    const pending = accounts.findPasswordToken(db, req.params.token);

    if (!pending) {
      res
        .status(410)
        .type('html')
        .send(setPasswordPage({ token: req.params.token, error: INVALID_LINK, formEnabled: false }));
      return;
    }
    if (password.length < 10) {
      res.status(400).type('html').send(
        setPasswordPage({
          token: req.params.token,
          email: pending.email,
          error: SHORT_PASSWORD,
          csrfToken: csrfToken(req),
        }),
      );
      return;
    }
    if (password !== confirmation) {
      res.status(400).type('html').send(
        setPasswordPage({
          token: req.params.token,
          email: pending.email,
          error: MISMATCHED_PASSWORD,
          csrfToken: csrfToken(req),
        }),
      );
      return;
    }

    const consumed = accounts.consumePasswordToken(db, req.params.token);
    if (!consumed) {
      res
        .status(410)
        .type('html')
        .send(setPasswordPage({ token: req.params.token, error: INVALID_LINK, formEnabled: false }));
      return;
    }

    accounts.setPassword(db, consumed.userId, password);
    res.redirect('/consola/entrar?aviso=clave');
  });

  return router;
}

module.exports = {
  authRoutes,
  LOGIN_ERROR,
  WRONG_CREDENTIALS,
  SHORT_PASSWORD,
  MISMATCHED_PASSWORD,
  INVALID_LINK,
  PASSWORD_SET_NOTICE,
};
