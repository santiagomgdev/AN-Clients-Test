'use strict';

/**
 * The staff actions this increment adds to a client company: creating the
 * owner account, the one-time password link, the API key and entitlement
 * revocation (FR1.1, FR1.2, FR3.3, FR7.2, FR8.2, FR8.3).
 *
 * Same guard as the panel, same shapes: it lives in its own router so neither
 * file becomes the monolith this increment removed.
 */

const express = require('express');

const accounts = require('../repositories/accounts');
const entitlements = require('../repositories/entitlements');
const session = require('../domain/session');
const { tokenForRequest } = require('../domain/csrf');
const { notFoundPage } = require('../views/notFound');
const { accountPage, passwordLinkPage } = require('../views/account');
const { detailPage } = require('../views/detail');
const { getClientOrRespond, absoluteLink, detailState } = require('./staff');

const DUPLICATE_ACCOUNT_MESSAGE =
  'Ya existe una cuenta con ese correo. Usa otro correo para el responsable.';

/**
 * Build the staff account router.
 *
 * @param {{db: object, config: object}} dependencies
 * @returns {import('express').Router}
 */
function accountRoutes({ db, config }) {
  const router = express.Router();
  const csrfToken = (req) => tokenForRequest(req, config.sessionSecret);

  router.use(session.requireAuth(config.sessionSecret));

  /** A new company, created with its owner and a one-time link (FR1.1). */
  function createAccountPage(req, res, { mode, client, values = {}, errors = {}, status = 200 }) {
    res.status(status).type('html').send(
      accountPage({ mode, client, values, errors, csrfToken: csrfToken(req) }),
    );
  }

  router.get('/accounts/new', (req, res) => {
    createAccountPage(req, res, { mode: 'new', client: { name: '', company: '', email: '' } });
  });

  router.post('/accounts', (req, res) => {
    const body = req.body ?? {};

    try {
      const created = accounts.createClientAccount(db, {
        name: body.name,
        company: body.company,
        email: body.email,
        ownerEmail: String(body.ownerEmail ?? '').trim(),
      });
      res.type('html').send(
        passwordLinkPage({
          client: created.client,
          link: absoluteLink(req, created.passwordToken.token),
          expiresAt: created.passwordToken.expiresAt,
        }),
      );
    } catch (error) {
      if (!(error instanceof accounts.DuplicateAccountEmailError)) throw error;
      createAccountPage(req, res, {
        mode: 'new',
        client: { name: '', company: '', email: '' },
        values: body,
        errors: { ownerEmail: DUPLICATE_ACCOUNT_MESSAGE },
        status: 409,
      });
    }
  });

  /** Turn an existing prospect into a client company, reusing its row (FR8.3). */
  router.get('/clients/:id/account', (req, res) => {
    const client = getClientOrRespond(db, req, res);
    if (!client) return;
    createAccountPage(req, res, { mode: 'prospect', client });
  });

  router.post('/clients/:id/account', (req, res) => {
    const client = getClientOrRespond(db, req, res);
    if (!client) return;

    try {
      const created = accounts.createClientAccount(db, {
        clientId: client.id,
        ownerEmail: req.body?.ownerEmail,
        email: req.body?.email,
      });
      res.type('html').send(
        passwordLinkPage({
          client: created.client,
          link: absoluteLink(req, created.passwordToken.token),
          expiresAt: created.passwordToken.expiresAt,
        }),
      );
    } catch (error) {
      if (!(error instanceof accounts.DuplicateAccountEmailError)) throw error;
      createAccountPage(req, res, {
        mode: 'prospect',
        client,
        values: req.body ?? {},
        errors: { ownerEmail: DUPLICATE_ACCOUNT_MESSAGE },
        status: 409,
      });
    }
  });

  router.post('/clients/:id/password-link', (req, res) => {
    const client = getClientOrRespond(db, req, res);
    if (!client) return;

    const account = accounts.findUserByClientId(db, client.id);
    if (!account) {
      res.status(404).type('html').send(notFoundPage());
      return;
    }

    const issued = accounts.issuePasswordToken(db, account.id);
    res.type('html').send(
      passwordLinkPage({
        client,
        link: absoluteLink(req, issued.token),
        expiresAt: issued.expiresAt,
      }),
    );
  });

  router.post('/clients/:id/api-key', (req, res) => {
    const client = getClientOrRespond(db, req, res);
    if (!client) return;

    const rotated = accounts.rotateApiKey(db, client.id);
    res.type('html').send(
      detailPage({
        ...detailState(db, client),
        shownApiKey: rotated.key,
        csrfToken: csrfToken(req),
      }),
    );
  });

  router.post('/clients/:id/entitlements/:serviceId/revoke', (req, res) => {
    const client = getClientOrRespond(db, req, res);
    if (!client) return;

    const revoked = entitlements.revokeEntitlement(db, {
      clientId: client.id,
      serviceId: req.params.serviceId,
      actor: { type: 'staff', label: config.adminUser },
    });
    if (!revoked) {
      res.status(404).type('html').send(notFoundPage());
      return;
    }

    res.redirect(`/clients/${client.id}?aviso=revocado`);
  });

  return router;
}

module.exports = { accountRoutes, DUPLICATE_ACCOUNT_MESSAGE };
