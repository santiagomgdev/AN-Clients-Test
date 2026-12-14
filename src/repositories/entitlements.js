'use strict';

/**
 * Products and the entitlement history of a company (FR3.1–FR3.4).
 *
 * An entitlement and the event that explains it are written in one transaction
 * (FR9.3): a state change without its history entry is not a state this module
 * can produce.
 */

/** The three actions the history records (FR3.2, FR3.3). */
const ACTIONS = ['activate', 'deactivate', 'revoke'];

const ACTION_LABELS = {
  activate: 'Activación',
  deactivate: 'Desactivación',
  revoke: 'Revocación',
};

const ACTOR_TYPES = ['client', 'staff'];

/** Raised when an action is not one of {@link ACTIONS}. */
class EntitlementActionError extends Error {
  constructor(action) {
    super(`Acción de entitlement no válida: ${action}.`);
    this.name = 'EntitlementActionError';
  }
}

function normalizeActor(actor = {}) {
  const type = ACTOR_TYPES.includes(actor.type) ? actor.type : 'client';
  return { type, label: String(actor.label ?? type) };
}

/**
 * The twelve products with the company's activation state (FR3.1).
 *
 * @returns {Array<{id: number, name: string, active: boolean, updatedAt: string|null}>}
 */
function listProducts(db, clientId) {
  return db
    .prepare(`
      SELECT services.id, services.name,
             COALESCE(entitlements.active, 0) AS active,
             entitlements.updated_at
      FROM services
      LEFT JOIN entitlements
        ON entitlements.service_id = services.id AND entitlements.client_id = ?
      ORDER BY services.sort_order
    `)
    .all(clientId)
    .map((row) => ({
      id: row.id,
      name: row.name,
      active: row.active === 1,
      updatedAt: row.updated_at ?? null,
    }));
}

function recordEvent(db, { clientId, serviceId, action, actor, at }) {
  db.prepare(`
    INSERT INTO entitlement_events (client_id, service_id, action, actor_type, actor_label, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(clientId, serviceId, action, actor.type, actor.label, at);
}

function serviceExists(db, serviceId) {
  return Boolean(db.prepare('SELECT 1 FROM services WHERE id = ?').get(serviceId));
}

/**
 * Activate or deactivate one product, immediately, with its history event
 * (FR3.2).
 *
 * @param {{clientId: number, serviceId: number, active: boolean,
 *   actor: {type: 'client'|'staff', label: string}}} request
 * @returns {{serviceId: number, active: boolean}|null} null when the product is
 *   not in the catalogue.
 */
function setEntitlement(db, { clientId, serviceId, active, actor = {}, changedAt = null }) {
  const service = Number.parseInt(serviceId, 10);
  if (!Number.isInteger(service) || !serviceExists(db, service)) return null;

  const at = changedAt ?? new Date().toISOString();
  const acting = normalizeActor(actor);
  const action = active ? 'activate' : 'deactivate';

  const apply = db.transaction(() => {
    db.prepare(`
      INSERT INTO entitlements (client_id, service_id, active, updated_at, updated_by)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (client_id, service_id) DO UPDATE SET
        active = excluded.active,
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by
    `).run(clientId, service, active ? 1 : 0, at, acting.label);
    recordEvent(db, { clientId, serviceId: service, action, actor: acting, at });
  });
  apply();

  return { serviceId: service, active };
}

/**
 * Revoke one entitlement on a staff decision (FR3.3).
 *
 * The row stays, deactivated, so the history and the products page agree.
 *
 * @returns {{serviceId: number, active: boolean}|null}
 */
function revokeEntitlement(db, { clientId, serviceId, actor = { type: 'staff' }, changedAt = null }) {
  const service = Number.parseInt(serviceId, 10);
  if (!Number.isInteger(service) || !serviceExists(db, service)) return null;

  const at = changedAt ?? new Date().toISOString();
  const acting = normalizeActor({ type: 'staff', label: actor.label ?? 'staff' });

  const apply = db.transaction(() => {
    db.prepare(`
      INSERT INTO entitlements (client_id, service_id, active, updated_at, updated_by)
      VALUES (?, ?, 0, ?, ?)
      ON CONFLICT (client_id, service_id) DO UPDATE SET
        active = 0,
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by
    `).run(clientId, service, at, acting.label);
    recordEvent(db, { clientId, serviceId: service, action: 'revoke', actor: acting, at });
  });
  apply();

  return { serviceId: service, active: false };
}

/** The company's entitlement history, newest first (FR3.4). */
function listEvents(db, clientId, { limit = 50 } = {}) {
  return db
    .prepare(`
      SELECT entitlement_events.id, entitlement_events.service_id, services.name AS service_name,
             entitlement_events.action, entitlement_events.actor_type,
             entitlement_events.actor_label, entitlement_events.created_at
      FROM entitlement_events
      JOIN services ON services.id = entitlement_events.service_id
      WHERE entitlement_events.client_id = ?
      ORDER BY entitlement_events.created_at DESC, entitlement_events.id DESC
      LIMIT ?
    `)
    .all(clientId, limit)
    .map((row) => ({
      id: row.id,
      serviceId: row.service_id,
      serviceName: row.service_name,
      action: row.action,
      actionLabel: ACTION_LABELS[row.action] ?? row.action,
      actorType: row.actor_type,
      actorLabel: row.actor_label,
      createdAt: row.created_at,
    }));
}

/** The names of the products a company currently holds (FR3.1). */
function activeProductNames(db, clientId) {
  return db
    .prepare(`
      SELECT services.name
      FROM entitlements JOIN services ON services.id = entitlements.service_id
      WHERE entitlements.client_id = ? AND entitlements.active = 1
      ORDER BY services.sort_order
    `)
    .all(clientId)
    .map((row) => row.name);
}

module.exports = {
  ACTIONS,
  ACTION_LABELS,
  ACTOR_TYPES,
  EntitlementActionError,
  listProducts,
  setEntitlement,
  revokeEntitlement,
  listEvents,
  activeProductNames,
};
