'use strict';

/**
 * Accounts, one-time password links and API keys (FR1.1–FR1.4, FR7.2, FR8.2).
 *
 * Every multi-row write runs in one transaction (FR9.3): a company without its
 * owner, or a rotated key without its revocation, is not a state this module
 * can leave behind. Secrets are stored as hashes only (NFR1).
 */

const bcrypt = require('bcryptjs');
const { generateOneTimeToken, generateApiKey, hashToken, prefixOf } = require('../domain/tokens');

/** A one-time link is valid for 48 hours (FR1.2). */
const PASSWORD_TOKEN_TTL_MS = 48 * 60 * 60 * 1000;

/** bcrypt cost used for owner passwords (NFR1). */
const PASSWORD_ROUNDS = 10;

/** Raised when an owner email is already taken by another account (FR1.1). */
class DuplicateAccountEmailError extends Error {
  constructor(email) {
    super(`Ya existe una cuenta con el correo ${email}.`);
    this.name = 'DuplicateAccountEmailError';
    this.email = email;
  }
}

/** Raised when the account payload is incomplete (FR1.1). */
class AccountValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AccountValidationError';
  }
}

function required(value, message) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text === '') throw new AccountValidationError(message);
  return text;
}

function toNullable(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  return text === '' ? null : text;
}

function isUniqueViolation(error) {
  return error?.code === 'SQLITE_CONSTRAINT_UNIQUE';
}

function mapUserRow(row) {
  return {
    id: row.id,
    clientId: row.client_id,
    clientName: row.client_name,
    email: row.email,
    hasPassword: Boolean(row.password_hash),
    passwordSetAt: row.password_set_at ?? null,
    createdAt: row.created_at,
  };
}

/**
 * Create the owner account of a company (FR1.1, FR8.3).
 *
 * With `clientId` the existing row is reused and marked as a client company;
 * without it a new row is created. The company, its owner and the owner's
 * one-time link land in a single transaction, so a duplicate owner email leaves
 * nothing behind (FR9.3).
 *
 * @returns {{client: object, user: object, passwordToken: {token: string, expiresAt: string}}}
 */
function createClientAccount(db, data = {}) {
  const name = data.clientId ? null : required(data.name, 'El nombre de la empresa es obligatorio.');
  const ownerEmail = required(data.ownerEmail, 'El correo del responsable es obligatorio.');
  const contactEmail = toNullable(data.email) ?? ownerEmail;
  const now = new Date().toISOString();
  const token = generateOneTimeToken();
  const expiresAt = new Date(Date.now() + PASSWORD_TOKEN_TTL_MS).toISOString();

  const create = db.transaction(() => {
    let clientId = Number.isInteger(data.clientId) ? data.clientId : null;

    if (clientId === null) {
      clientId = Number(
        db
          .prepare(`
            INSERT INTO clients (name, company, email, phone, status, notes, is_client, created_at, updated_at)
            VALUES (?, ?, ?, ?, 'won', ?, 1, ?, ?)
          `)
          .run(name, toNullable(data.company), contactEmail, null, null, now, now).lastInsertRowid,
      );
    } else {
      db.prepare('UPDATE clients SET is_client = 1, updated_at = ? WHERE id = ?').run(now, clientId);
    }

    const userId = Number(
      db
        .prepare('INSERT INTO users (client_id, email, created_at) VALUES (?, ?, ?)')
        .run(clientId, ownerEmail, now).lastInsertRowid,
    );

    db.prepare(`
      INSERT INTO password_setup_tokens (user_id, token_hash, created_at, expires_at)
      VALUES (?, ?, ?, ?)
    `).run(userId, hashToken(token), now, expiresAt);

    const client = db.prepare('SELECT id, name, company, email FROM clients WHERE id = ?').get(clientId);
    const user = db
      .prepare('SELECT id, client_id, email, created_at FROM users WHERE id = ?')
      .get(userId);

    return {
      client: { ...client, isClient: true },
      user: { id: user.id, clientId: user.client_id, email: user.email, hasPassword: false, createdAt: user.created_at },
      passwordToken: { token, expiresAt },
    };
  });

  try {
    return create();
  } catch (error) {
    if (isUniqueViolation(error)) throw new DuplicateAccountEmailError(ownerEmail);
    throw error;
  }
}

/** Mark a prospect as a client company without duplicating it (FR8.3). */
function markClientCompany(db, clientId) {
  const result = db
    .prepare('UPDATE clients SET is_client = 1, updated_at = ? WHERE id = ?')
    .run(new Date().toISOString(), clientId);
  return result.changes > 0;
}

/** The owner account of a company, or null when the company has none (C5). */
function findUserByClientId(db, clientId) {
  const row = db
    .prepare(`
      SELECT users.*, clients.name AS client_name
      FROM users JOIN clients ON clients.id = users.client_id
      WHERE users.client_id = ?
    `)
    .get(clientId);
  return row ? mapUserRow(row) : null;
}

/** The owner account for an email address, case-insensitively (FR1.3). */
function findUserByEmail(db, email) {
  const text = typeof email === 'string' ? email.trim() : '';
  if (text === '') return null;

  const row = db
    .prepare(`
      SELECT users.*, clients.name AS client_name
      FROM users JOIN clients ON clients.id = users.client_id
      WHERE users.email = ? COLLATE NOCASE
    `)
    .get(text);
  return row ? mapUserRow(row) : null;
}

/** The stored password hash of one account, or null when the password is unset. */
function findPasswordHash(db, userId) {
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId);
  return row?.password_hash ?? null;
}

/** Store the owner's chosen password as a bcrypt hash (FR1.2, NFR1). */
function setPassword(db, userId, plainPassword) {
  if (typeof plainPassword !== 'string' || plainPassword.length < 10) {
    throw new AccountValidationError('La contraseña debe tener al menos 10 caracteres.');
  }
  const hash = bcrypt.hashSync(plainPassword, PASSWORD_ROUNDS);
  const result = db
    .prepare('UPDATE users SET password_hash = ?, password_set_at = ? WHERE id = ?')
    .run(hash, new Date().toISOString(), userId);
  return result.changes > 0;
}

/**
 * Issue a fresh single-use password link, invalidating the left-over ones
 * (FR1.2: "staff can issue a new one").
 *
 * @returns {{token: string, expiresAt: string}} the raw token, shown once.
 */
function issuePasswordToken(db, userId, { ttlMs = PASSWORD_TOKEN_TTL_MS, now = Date.now() } = {}) {
  const token = generateOneTimeToken();
  const createdAt = new Date(now).toISOString();
  const expiresAt = new Date(now + ttlMs).toISOString();

  const issue = db.transaction(() => {
    db.prepare('DELETE FROM password_setup_tokens WHERE user_id = ? AND used_at IS NULL').run(userId);
    db.prepare(`
      INSERT INTO password_setup_tokens (user_id, token_hash, created_at, expires_at)
      VALUES (?, ?, ?, ?)
    `).run(userId, hashToken(token), createdAt, expiresAt);
  });
  issue();

  return { token, expiresAt };
}

/** The live (unused, unexpired) link of a company's owner, if any (FR1.2, FR8.2). */
function describePasswordToken(db, userId, { now = Date.now() } = {}) {
  const row = db
    .prepare(`
      SELECT created_at, expires_at FROM password_setup_tokens
      WHERE user_id = ? AND used_at IS NULL AND expires_at > ?
      ORDER BY created_at DESC LIMIT 1
    `)
    .get(userId, new Date(now).toISOString());
  return row ? { createdAt: row.created_at, expiresAt: row.expires_at } : null;
}

/**
 * Whether a one-time link is still usable, without consuming it (FR1.2).
 *
 * @returns {{userId: number, email: string}|null}
 */
function findPasswordToken(db, rawToken, { now = Date.now() } = {}) {
  if (typeof rawToken !== 'string' || rawToken === '') return null;
  const row = db
    .prepare(`
      SELECT users.id AS user_id, users.email
      FROM password_setup_tokens
      JOIN users ON users.id = password_setup_tokens.user_id
      WHERE password_setup_tokens.token_hash = ?
        AND password_setup_tokens.used_at IS NULL
        AND password_setup_tokens.expires_at > ?
    `)
    .get(hashToken(rawToken), new Date(now).toISOString());
  return row ? { userId: row.user_id, email: row.email } : null;
}

/**
 * Consume a one-time password link (FR1.2).
 *
 * The row is marked used in the same transaction that reads it, so a race
 * between two submissions can only ever succeed once.
 *
 * @returns {{userId: number, email: string, clientId: number}|null}
 */
function consumePasswordToken(db, rawToken, { now = Date.now() } = {}) {
  if (typeof rawToken !== 'string' || rawToken === '') return null;
  const tokenHash = hashToken(rawToken);
  const at = new Date(now).toISOString();

  const consume = db.transaction(() => {
    const row = db
      .prepare(`
        SELECT password_setup_tokens.id, password_setup_tokens.user_id,
               users.email, users.client_id
        FROM password_setup_tokens
        JOIN users ON users.id = password_setup_tokens.user_id
        WHERE password_setup_tokens.token_hash = ?
          AND password_setup_tokens.used_at IS NULL
          AND password_setup_tokens.expires_at > ?
      `)
      .get(tokenHash, at);
    if (!row) return null;

    const updated = db
      .prepare('UPDATE password_setup_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL')
      .run(at, row.id);
    if (updated.changes === 0) return null;

    return { userId: row.user_id, email: row.email, clientId: row.client_id };
  });

  return consume();
}

/**
 * Generate a company's API key, revoking the previous one (FR7.2, assumption A4).
 *
 * @returns {{key: string, prefix: string, createdAt: string}} the key, shown once.
 */
function rotateApiKey(db, clientId) {
  const key = generateApiKey();
  const createdAt = new Date().toISOString();

  const rotate = db.transaction(() => {
    db.prepare('UPDATE api_keys SET revoked_at = ? WHERE client_id = ? AND revoked_at IS NULL').run(
      createdAt,
      clientId,
    );
    db.prepare(`
      INSERT INTO api_keys (client_id, key_hash, prefix, created_at)
      VALUES (?, ?, ?, ?)
    `).run(clientId, hashToken(key), prefixOf(key), createdAt);
  });
  rotate();

  return { key, prefix: prefixOf(key), createdAt };
}

/** The live API key of a company as its prefix, never the key itself (FR7.2). */
function describeApiKey(db, clientId) {
  const row = db
    .prepare(`
      SELECT prefix, created_at FROM api_keys
      WHERE client_id = ? AND revoked_at IS NULL
      ORDER BY created_at DESC LIMIT 1
    `)
    .get(clientId);
  return row ? { prefix: row.prefix, createdAt: row.created_at } : null;
}

/**
 * The company a presented API key belongs to (FR7.1, FR7.2).
 *
 * The lookup is by hash: a revoked or rotated key simply finds no row.
 *
 * @returns {{id: number, name: string, company: string}|null}
 */
function findClientByApiKey(db, rawKey) {
  if (typeof rawKey !== 'string' || rawKey === '') return null;

  const row = db
    .prepare(`
      SELECT clients.id, clients.name, clients.company
      FROM api_keys JOIN clients ON clients.id = api_keys.client_id
      WHERE api_keys.key_hash = ? AND api_keys.revoked_at IS NULL
    `)
    .get(hashToken(rawKey));
  return row ? { id: row.id, name: row.name, company: row.company ?? '' } : null;
}

module.exports = {
  PASSWORD_TOKEN_TTL_MS,
  DuplicateAccountEmailError,
  AccountValidationError,
  createClientAccount,
  markClientCompany,
  findUserByClientId,
  findUserByEmail,
  findPasswordHash,
  setPassword,
  issuePasswordToken,
  describePasswordToken,
  consumePasswordToken,
  findPasswordToken,
  rotateApiKey,
  describeApiKey,
  findClientByApiKey,
};
