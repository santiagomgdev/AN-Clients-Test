'use strict';

/**
 * Frontend behaviour: escaping, Spanish labels and the page containers (FR7.1,
 * NFR6).
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { loginPage } = require('../src/views/login');
const { listPage } = require('../src/views/list');
const { formPage } = require('../src/views/form');
const { detailPage, confirmDeletePage } = require('../src/views/detail');
const { notFoundPage, errorPage } = require('../src/views/notFound');
const { makeClient } = require('./helpers');

const SERVICES = [
  { id: 1, name: 'Auditoria' },
  { id: 2, name: 'Captacion' },
];

function storedClient(overrides = {}) {
  return {
    createdAt: '2026-01-05T10:00:00.000Z',
    updatedAt: '2026-01-06T11:30:00.000Z',
    services: [],
    ...makeClient({ id: 7 }),
    ...overrides,
  };
}

test('escapes a stored name instead of rendering it as markup (NFR6, security)', () => {
  const body = listPage({
    clients: [storedClient({ name: '<script>alert("x")</script>' })],
    filters: { search: '', status: '' },
  });

  assert.equal(body.includes('<script>'), false);
  assert.match(body, /&lt;script&gt;/);
});

test('renders the Spanish form labels and the four statuses with lead preselected (FR6.2, NFR6)', () => {
  const body = formPage({
    mode: 'create',
    client: { name: '', company: '', email: '', phone: '', status: '', notes: '', serviceIds: [] },
    services: SERVICES,
    errors: {},
  });

  for (const label of ['Nombre', 'Empresa', 'Correo', 'Teléfono', 'Estado', 'Notas', 'Servicios de interés']) {
    assert.match(body, new RegExp(`>${label}`), `falta la etiqueta ${label}`);
  }

  const options = body.match(/<option value="/g) ?? [];
  assert.equal(options.length, 4);
  assert.match(body, /<option value="lead" selected>Prospecto<\/option>/);
  assert.match(body, /data-testid="client-form-submit-button"/);
});

test('says explicitly when a client has no services and lists the chosen ones (FR7.1)', () => {
  const withoutServices = detailPage({ client: storedClient() });
  assert.match(withoutServices, /data-testid="client-detail-no-services"/);
  assert.match(withoutServices, /no tiene servicios de interés seleccionados/);

  const withServices = detailPage({ client: storedClient({ services: SERVICES }) });
  assert.doesNotMatch(withServices, /client-detail-no-services/);
  assert.match(withServices, /Auditoria/);
  assert.match(withServices, /Captacion/);
});

test('renders every page inside its own data-testid container (frontend behaviour)', () => {
  const pages = [
    [loginPage({}), 'login-page'],
    [listPage({ clients: [], filters: { search: '', status: '' } }), 'client-list-page'],
    [listPage({ clients: [storedClient()], filters: { search: '', status: '' } }), 'client-list-page'],
    [formPage({ mode: 'edit', client: { ...storedClient(), serviceIds: [1] }, services: SERVICES }), 'client-form-page'],
    [detailPage({ client: storedClient() }), 'client-detail-page'],
    [confirmDeletePage({ client: storedClient() }), 'client-delete-page'],
    [notFoundPage(), 'client-not-found-page'],
    [errorPage(), 'client-error-page'],
  ];

  for (const [body, testId] of pages) {
    assert.match(body, new RegExp(`data-testid="${testId}"`), `falta el contenedor ${testId}`);
    assert.match(body, /<html lang="es">/);
  }
});
