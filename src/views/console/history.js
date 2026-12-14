'use strict';

/**
 * Entitlement history: what changed, by whom and when (FR3.4).
 */

const { escapeHtml, formatDate } = require('../layout');
const { consoleLayout } = require('./layout');

const ACTOR_LABELS = {
  client: 'Cliente',
  staff: 'Equipo Atlantis-Nexus',
};

function eventRows(events) {
  return events
    .map(
      (event) => `        <tr data-testid="history-row-${event.id}">
          <td>${escapeHtml(formatDate(event.createdAt))}</td>
          <td data-testid="history-service-${event.id}">${escapeHtml(event.serviceName)}</td>
          <td data-testid="history-action-${event.id}">${escapeHtml(event.actionLabel)}</td>
          <td data-testid="history-actor-${event.id}">${escapeHtml(ACTOR_LABELS[event.actorType] ?? event.actorType)} · ${escapeHtml(event.actorLabel)}</td>
        </tr>`,
    )
    .join('\n');
}

/**
 * @param {{company: string, events: Array<object>, theme: object,
 *   csrfToken: string, flash?: string}} page
 * @returns {string} the history page.
 */
function historyPage({ company, events = [], theme, csrfToken, flash = '' }) {
  const body =
    events.length === 0
      ? `      <p class="vacio" data-testid="history-empty">
        Todavía no hay cambios de productos registrados.
      </p>`
      : `      <table class="tabla" data-testid="history-table">
        <thead>
          <tr><th>Fecha</th><th>Producto</th><th>Cambio</th><th>Quién</th></tr>
        </thead>
        <tbody>
${eventRows(events)}
        </tbody>
      </table>`;

  const content = `
    <section class="encabezado-seccion">
      <h1>Historial de productos</h1>
      <a class="enlace-secundario" href="/consola/productos" data-testid="history-back-link">Volver a mis productos</a>
    </section>
${body}`;

  return consoleLayout({
    title: 'Historial',
    testId: 'console-history-page',
    content,
    theme,
    csrfToken,
    flash,
    company,
  });
}

module.exports = { historyPage };
