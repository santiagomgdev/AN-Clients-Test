'use strict';

/**
 * Process entry point: read configuration from the environment, open the SQLite
 * file and listen on PORT (FR9.1, NFR1, NFR4).
 *
 * No credential is committed here: the account name, the bcrypt hash and the
 * session secret all come from the environment (FR1.2, NFR3).
 */

const crypto = require('node:crypto');
const { openDatabase, DEFAULT_DB_PATH } = require('./db');
const { createApp } = require('./app');

const DEFAULT_PORT = 3000;

function logWarning(message) {
  console.warn(`[panel] ${message}`);
}

/** True when the variable holds a truthy flag («true», «1», «yes», «on»). */
function readFlag(value) {
  return ['1', 'true', 'yes', 'on'].includes(String(value ?? '').trim().toLowerCase());
}

/**
 * Read the six documented environment variables (see `.env.example`).
 *
 * @param {NodeJS.ProcessEnv} env
 * @returns {{port: number, sessionSecret: string, adminUser: string,
 *   adminPasswordHash: string, dbPath: string, secureCookies: boolean}}
 */
function readConfig(env = process.env) {
  const port = Number.parseInt(env.PORT ?? '', 10);

  let sessionSecret = env.SESSION_SECRET ?? '';
  if (sessionSecret === '') {
    sessionSecret = crypto.randomBytes(32).toString('hex');
    logWarning(
      'SESSION_SECRET no está configurado; se generó uno temporal. Las sesiones no sobreviven a un reinicio.',
    );
  }

  const adminPasswordHash = env.ADMIN_PASSWORD_HASH ?? '';
  if (adminPasswordHash === '') {
    logWarning(
      'ADMIN_PASSWORD_HASH no está configurado; el inicio de sesión no aceptará credenciales hasta definirlo (ver .env.example).',
    );
  }

  return {
    port: Number.isInteger(port) && port > 0 ? port : DEFAULT_PORT,
    sessionSecret,
    adminUser: env.ADMIN_USER || 'admin',
    adminPasswordHash,
    dbPath: env.DB_PATH || DEFAULT_DB_PATH,
    // NFR1: the Secure attribute is opt-in so localhost over plain http keeps working.
    secureCookies: readFlag(env.SECURE_COOKIES),
  };
}

function start() {
  const config = readConfig();
  const db = openDatabase(config.dbPath);
  const app = createApp({ db, config });

  const server = app.listen(config.port, () => {
    console.log(`[panel] Panel de clientes escuchando en http://localhost:${config.port}`);
    console.log(`[panel] Base de datos SQLite: ${config.dbPath}`);
  });

  const shutdown = () => {
    server.close(() => {
      db.close();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  return { server, db, config };
}

if (require.main === module) {
  start();
}

module.exports = { readConfig, start, DEFAULT_PORT };
