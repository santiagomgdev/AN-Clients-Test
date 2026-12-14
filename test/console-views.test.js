'use strict';

/**
 * Frontend behaviour of the console pages (FR3.1, FR4.3, FR4.4, FR5.1, FR5.2,
 * FR6.3, NFR6).
 *
 * The views are pure functions of the resolved state, so no database and no
 * HTTP is involved here.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { resolveEffective } = require('../src/domain/parameters');
const { themeOf } = require('../src/views/console/layout');
const { configurationPage } = require('../src/views/console/configuration');
const { previewPage } = require('../src/views/console/preview');
const { revisionsPage } = require('../src/views/console/revisions');
const { productsPage } = require('../src/views/console/products');
const { historyPage } = require('../src/views/console/history');

const CSRF = 'token-de-prueba';

function renderConfiguration(overrides = {}, draft = {}, errors = {}) {
  const resolved = resolveEffective(overrides);
  return configurationPage({
    company: 'Acme',
    resolved,
    draft,
    errors,
    theme: themeOf(resolved),
    csrfToken: CSRF,
  });
}

test('shows the effective value and its source for every parameter (FR4.3)', () => {
  const body = renderConfiguration({ primary_color: '#FF0000' });

  assert.match(body, /data-testid="config-source-primary_color">Cliente</);
  assert.match(body, /data-testid="config-effective-primary_color">#FF0000</);

  for (const key of ['app_title', 'accent_color', 'items_per_page', 'default_currency', 'show_advanced_options']) {
    assert.match(body, new RegExp(`data-testid="config-source-${key}">Predeterminado de plataforma<`));
  }
  assert.match(body, /data-testid="config-input-show_advanced_options"/);
  assert.match(body, /data-testid="config-save-button"/);
  assert.match(body, /data-testid="config-publish-button"/);
});

test('renders a reset action only for an overridden parameter (FR4.4)', () => {
  const body = renderConfiguration({ primary_color: '#FF0000' });

  assert.match(body, /data-testid="config-reset-button-primary_color"/);
  assert.equal(body.includes('config-reset-button-app_title'), false);
  assert.equal(body.includes('config-reset-button-items_per_page'), false);
});

test('shows the draft beside the effective value and the Spanish field error (FR4.2, FR6.1)', () => {
  const body = renderConfiguration(
    {},
    { items_per_page: '50' },
    { items_per_page: 'Los registros por página deben estar entre 5 y 100.' },
  );

  assert.match(body, /data-testid="config-draft-items_per_page"> · Borrador: 50</);
  assert.match(body, /data-testid="config-effective-items_per_page">20</);
  assert.match(body, /data-testid="config-error-items_per_page"/);
  assert.match(body, /deben estar entre 5 y 100/);
});

test('previews the draft colours and title without touching the published values (FR5.1, FR5.2)', () => {
  const published = { primary_color: '#00FF00' };
  const draft = { primary_color: '#FF0000', accent_color: '#0000FF', app_title: 'Consola en borrador' };

  const preview = resolveEffective(published, draft);
  const previewBody = previewPage({
    company: 'Acme',
    resolved: preview,
    theme: themeOf(preview),
    csrfToken: CSRF,
    hasDraft: true,
  });

  assert.match(previewBody, /data-testid="preview-title">Consola en borrador</);
  assert.match(previewBody, /data-testid="preview-primary-color">#FF0000</);
  assert.match(previewBody, /data-testid="preview-accent-color">#0000FF</);
  assert.match(previewBody, /--consola-primario: #FF0000/);

  const publishedBody = renderConfiguration(published);
  assert.match(publishedBody, /data-testid="config-effective-primary_color">#00FF00</);
  assert.match(publishedBody, /data-testid="config-source-primary_color">Cliente</);
  assert.equal(publishedBody.includes('Consola en borrador'), false);

  // The preview is a pure function: resolving it changed neither the published
  // layer nor the markup a second call produces (FR5.2).
  assert.deepEqual(published, { primary_color: '#00FF00' });
  const secondCall = previewPage({
    company: 'Acme',
    resolved: resolveEffective(published, draft),
    theme: themeOf(resolveEffective(published, draft)),
    csrfToken: CSRF,
    hasDraft: true,
  });
  assert.equal(secondCall, previewBody);
});

test('lists revisions newest first with the parameters each one changed (FR6.3)', () => {
  const revisions = [3, 2, 1].map((number) => ({
    number,
    createdAt: `2026-02-0${number}T10:00:00.000Z`,
    createdBy: 'duena@acme.test',
    values: {},
    changedKeys: number === 3 ? ['app_title'] : ['items_per_page', 'primary_color'],
  }));

  const body = revisionsPage({
    company: 'Acme',
    revisions,
    theme: themeOf(resolveEffective({})),
    csrfToken: CSRF,
  });

  const first = body.indexOf('revision-row-3');
  const last = body.indexOf('revision-row-1');
  assert.ok(first > -1 && last > -1 && first < last, 'las revisiones deben ir de la más nueva a la más antigua');
  assert.match(body, /revision-changed-3-app_title">Título de la aplicación/);
  assert.match(body, /revision-changed-2-items_per_page">Registros por página/);
  assert.match(body, /revision-link-1/);
});

test('lists the twelve products with their state and an activation control (FR3.1, FR3.2)', () => {
  const products = Array.from({ length: 12 }, (unused, index) => ({
    id: index + 1,
    name: `Producto ${index + 1}`,
    active: index < 2,
    updatedAt: null,
  }));

  const body = productsPage({
    company: 'Acme',
    products,
    theme: themeOf(resolveEffective({})),
    csrfToken: CSRF,
  });

  assert.equal((body.match(/data-testid="product-row-/g) ?? []).length, 12);
  assert.match(body, /data-testid="product-state-1"[^>]*data-active="true"/);
  assert.match(body, /data-testid="product-state-3"[^>]*data-active="false"/);
  assert.match(body, /data-testid="product-deactivate-button-1"/);
  assert.match(body, /data-testid="product-activate-button-3"/);
});

test('shows the entitlement history with actor and timestamp (FR3.4)', () => {
  const events = [
    {
      id: 2,
      serviceName: 'Cartera',
      actionLabel: 'Revocación',
      actorType: 'staff',
      actorLabel: 'admin',
      createdAt: '2026-02-02T10:00:00.000Z',
    },
    {
      id: 1,
      serviceName: 'Auditoria',
      actionLabel: 'Activación',
      actorType: 'client',
      actorLabel: 'duena@acme.test',
      createdAt: '2026-02-01T10:00:00.000Z',
    },
  ];

  const body = historyPage({
    company: 'Acme',
    events,
    theme: themeOf(resolveEffective({})),
    csrfToken: CSRF,
  });

  assert.match(body, /data-testid="history-service-2">Cartera</);
  assert.match(body, /data-testid="history-action-2">Revocación</);
  assert.match(body, /Equipo Atlantis-Nexus · admin/);
  assert.ok(body.indexOf('history-row-2') < body.indexOf('history-row-1'));
});

test('escapes a title carrying markup in every console page (NFR6)', () => {
  const hostile = '<script>alert("x")</script>';
  const resolved = resolveEffective({ app_title: hostile.slice(0, 60) });

  const pages = [
    renderConfiguration({ app_title: hostile.slice(0, 60) }),
    previewPage({
      company: 'Acme',
      resolved,
      theme: themeOf(resolved),
      csrfToken: CSRF,
    }),
    revisionsPage({ company: 'Acme', revisions: [], theme: themeOf(resolved), csrfToken: CSRF }),
    productsPage({ company: 'Acme', products: [], theme: themeOf(resolved), csrfToken: CSRF }),
    historyPage({ company: 'Acme', events: [], theme: themeOf(resolved), csrfToken: CSRF }),
  ];

  for (const body of pages) {
    assert.equal(body.includes('<script>'), false);
    assert.match(body, /&lt;script&gt;/);
  }
});
