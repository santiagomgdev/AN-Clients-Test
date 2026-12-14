'use strict';

/**
 * The read-only configuration API (FR7.1, FR7.3).
 *
 * Authentication is the per-company API key, compared by hash. The response is
 * the published layer only: a draft is never served, and a wrong key learns
 * nothing about any company.
 */

const express = require('express');

const accounts = require('../repositories/accounts');
const configuration = require('../repositories/configuration');
const { effectiveValues } = require('../domain/parameters');

const MISSING_KEY_MESSAGE = 'Clave de API ausente o inválida.';

/** The presented key, from `X-API-Key` or `Authorization: Bearer <key>`. */
function apiKeyFrom(req) {
  const header = req.headers?.['x-api-key'];
  if (typeof header === 'string' && header.trim() !== '') return header.trim();

  const authorization = req.headers?.authorization;
  if (typeof authorization === 'string') {
    const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
    if (match) return match[1].trim();
  }
  return '';
}

/**
 * Build the API router, mounted at `/api`.
 *
 * @param {{db: object}} dependencies
 * @returns {import('express').Router}
 */
function apiRoutes({ db }) {
  const router = express.Router();

  router.get('/v1/config', (req, res) => {
    const client = accounts.findClientByApiKey(db, apiKeyFrom(req));
    if (!client) {
      res.status(401).json({ error: MISSING_KEY_MESSAGE });
      return;
    }

    const revision = configuration.latestRevision(db, client.id);
    res.json({
      company: client.name,
      revision: revision?.number ?? 0,
      config: effectiveValues(configuration.getOverride(db, client.id)),
    });
  });

  return router;
}

module.exports = { apiRoutes, apiKeyFrom, MISSING_KEY_MESSAGE };
