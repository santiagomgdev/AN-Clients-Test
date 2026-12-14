'use strict';

/**
 * SQLite access for the panel: file creation, migrations and the seeded
 * service catalogue (FR9.1).
 *
 * One process, one file (constraint C6). Nothing here talks to a database
 * server. The schema is owned by `src/migrations`, not by this module.
 */

const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');

const { SERVICES, seedServices } = require('./catalogue');
const { applyMigrations } = require('../migrations');

/** Where the SQLite file lives when `DB_PATH` is not set (FR9.1). */
const DEFAULT_DB_PATH = path.resolve(__dirname, '..', '..', 'data', 'clients.db');

/**
 * Open (creating when absent) the panel database and bring its schema to the
 * latest version.
 *
 * @param {string} [dbPath] SQLite file path; defaults to `DB_PATH` or ./data/clients.db.
 * @returns {import('better-sqlite3').Database} an open, migrated connection.
 */
function openDatabase(dbPath = process.env.DB_PATH || DEFAULT_DB_PATH) {
  const isMemory = dbPath === ':memory:';
  const resolvedPath = isMemory ? dbPath : path.resolve(dbPath);
  if (!isMemory) {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new Database(resolvedPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  applyMigrations(db);
  return db;
}

module.exports = { openDatabase, seedServices, SERVICES, DEFAULT_DB_PATH };
