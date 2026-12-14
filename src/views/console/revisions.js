'use strict';

/**
 * Published revisions, newest first, with the parameters each one changed
 * (FR6.2, FR6.3).
 */

const { escapeHtml, formatDate } = require('../layout');
const { PARAMETERS } = require('../../domain/parameters');
const { consoleLayout } = require('./layout');

const LABELS = Object.fromEntries(PARAMETERS.map((parameter) => [parameter.key, parameter.label]));

function changedSummary(revision) {
  if (revision.changedKeys.length === 0) {
    return `<span class="ayuda" data-testid="revision-changes-${revision.number}">Sin cambios frente a los valores predeterminados</span>`;
  }
  const items = revision.changedKeys
    .map(
      (key) =>
        `<li data-testid="revision-changed-${revision.number}-${key}">${escapeHtml(LABELS[key] ?? key)}</li>`,
    )
    .join('');
  return `<ul class="lista-servicios" data-testid="revision-changes-${revision.number}">${items}</ul>`;
}

/**
 * @param {{company: string, revisions: Array<object>, theme: object,
 *   csrfToken: string, flash?: string}} page
 * @returns {string} the revision list.
 */
function revisionsPage({ company, revisions = [], theme, csrfToken, flash = '' }) {
  const rows = revisions
    .map(
      (revision) => `        <tr data-testid="revision-row-${revision.number}">
          <td><a href="/consola/revisiones/${revision.number}" data-testid="revision-link-${revision.number}">${revision.number}</a></td>
          <td>${escapeHtml(formatDate(revision.createdAt))}</td>
          <td>${escapeHtml(revision.createdBy)}</td>
          <td>${changedSummary(revision)}</td>
        </tr>`,
    )
    .join('\n');

  const body =
    revisions.length === 0
      ? `      <p class="vacio" data-testid="revisions-empty">
        Todavía no has publicado ninguna revisión.
      </p>`
      : `      <table class="tabla" data-testid="revisions-table">
        <thead>
          <tr><th>Revisión</th><th>Fecha</th><th>Autor</th><th>Parámetros modificados</th></tr>
        </thead>
        <tbody>
${rows}
        </tbody>
      </table>`;

  const content = `
    <section class="encabezado-seccion">
      <h1>Cambios publicados</h1>
      <a class="enlace-secundario" href="/consola/configuracion" data-testid="revisions-back-link">Volver a configuración</a>
    </section>
${body}`;

  return consoleLayout({
    title: 'Cambios publicados',
    testId: 'console-revisions-page',
    content,
    theme,
    csrfToken,
    flash,
    company,
  });
}

module.exports = { revisionsPage, LABELS };
