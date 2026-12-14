'use strict';

/**
 * One revision with its six values and the rollback action (FR6.3, FR6.4).
 */

const { escapeHtml, formatDate } = require('../layout');
const { PARAMETERS } = require('../../domain/parameters');
const { consoleLayout } = require('./layout');

function valueRows(revision) {
  return PARAMETERS.map((parameter) => {
    const raw = revision.values[parameter.key];
    const shown = parameter.type === 'boolean' ? (raw === 'true' ? 'Sí' : 'No') : raw;
    const changed = revision.changedKeys.includes(parameter.key);
    return `        <tr data-testid="revision-value-row-${parameter.key}" data-changed="${changed ? 'true' : 'false'}">
          <td>${escapeHtml(parameter.label)}</td>
          <td data-testid="revision-value-${parameter.key}">${escapeHtml(shown)}</td>
        </tr>`;
  }).join('\n');
}

/**
 * @param {{company: string, revision: object, theme: object, csrfToken: string,
 *   flash?: string}} page
 * @returns {string} the revision detail.
 */
function revisionPage({ company, revision, theme, csrfToken, flash = '' }) {
  const content = `
    <section class="encabezado-seccion">
      <h1 data-testid="revision-heading">Revisión ${revision.number}</h1>
      <p class="ayuda">
        Publicada el ${escapeHtml(formatDate(revision.createdAt))} por ${escapeHtml(revision.createdBy)}.
      </p>
      <a class="enlace-secundario" href="/consola/revisiones" data-testid="revision-back-link">Volver a la lista</a>
    </section>

    <table class="tabla" data-testid="revision-values-table">
      <thead><tr><th>Parámetro</th><th>Valor</th></tr></thead>
      <tbody>
${valueRows(revision)}
      </tbody>
    </table>

    <form method="post" action="/consola/revisiones/${revision.number}/revertir" class="tarjeta"
          data-testid="revision-rollback-form">
      <h2>Volver a estos valores</h2>
      <p class="ayuda">Se publica una revisión nueva con estos valores. Las revisiones anteriores no se modifican.</p>
      <input type="hidden" name="_csrf" value="${escapeHtml(csrfToken)}" data-testid="revision-rollback-csrf-input" />
      <button type="submit" class="boton boton-consola" data-testid="revision-rollback-button">
        Revertir a la revisión ${revision.number}
      </button>
    </form>`;

  return consoleLayout({
    title: `Revisión ${revision.number}`,
    testId: 'console-revision-page',
    content,
    theme,
    csrfToken,
    flash,
    company,
  });
}

module.exports = { revisionPage };
