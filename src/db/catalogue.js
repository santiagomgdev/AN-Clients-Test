'use strict';

/**
 * The Atlantis-Nexus service catalogue (FR3.1, assumption A1).
 *
 * The list is maintained in code: adding or renaming a product is an edit to
 * this array plus a restart. Migration 1 seeds it, so it lives beside the
 * database module rather than inside the migration step.
 */

const SERVICES = [
  'Auditoria',
  'Captacion',
  'Cartera',
  'Documentos',
  'Financiero',
  'GestionCobro',
  'Libranzas',
  'Messaging',
  'Notificaciones',
  'Parametricas',
  'Vinculacion',
  'IdentityService',
];

/**
 * Insert the twelve services in catalogue order, keeping the order in step with
 * the source list. Idempotent: a restart or a re-applied migration neither
 * duplicates nor reorders them.
 *
 * @param {import('better-sqlite3').Database} db
 */
function seedServices(db) {
  const upsert = db.prepare(`
    INSERT INTO services (name, sort_order)
    VALUES (?, ?)
    ON CONFLICT (name) DO UPDATE SET sort_order = excluded.sort_order
  `);
  const seed = db.transaction((names) => {
    names.forEach((name, index) => upsert.run(name, index));
  });
  seed(SERVICES);
}

module.exports = { SERVICES, seedServices };
