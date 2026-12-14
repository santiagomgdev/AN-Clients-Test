'use strict';

/**
 * The client console (FR2–FR6).
 *
 * The company of every request comes from the signed session and nowhere else
 * (FR2.1). A revision number from the URL is resolved *through* the company, so
 * another company's revision is indistinguishable from a missing one (FR2.2).
 */

const express = require('express');

const repository = require('../repositories/clients');
const entitlements = require('../repositories/entitlements');
const configuration = require('../repositories/configuration');
const {
  PARAMETER_KEYS,
  definitionOf,
  validateParameter,
  serializeValue,
  resolveEffective,
  effectiveValues,
} = require('../domain/parameters');
const session = require('../domain/session');
const { tokenForRequest } = require('../domain/csrf');
const { consoleHomePage } = require('../views/console/home');
const { productsPage } = require('../views/console/products');
const { configurationPage } = require('../views/console/configuration');
const { previewPage } = require('../views/console/preview');
const { revisionsPage } = require('../views/console/revisions');
const { revisionPage } = require('../views/console/revision');
const { historyPage } = require('../views/console/history');
const { consoleNotFoundPage, themeOf } = require('../views/console/layout');

const FLASH_MESSAGES = {
  'producto-activado': 'Producto activado. El cambio ya está vigente.',
  'producto-desactivado': 'Producto desactivado.',
  borrador: 'Borrador guardado. Todavía no cambia lo que ven los consumidores.',
  publicado: 'Configuración publicada en una revisión nueva.',
  'sin-cambios': 'No hay cambios: no se creó una revisión nueva.',
  revertido: 'Revisión republicada como una revisión nueva.',
  reiniciado: 'Parámetro restablecido al valor de la plataforma.',
};

function flashFrom(query) {
  const code = typeof query.aviso === 'string' ? query.aviso : '';
  return FLASH_MESSAGES[code] ?? '';
}

function parseNumber(value) {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

/**
 * Build the client router.
 *
 * @param {{db: object, config: object}} dependencies
 * @returns {import('express').Router}
 */
function clientRoutes({ db, config }) {
  const router = express.Router();
  const csrfToken = (req) => tokenForRequest(req, config.sessionSecret);

  router.use(session.requireClientAuth(config.sessionSecret));

  /** Everything a page needs, resolved from the session's company only (FR2.1). */
  function stateOf(req) {
    const clientId = req.session.clientId;
    const company = repository.getClient(db, clientId);
    const overrides = configuration.getOverride(db, clientId);
    const draft = configuration.getDraft(db, clientId);
    const resolved = resolveEffective(overrides);

    return {
      clientId,
      company: company?.name ?? '',
      companyRow: company,
      overrides,
      draft,
      resolved,
      theme: themeOf(resolved),
      revision: configuration.latestRevision(db, clientId),
    };
  }

  function notFound(req, res) {
    const state = stateOf(req);
    res
      .status(404)
      .type('html')
      .send(consoleNotFoundPage({ theme: state.theme, csrfToken: csrfToken(req), company: state.company }));
  }

  router.get('/', (req, res) => {
    const state = stateOf(req);
    res.type('html').send(
      consoleHomePage({
        company: state.company,
        activeProducts: entitlements.activeProductNames(db, state.clientId),
        resolved: state.resolved,
        revision: state.revision,
        theme: state.theme,
        csrfToken: csrfToken(req),
        flash: flashFrom(req.query),
      }),
    );
  });

  // ---- Products (FR3.1, FR3.2) --------------------------------------------

  router.get('/productos', (req, res) => {
    const state = stateOf(req);
    res.type('html').send(
      productsPage({
        company: state.company,
        products: entitlements.listProducts(db, state.clientId),
        theme: state.theme,
        csrfToken: csrfToken(req),
        flash: flashFrom(req.query),
      }),
    );
  });

  function changeEntitlement(active, code) {
    return function handler(req, res) {
      const serviceId = parseNumber(req.params.serviceId);
      if (serviceId === null) {
        notFound(req, res);
        return;
      }

      const changed = entitlements.setEntitlement(db, {
        clientId: req.session.clientId,
        serviceId,
        active,
        actor: { type: 'client', label: req.session.user },
      });
      if (!changed) {
        notFound(req, res);
        return;
      }
      res.redirect(`/consola/productos?aviso=${code}`);
    };
  }

  router.post('/productos/:serviceId/activar', changeEntitlement(true, 'producto-activado'));
  router.post('/productos/:serviceId/desactivar', changeEntitlement(false, 'producto-desactivado'));

  // ---- Configuration (FR4, FR5, FR6) --------------------------------------

  router.get('/configuracion', (req, res) => {
    const state = stateOf(req);
    res.type('html').send(
      configurationPage({
        company: state.company,
        resolved: state.resolved,
        draft: state.draft,
        errors: {},
        theme: state.theme,
        csrfToken: csrfToken(req),
        flash: flashFrom(req.query),
      }),
    );
  });

  router.post('/configuracion', (req, res) => {
    const state = stateOf(req);
    const body = req.body ?? {};
    const values = {};
    const errors = {};

    for (const key of PARAMETER_KEYS) {
      const result = validateParameter(key, body[key]);
      if (result.isValid) values[key] = result.value;
      else errors[key] = result.error;
    }

    if (Object.keys(errors).length > 0) {
      res.status(400).type('html').send(
        configurationPage({
          company: state.company,
          resolved: state.resolved,
          draft: body,
          errors,
          theme: state.theme,
          csrfToken: csrfToken(req),
        }),
      );
      return;
    }

    const effective = effectiveValues(state.overrides);
    for (const key of PARAMETER_KEYS) {
      const unchanged = serializeValue(key, values[key]) === serializeValue(key, effective[key]);
      configuration.setDraft(db, state.clientId, key, unchanged ? null : values[key]);
    }

    res.redirect('/consola/configuracion?aviso=borrador');
  });

  router.post('/configuracion/reiniciar', (req, res) => {
    const state = stateOf(req);
    const key = String(req.body?.key ?? '');
    if (!definitionOf(key)) {
      res.redirect('/consola/configuracion');
      return;
    }

    configuration.clearOverride(db, state.clientId, key);
    configuration.setDraft(db, state.clientId, key, null);
    res.redirect('/consola/configuracion?aviso=reiniciado');
  });

  router.get('/vista-previa', (req, res) => {
    const state = stateOf(req);
    const preview = resolveEffective(state.overrides, state.draft);
    res.type('html').send(
      previewPage({
        company: state.company,
        resolved: preview,
        theme: themeOf(preview),
        csrfToken: csrfToken(req),
        hasDraft: Object.keys(state.draft).length > 0,
      }),
    );
  });

  router.post('/publicar', (req, res) => {
    const state = stateOf(req);
    const outcome = configuration.publish(db, state.clientId, { author: req.session.user });
    res.redirect(`/consola/revisiones?aviso=${outcome.created ? 'publicado' : 'sin-cambios'}`);
  });

  // ---- Revisions (FR6.2–FR6.4) --------------------------------------------

  router.get('/revisiones', (req, res) => {
    const state = stateOf(req);
    res.type('html').send(
      revisionsPage({
        company: state.company,
        revisions: configuration.listRevisions(db, state.clientId),
        theme: state.theme,
        csrfToken: csrfToken(req),
        flash: flashFrom(req.query),
      }),
    );
  });

  router.get('/revisiones/:number', (req, res) => {
    const state = stateOf(req);
    const number = parseNumber(req.params.number);
    const revision = number === null ? null : configuration.getRevision(db, state.clientId, number);
    if (!revision) {
      notFound(req, res);
      return;
    }

    res.type('html').send(
      revisionPage({
        company: state.company,
        revision,
        theme: state.theme,
        csrfToken: csrfToken(req),
        flash: flashFrom(req.query),
      }),
    );
  });

  router.post('/revisiones/:number/revertir', (req, res) => {
    const state = stateOf(req);
    const number = parseNumber(req.params.number);
    const outcome =
      number === null
        ? null
        : configuration.rollback(db, state.clientId, number, { author: req.session.user });
    if (!outcome) {
      notFound(req, res);
      return;
    }

    res.redirect(`/consola/revisiones?aviso=${outcome.created ? 'revertido' : 'sin-cambios'}`);
  });

  // ---- Entitlement history and sign-out (FR3.4, FR1.4) --------------------

  router.get('/historial', (req, res) => {
    const state = stateOf(req);
    res.type('html').send(
      historyPage({
        company: state.company,
        events: entitlements.listEvents(db, state.clientId),
        theme: state.theme,
        csrfToken: csrfToken(req),
        flash: flashFrom(req.query),
      }),
    );
  });

  router.post('/salir', (req, res) => {
    res.setHeader('Set-Cookie', session.clearSessionCookie({ secure: config.secureCookies, kind: 'client' }));
    res.redirect('/consola/entrar');
  });

  return router;
}

module.exports = { clientRoutes, FLASH_MESSAGES };
