'use strict';

/**
 * Configuration overrides, drafts and numbered revisions (FR4.3, FR4.4, FR6.1–FR6.4).
 *
 * Two layers live here. `config_overrides` is the published client layer that
 * consumers see; `config_drafts` is the open edit that is not published yet.
 * A revision is a snapshot of all six effective values plus its author, and it
 * is never rewritten: a rollback publishes a new revision instead (FR6.4).
 */

const {
  PARAMETER_KEYS,
  defaults,
  serializeValue,
  effectiveValues,
} = require('../domain/parameters');

/**
 * The published client layer as stored rows (raw TEXT values).
 *
 * @returns {Record<string, string>}
 */
function getOverride(db, clientId) {
  const rows = db
    .prepare('SELECT param_key, value FROM config_overrides WHERE client_id = ?')
    .all(clientId);
  return Object.fromEntries(rows.map((row) => [row.param_key, row.value]));
}

/** Store one published override (FR4.3). */
function setOverride(db, clientId, key, value, { updatedBy = 'system', at = null } = {}) {
  db.prepare(`
    INSERT INTO config_overrides (client_id, param_key, value, updated_at, updated_by)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (client_id, param_key) DO UPDATE SET
      value = excluded.value,
      updated_at = excluded.updated_at,
      updated_by = excluded.updated_by
  `).run(clientId, key, serializeValue(key, value), at ?? new Date().toISOString(), updatedBy);
}

/** Remove one published override, returning it to the platform default (FR4.4). */
function clearOverride(db, clientId, key) {
  return (
    db
      .prepare('DELETE FROM config_overrides WHERE client_id = ? AND param_key = ?')
      .run(clientId, key).changes > 0
  );
}

/** The open draft as stored rows (raw TEXT values); empty when there is none. */
function getDraft(db, clientId) {
  const rows = db
    .prepare('SELECT param_key, value FROM config_drafts WHERE client_id = ?')
    .all(clientId);
  return Object.fromEntries(rows.map((row) => [row.param_key, row.value]));
}

/**
 * Record one draft edit (FR6.1). `value === null` removes the edit, which is how
 * a reset returns the parameter to the layer below.
 */
function setDraft(db, clientId, key, value, { at = null } = {}) {
  if (value === null || value === undefined) {
    return (
      db
        .prepare('DELETE FROM config_drafts WHERE client_id = ? AND param_key = ?')
        .run(clientId, key).changes > 0
    );
  }

  db.prepare(`
    INSERT INTO config_drafts (client_id, param_key, value, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT (client_id, param_key) DO UPDATE SET
      value = excluded.value,
      updated_at = excluded.updated_at
  `).run(clientId, key, serializeValue(key, value), at ?? new Date().toISOString());
  return true;
}

function mapValues(rows) {
  return Object.fromEntries(rows.map((row) => [row.param_key, row.value]));
}

function changedKeysBetween(current, previous) {
  return PARAMETER_KEYS.filter(
    (key) => serializeValue(key, current[key]) !== serializeValue(key, previous[key]),
  );
}

function latestRevisionRow(db, clientId) {
  return (
    db
      .prepare(
        'SELECT id, client_id, number, created_at, created_by FROM config_revisions WHERE client_id = ? ORDER BY number DESC LIMIT 1',
      )
      .get(clientId) ?? null
  );
}

function valuesOfRevision(db, revisionId) {
  return mapValues(
    db
      .prepare('SELECT param_key, value FROM config_revision_values WHERE revision_id = ?')
      .all(revisionId),
  );
}

function buildRevision(db, row, previousValues) {
  const values = valuesOfRevision(db, row.id);
  return {
    number: row.number,
    createdAt: row.created_at,
    createdBy: row.created_by,
    values,
    typedValues: effectiveValues(values),
    changedKeys: changedKeysBetween(values, previousValues ?? defaults()),
  };
}

function insertRevision(db, clientId, number, values, { author, at }) {
  const revisionId = Number(
    db
      .prepare(`
        INSERT INTO config_revisions (client_id, number, created_at, created_by)
        VALUES (?, ?, ?, ?)
      `)
      .run(clientId, number, at, author).lastInsertRowid,
  );
  const insert = db.prepare(
    'INSERT INTO config_revision_values (revision_id, param_key, value) VALUES (?, ?, ?)',
  );
  for (const key of PARAMETER_KEYS) {
    insert.run(revisionId, key, serializeValue(key, values[key]));
  }
  return revisionId;
}

/** The newest revision of a company, or null before the first publish (FR6.2). */
function latestRevision(db, clientId) {
  const row = latestRevisionRow(db, clientId);
  if (!row) return null;
  const previous = row.number > 1 ? revisionByNumber(db, clientId, row.number - 1) : null;
  return buildRevision(db, row, previous?.values ?? null);
}

function revisionByNumber(db, clientId, number) {
  const row = db
    .prepare(
      'SELECT id, client_id, number, created_at, created_by FROM config_revisions WHERE client_id = ? AND number = ?',
    )
    .get(clientId, number);
  if (!row) return null;
  const previous =
    row.number > 1
      ? db
          .prepare(
            'SELECT id, client_id, number, created_at, created_by FROM config_revisions WHERE client_id = ? AND number = ?',
          )
          .get(clientId, row.number - 1)
      : null;
  return buildRevision(db, row, previous ? valuesOfRevision(db, previous.id) : null);
}

/**
 * Publish the open draft as a new numbered revision (FR6.2, FR6.3).
 *
 * The draft is folded into the published layer, the six effective values are
 * snapshotted, and nothing is written when they match the newest revision.
 *
 * @returns {{created: boolean, revision: object|null, changed: string[]}}
 */
function publish(db, clientId, { author = 'client', at = null } = {}) {
  const publishedAt = at ?? new Date().toISOString();

  const apply = db.transaction(() => {
    const draftRows = db
      .prepare('SELECT param_key, value FROM config_drafts WHERE client_id = ?')
      .all(clientId);
    for (const row of draftRows) {
      setOverride(db, clientId, row.param_key, row.value, {
        updatedBy: author,
        at: publishedAt,
      });
    }
    db.prepare('DELETE FROM config_drafts WHERE client_id = ?').run(clientId);

    const values = effectiveValues(getOverride(db, clientId));
    const latest = latestRevisionRow(db, clientId);
    if (latest) {
      const latestValues = valuesOfRevision(db, latest.id);
      if (changedKeysBetween(values, latestValues).length === 0) {
        return { created: false, number: latest.number, changed: [] };
      }
    }

    const number = (latest?.number ?? 0) + 1;
    insertRevision(db, clientId, number, values, { author, at: publishedAt });
    const previous = latest ? valuesOfRevision(db, latest.id) : null;
    return {
      created: true,
      number,
      changed: changedKeysBetween(values, previous ?? defaults()),
    };
  });

  const outcome = apply();
  return {
    created: outcome.created,
    revision: revisionByNumber(db, clientId, outcome.number),
    changed: outcome.changed,
  };
}

/** Every revision of a company, newest first, with the keys it changed (FR6.3). */
function listRevisions(db, clientId) {
  const rows = db
    .prepare(
      'SELECT id, client_id, number, created_at, created_by FROM config_revisions WHERE client_id = ? ORDER BY number DESC',
    )
    .all(clientId);

  return rows.map((row) => {
    const previous = rows.find((candidate) => candidate.number === row.number - 1) ?? null;
    return buildRevision(db, row, previous ? valuesOfRevision(db, previous.id) : null);
  });
}

/** One revision of this company, or null when the number is not theirs (FR2.2). */
function getRevision(db, clientId, number) {
  const parsed = Number.parseInt(number, 10);
  if (!Number.isInteger(parsed) || parsed < 1) return null;
  return revisionByNumber(db, clientId, parsed);
}

/**
 * Republish a chosen revision's values as a new revision (FR6.4).
 *
 * The published layer is replaced, a new revision is appended, and the older
 * revisions stay exactly as they were.
 *
 * @returns {{created: boolean, revision: object|null, changed: string[]}|null}
 *   null when the revision is not this company's.
 */
function rollback(db, clientId, number, { author = 'client', at = null } = {}) {
  const target = getRevision(db, clientId, number);
  if (!target) return null;

  const publishedAt = at ?? new Date().toISOString();

  const apply = db.transaction(() => {
    const latest = latestRevisionRow(db, clientId);
    const latestValues = latest ? valuesOfRevision(db, latest.id) : null;
    if (latestValues && changedKeysBetween(target.values, latestValues).length === 0) {
      return { created: false, number: latest.number, changed: [] };
    }

    db.prepare('DELETE FROM config_overrides WHERE client_id = ?').run(clientId);
    const platformDefaults = defaults();
    for (const key of PARAMETER_KEYS) {
      if (target.typedValues[key] === platformDefaults[key]) continue;
      setOverride(db, clientId, key, target.typedValues[key], {
        updatedBy: author,
        at: publishedAt,
      });
    }

    const nextNumber = (latest?.number ?? 0) + 1;
    insertRevision(db, clientId, nextNumber, target.typedValues, { author, at: publishedAt });
    return {
      created: true,
      number: nextNumber,
      changed: changedKeysBetween(target.values, latestValues ?? defaults()),
    };
  });

  const outcome = apply();
  return {
    created: outcome.created,
    revision: revisionByNumber(db, clientId, outcome.number),
    changed: outcome.changed,
  };
}

module.exports = {
  getOverride,
  setOverride,
  clearOverride,
  getDraft,
  setDraft,
  publish,
  latestRevision,
  listRevisions,
  getRevision,
  rollback,
};
