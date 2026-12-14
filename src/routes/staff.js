'use strict';

/**
 * The eleven staff panel routes that already existed, unchanged in behaviour
 * (FR8.1), plus the shared helpers the staff-side routers use.
 *
 * The router guards itself: every route below the middleware requires a staff
 * session, and no route exists outside it (FR2.3). The actions this increment
 * adds to a client live in `./accounts.js`.
 */

const express = require('express');

const repository = require('../repositories/clients');
const accounts = require('../repositories/accounts');
const entitlements = require('../repositories/entitlements');
const { validateClient } = require('../domain/validation');
const session = require('../domain/session');
const { tokenForRequest } = require('../domain/csrf');
const { formPage } = require('../views/form');
const { listPage } = require('../views/list');
const { detailPage, confirmDeletePage } = require('../views/detail');
const { notFoundPage } = require('../views/notFound');

const FLASH_MESSAGES = {
  creado: 'Cliente creado correctamente.',
  actualizado: 'Cliente actualizado correctamente.',
  eliminado: 'Cliente eliminado correctamente.',
  revocado: 'Producto revocado correctamente.',
};

const DUPLICATE_EMAIL_MESSAGE =
  'Ya existe un cliente registrado con ese correo. Usa un correo distinto.';

function parseId(value) {
  const id = Number.parseInt(value, 10);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function flashFrom(query) {
  const code = typeof query.aviso === 'string' ? query.aviso : '';
  return FLASH_MESSAGES[code] ?? '';
}

/** Extra form values are passed through untouched for the field-by-field view. */
function formState(input = {}) {
  return {
    name: input.name ?? '',
    company: input.company ?? '',
    email: input.email ?? '',
    phone: input.phone ?? '',
    status: input.status ?? '',
    notes: input.notes ?? '',
    serviceIds: [].concat(input.serviceIds ?? []).map((id) => Number.parseInt(id, 10)),
  };
}

/** Fetch the client named in the URL, or answer 404 and return null (FR8.1). */
function getClientOrRespond(db, req, res) {
  const id = parseId(req.params.id);
  const client = id === null ? null : repository.getClient(db, id);
  if (!client) {
    res.status(404).type('html').send(notFoundPage());
    return null;
  }
  return client;
}

/** The absolute URL of a one-time password link, built from the request. */
function absoluteLink(req, token) {
  return `${req.protocol}://${req.get('host')}/consola/clave/${encodeURIComponent(token)}`;
}

/** Everything the client detail page renders, in one place (FR8.2). */
function detailState(db, client) {
  const account = accounts.findUserByClientId(db, client.id);
  return {
    client,
    account,
    passwordToken: account ? accounts.describePasswordToken(db, account.id) : null,
    apiKey: accounts.describeApiKey(db, client.id),
    products: entitlements.listProducts(db, client.id),
  };
}

/**
 * Build the staff panel router.
 *
 * @param {{db: object, config: object}} dependencies
 * @returns {import('express').Router}
 */
function staffRoutes({ db, config }) {
  const router = express.Router();
  const csrfToken = (req) => tokenForRequest(req, config.sessionSecret);

  router.use(session.requireAuth(config.sessionSecret));

  router.get('/', (req, res) => {
    const filters = {
      search: typeof req.query.q === 'string' ? req.query.q : '',
      status: typeof req.query.status === 'string' ? req.query.status : '',
    };
    const clients = repository.listClients(db, filters);

    res.type('html').send(
      listPage({
        clients,
        filters,
        flash: flashFrom(req.query),
        csrfToken: csrfToken(req),
      }),
    );
  });

  router.get('/clients/new', (req, res) => {
    res.type('html').send(
      formPage({
        mode: 'create',
        client: formState(),
        services: repository.listServices(db),
        errors: {},
        csrfToken: csrfToken(req),
      }),
    );
  });

  router.post('/clients', (req, res) => {
    const { values, errors, isValid } = validateClient(req.body ?? {});

    if (!isValid) {
      res
        .status(400)
        .type('html')
        .send(
          formPage({
            mode: 'create',
            client: formState(req.body),
            services: repository.listServices(db),
            errors,
            csrfToken: csrfToken(req),
          }),
        );
      return;
    }

    try {
      const created = repository.createClient(db, values);
      repository.setClientServices(db, created.id, values.serviceIds);
      res.redirect('/?aviso=creado');
    } catch (error) {
      if (!(error instanceof repository.DuplicateEmailError)) throw error;
      res
        .status(409)
        .type('html')
        .send(
          formPage({
            mode: 'create',
            client: formState(req.body),
            services: repository.listServices(db),
            errors: { email: DUPLICATE_EMAIL_MESSAGE },
            csrfToken: csrfToken(req),
          }),
        );
    }
  });

  router.get('/clients/:id', (req, res) => {
    const client = getClientOrRespond(db, req, res);
    if (!client) return;
    res.type('html').send(
      detailPage({
        ...detailState(db, client),
        csrfToken: csrfToken(req),
        flash: flashFrom(req.query),
      }),
    );
  });

  router.get('/clients/:id/edit', (req, res) => {
    const client = getClientOrRespond(db, req, res);
    if (!client) return;
    res.type('html').send(
      formPage({
        mode: 'edit',
        client: { ...formState(client), serviceIds: client.services.map((service) => service.id) },
        services: repository.listServices(db),
        errors: {},
        csrfToken: csrfToken(req),
      }),
    );
  });

  router.post('/clients/:id', (req, res) => {
    const id = parseId(req.params.id);
    if (id === null || !repository.getClient(db, id)) {
      res.status(404).type('html').send(notFoundPage());
      return;
    }

    const { values, errors, isValid } = validateClient(req.body ?? {});
    if (!isValid) {
      res
        .status(400)
        .type('html')
        .send(
          formPage({
            mode: 'edit',
            client: { ...formState(req.body), id },
            services: repository.listServices(db),
            errors,
            csrfToken: csrfToken(req),
          }),
        );
      return;
    }

    try {
      repository.updateClient(db, id, values);
      repository.setClientServices(db, id, values.serviceIds);
      res.redirect(`/clients/${id}?aviso=actualizado`);
    } catch (error) {
      if (!(error instanceof repository.DuplicateEmailError)) throw error;
      res
        .status(409)
        .type('html')
        .send(
          formPage({
            mode: 'edit',
            client: { ...formState(req.body), id },
            services: repository.listServices(db),
            errors: { email: DUPLICATE_EMAIL_MESSAGE },
            csrfToken: csrfToken(req),
          }),
        );
    }
  });

  router.get('/clients/:id/delete', (req, res) => {
    const client = getClientOrRespond(db, req, res);
    if (!client) return;
    res.type('html').send(confirmDeletePage({ client, csrfToken: csrfToken(req) }));
  });

  router.post('/clients/:id/delete', (req, res) => {
    const id = parseId(req.params.id);
    if (id === null || !repository.deleteClient(db, id)) {
      res.status(404).type('html').send(notFoundPage());
      return;
    }
    res.redirect('/?aviso=eliminado');
  });

  return router;
}

module.exports = {
  staffRoutes,
  FLASH_MESSAGES,
  DUPLICATE_EMAIL_MESSAGE,
  parseId,
  getClientOrRespond,
  absoluteLink,
  detailState,
};
