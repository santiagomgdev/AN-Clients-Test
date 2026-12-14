'use strict';

/**
 * Client detail page and the delete confirmation step (FR5.1, FR7.1, FR8.1,
 * FR8.2).
 *
 * The detail page is also where staff act on the account: the one-time
 * password link, the API key and the company's entitlements (FR8.2).
 */

const { layout, escapeHtml, formatDate, STATUS_LABELS } = require('./layout');
const { accountSection, apiKeySection, entitlementsSection } = require('./account');

function serviceList(client) {
  if (client.services.length === 0) {
    return `      <p class="vacio" data-testid="client-detail-no-services">
        Este cliente no tiene servicios de interés seleccionados.
      </p>`;
  }

  const items = client.services
    .map((service) => `        <li data-testid="client-detail-service-${service.id}">${escapeHtml(service.name)}</li>`)
    .join('\n');

  return `      <ul class="lista-servicios" data-testid="client-detail-services">
${items}
      </ul>`;
}

function accountBadge(client) {
  return client.isClient
    ? `<span class="etiqueta estado-won" data-testid="client-detail-account-badge">Empresa cliente</span>`
    : '';
}

/**
 * @param {{client: object, account?: object|null, passwordToken?: object|null,
 *   apiKey?: object|null, products?: Array<object>, shownApiKey?: string,
 *   csrfToken?: string, flash?: string}} page
 * @returns {string} the detail page.
 */
function detailPage({
  client,
  account = null,
  passwordToken = null,
  apiKey = null,
  products = [],
  shownApiKey = '',
  csrfToken = '',
  flash = '',
}) {
  const content = `
    <section class="encabezado-seccion">
      <h1 data-testid="client-detail-name">${escapeHtml(client.name)}</h1>
      ${accountBadge(client)}
      <div class="acciones">
        <a class="boton" href="/clients/${client.id}/edit" data-testid="client-edit-link">Editar</a>
        <a class="boton-peligro" href="/clients/${client.id}/delete" data-testid="client-delete-link">Eliminar</a>
        <a class="enlace-secundario" href="/" data-testid="client-back-link">Volver a la lista</a>
      </div>
    </section>

    <section class="tarjeta" data-testid="client-detail-fields">
      <dl>
        <dt>Nombre</dt><dd>${escapeHtml(client.name)}</dd>
        <dt>Empresa</dt><dd>${escapeHtml(client.company) || '—'}</dd>
        <dt>Correo</dt><dd>${escapeHtml(client.email)}</dd>
        <dt>Teléfono</dt><dd>${escapeHtml(client.phone) || '—'}</dd>
        <dt>Estado</dt><dd data-testid="client-detail-status">${escapeHtml(STATUS_LABELS[client.status] ?? client.status)}</dd>
        <dt>Notas</dt><dd class="notas" data-testid="client-detail-notes">${escapeHtml(client.notes) || '—'}</dd>
        <dt>Creado</dt><dd>${escapeHtml(formatDate(client.createdAt))}</dd>
        <dt>Actualizado</dt><dd>${escapeHtml(formatDate(client.updatedAt))}</dd>
      </dl>
    </section>

    <section class="tarjeta" data-testid="client-detail-services-section">
      <h2>Servicios de interés</h2>
${serviceList(client)}
    </section>
${accountSection({ client, account, passwordToken, csrfToken })}
${apiKeySection({ client, apiKey, shownApiKey, csrfToken })}
${entitlementsSection({ client, products, csrfToken })}`;

  return layout({ title: client.name, testId: 'client-detail-page', content, signedIn: true, csrfToken, flash });
}

/**
 * Ask before removing anything (FR5.1).
 *
 * @param {{client: object, csrfToken?: string}} page
 * @returns {string} the confirmation page.
 */
function confirmDeletePage({ client, csrfToken = '' }) {
  const content = `
    <section class="tarjeta tarjeta-angosta">
      <h1>Eliminar cliente</h1>
      <p>¿Confirmas que quieres eliminar a <strong>${escapeHtml(client.name)}</strong> (${escapeHtml(client.email)})?
        Esta acción no se puede deshacer.</p>
      <form method="post" action="/clients/${client.id}/delete" data-testid="client-delete-form">
        <input type="hidden" name="_csrf" value="${escapeHtml(csrfToken)}" data-testid="client-delete-csrf-input" />
        <button type="submit" class="boton-peligro" data-testid="client-delete-confirm-button">Sí, eliminar</button>
        <a class="enlace-secundario" href="/clients/${client.id}" data-testid="client-delete-cancel-link">Cancelar</a>
      </form>
    </section>`;

  return layout({ title: 'Eliminar cliente', testId: 'client-delete-page', content, signedIn: true, csrfToken });
}

module.exports = { detailPage, confirmDeletePage };
