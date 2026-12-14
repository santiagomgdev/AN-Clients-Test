'use strict';

/**
 * Data access for clients and their Nexus service interests (FR2, FR3, FR4, FR5, FR7,
 * FR8.3).
 *
 * Every function takes the open database as its first argument and uses
 * parameterised statements only. Rows are mapped to camelCase objects so the
 * routes and views never see raw column names.
 */

const STATUSES = ['lead', 'contacted', 'won', 'lost'];

/** Raised when an email collides with an existing client (FR3.3). */
class DuplicateEmailError extends Error {
  constructor(email) {
    super(`Ya existe un cliente registrado con el correo ${email}.`);
    this.name = 'DuplicateEmailError';
    this.email = email;
  }
}

function mapClientRow(row) {
  return {
    id: row.id,
    name: row.name,
    company: row.company ?? '',
    email: row.email,
    phone: row.phone ?? '',
    status: row.status,
    notes: row.notes ?? '',
    isClient: row.is_client === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toNullable(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  return text === '' ? null : text;
}

/** Selected services per client, ordered by catalogue position (FR7.1). */
function servicesByClient(db, clientIds) {
  const grouped = new Map(clientIds.map((id) => [id, []]));
  if (clientIds.length === 0) return grouped;

  const placeholders = clientIds.map(() => '?').join(', ');
  const rows = db
    .prepare(`
      SELECT client_services.client_id AS clientId, services.id, services.name
      FROM client_services
      JOIN services ON services.id = client_services.service_id
      WHERE client_services.client_id IN (${placeholders})
      ORDER BY services.sort_order
    `)
    .all(...clientIds);

  for (const row of rows) {
    grouped.get(row.clientId)?.push({ id: row.id, name: row.name });
  }
  return grouped;
}

/** The seeded catalogue in display order (FR7.2). */
function listServices(db) {
  return db.prepare('SELECT id, name FROM services ORDER BY sort_order').all();
}

/**
 * Clients, optionally narrowed by a text search over name, company and email
 * and by status (FR2.1, FR2.2).
 */
function listClients(db, { search = '', status = '' } = {}) {
  const conditions = [];
  const params = {};

  const term = typeof search === 'string' ? search.trim() : '';
  if (term !== '') {
    conditions.push('(name LIKE :term OR company LIKE :term OR email LIKE :term)');
    params.term = `%${term}%`;
  }

  if (STATUSES.includes(status)) {
    conditions.push('status = :status');
    params.status = status;
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM clients ${where} ORDER BY name COLLATE NOCASE, id`)
    .all(params);
  const clients = rows.map(mapClientRow);
  const services = servicesByClient(
    db,
    clients.map((client) => client.id),
  );

  return clients.map((client) => ({ ...client, services: services.get(client.id) ?? [] }));
}

/** One client with its selected services, or null when it does not exist (FR8.1). */
function getClient(db, id) {
  const row = db.prepare('SELECT * FROM clients WHERE id = ?').get(id);
  if (!row) return null;

  const client = mapClientRow(row);
  const services = servicesByClient(db, [client.id]);
  return { ...client, services: services.get(client.id) ?? [] };
}

/** Store a new client and return it; a taken email raises DuplicateEmailError (FR3.3). */
function createClient(db, data) {
  const now = new Date().toISOString();
  try {
    const result = db
      .prepare(`
        INSERT INTO clients (name, company, email, phone, status, notes, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        String(data.name).trim(),
        toNullable(data.company),
        String(data.email).trim(),
        toNullable(data.phone),
        STATUSES.includes(data.status) ? data.status : 'lead',
        typeof data.notes === 'string' ? data.notes : null,
        now,
        now,
      );
    return getClient(db, Number(result.lastInsertRowid));
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      throw new DuplicateEmailError(String(data.email).trim());
    }
    throw error;
  }
}

/** Update one client, touching no other record; null when the id is unknown (FR4.1). */
function updateClient(db, id, data) {
  try {
    const result = db
      .prepare(`
        UPDATE clients
        SET name = ?, company = ?, email = ?, phone = ?, status = ?, notes = ?, updated_at = ?
        WHERE id = ?
      `)
      .run(
        String(data.name).trim(),
        toNullable(data.company),
        String(data.email).trim(),
        toNullable(data.phone),
        STATUSES.includes(data.status) ? data.status : 'lead',
        typeof data.notes === 'string' ? data.notes : null,
        new Date().toISOString(),
        id,
      );
    return result.changes > 0 ? getClient(db, id) : null;
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      throw new DuplicateEmailError(String(data.email).trim());
    }
    throw error;
  }
}

/** Remove one client (its service rows go with it); true when a row was removed (FR5.1). */
function deleteClient(db, id) {
  return db.prepare('DELETE FROM clients WHERE id = ?').run(id).changes > 0;
}

/**
 * Replace a client's whole interest set in one transaction (FR7.1).
 *
 * Ids that are not in the seeded catalogue are ignored rather than trusted.
 */
function setClientServices(db, id, serviceIds = []) {
  const known = new Set(listServices(db).map((service) => service.id));
  const wanted = [...new Set(serviceIds.map(Number).filter((value) => known.has(value)))];

  const replace = db.transaction(() => {
    db.prepare('DELETE FROM client_services WHERE client_id = ?').run(id);
    const insert = db.prepare(
      'INSERT INTO client_services (client_id, service_id) VALUES (?, ?)',
    );
    for (const serviceId of wanted) insert.run(id, serviceId);
  });
  replace();

  return getClient(db, id);
}

module.exports = {
  STATUSES,
  DuplicateEmailError,
  listClients,
  getClient,
  createClient,
  updateClient,
  deleteClient,
  setClientServices,
  listServices,
};
