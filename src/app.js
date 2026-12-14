'use strict';

/**
 * Composition root of the application (FR8.1, NFR2).
 *
 * `createApp` receives its database, configuration and throttle from the caller,
 * so no module reaches for process-wide state. The order below is the security
 * story: body parsing, then CSRF, then each router behind its own
 * authentication middleware.
 */

const path = require('node:path');
const express = require('express');

const { requireCsrf } = require('./domain/csrf');
const { createLoginThrottle } = require('./domain/throttle');
const { authRoutes, LOGIN_ERROR } = require('./routes/auth');
const { staffRoutes, FLASH_MESSAGES, DUPLICATE_EMAIL_MESSAGE } = require('./routes/staff');
const { accountRoutes } = require('./routes/accounts');
const { clientRoutes } = require('./routes/client');
const { apiRoutes } = require('./routes/api');
const { notFoundPage, errorPage, forbiddenPage } = require('./views/notFound');

/**
 * Build the application.
 *
 * @param {{db: import('better-sqlite3').Database, config: object,
 *   throttle?: object}} dependencies
 * @returns {import('express').Express}
 */
function createApp({ db, config, throttle = createLoginThrottle() }) {
  if (!db) throw new Error('createApp requiere una base de datos abierta.');
  if (!config?.sessionSecret) throw new Error('createApp requiere SESSION_SECRET.');

  const app = express();
  app.disable('x-powered-by');
  app.use(express.urlencoded({ extended: false }));
  app.use('/public', express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));

  app.use(
    requireCsrf({
      secret: config.sessionSecret,
      onReject(req, res) {
        res.status(403).type('html').send(forbiddenPage());
      },
    }),
  );

  // The console is mounted before the panel so `/consola` never reaches the
  // staff guard; each router then enforces its own session kind (FR2.3).
  app.use('/api', apiRoutes({ db }));
  app.use(authRoutes({ db, config, throttle }));
  app.use('/consola', clientRoutes({ db, config }));
  app.use(accountRoutes({ db, config }));
  app.use(staffRoutes({ db, config }));

  app.use((req, res) => {
    res.status(404).type('html').send(notFoundPage());
  });

  // eslint-disable-next-line no-unused-vars -- express recognises the 4-argument handler
  app.use((error, req, res, next) => {
    console.error(`[panel] error no controlado en ${req.method} ${req.originalUrl}:`, error);
    res.status(500).type('html').send(errorPage());
  });

  return app;
}

module.exports = { createApp, FLASH_MESSAGES, DUPLICATE_EMAIL_MESSAGE, LOGIN_ERROR };
