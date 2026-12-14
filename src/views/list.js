'use strict';

/**
 * Client list: every stored client, the search/status filters and the empty
 * state (FR2.1, FR2.2).
 */

const { layout, escapeHtml, STATUS_LABELS, STATUS_OPTIONS } = require('./layout');

function serviceNames(services = []) {
  return services.length === 0 ? '—' : services.map((service) => escapeHtml(service.name)).join(', ');
}

function clientRow(client) {
  const badge = client.isClient
    ? ' <span class="etiqueta estado-won" data-testid="client-account-badge-' + client.id + '">Empresa cliente</span>'
    : '';
  return `        <tr data-testid="client-row-${client.id}">
          <td><a href="/clients/${client.id}" data-testid="client-detail-link-${client.id}">${escapeHtml(client.name)}</a>${badge}</td>
          <td>${escapeHtml(client.company) || '—'}</td>
          <td>${escapeHtml(client.email)}</td>
          <td>${escapeHtml(client.phone) || '—'}</td>
          <td><span class="etiqueta estado-${escapeHtml(client.status)}">${escapeHtml(STATUS_LABELS[client.status] ?? client.status)}</span></td>
          <td>${serviceNames(client.services)}</td>
        </tr>`;
}

function filterForm(filters) {
  const options = STATUS_OPTIONS.map(
    (option) =>
      `            <option value="${option.value}"${filters.status === option.value ? ' selected' : ''}>${escapeHtml(option.label)}</option>`,
  ).join('\n');

  return `      <form method="get" action="/" class="filtros" data-testid="client-filter-form">
        <label for="q">Buscar</label>
        <input id="q" name="q" type="search" value="${escapeHtml(filters.search)}"
               placeholder="Nombre, empresa o correo" data-testid="client-filter-search-input" />

        <label for="status">Estado</label>
        <select id="status" name="status" data-testid="client-filter-status-select">
          <option value="">Todos</option>
${options}
        </select>

        <button type="submit" class="boton" data-testid="client-filter-submit-button">Filtrar</button>
        <a href="/" class="enlace-secundario" data-testid="client-filter-clear-link">Limpiar</a>
      </form>`;
}

/**
 * @param {{clients: Array<object>, filters: {search: string, status: string}, flash?: string}} page
 * @returns {string} the list page.
 */
function listPage({ clients = [], filters = { search: '', status: '' }, flash = '', csrfToken = '' }) {
  const rows = clients.map(clientRow).join('\n');
  const body =
    clients.length === 0
      ? `      <p class="vacio" data-testid="client-list-empty">
        No hay clientes registrados todavía. Usa «Nuevo cliente» para agregar el primero.
      </p>`
      : `      <table class="tabla" data-testid="client-table">
        <thead>
          <tr>
            <th>Nombre</th>
            <th>Empresa</th>
            <th>Correo</th>
            <th>Teléfono</th>
            <th>Estado</th>
            <th>Servicios de interés</th>
          </tr>
        </thead>
        <tbody>
${rows}
        </tbody>
      </table>`;

  const content = `
    <section class="encabezado-seccion">
      <h1>Clientes potenciales</h1>
      <p class="contador" data-testid="client-count">${clients.length} ${clients.length === 1 ? 'cliente' : 'clientes'}</p>
      <a class="boton" href="/clients/new" data-testid="new-client-link">Nuevo cliente</a>
      <a class="boton-secundario" href="/accounts/new" data-testid="new-account-link">Nueva cuenta de cliente</a>
    </section>
${filterForm(filters)}
${body}`;

  return layout({ title: 'Clientes potenciales', testId: 'client-list-page', content, flash, signedIn: true, csrfToken });
}

module.exports = { listPage };
