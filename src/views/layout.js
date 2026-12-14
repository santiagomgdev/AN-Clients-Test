'use strict';

/**
 * Shared HTML shell and the strings/formatting every page reuses (NFR6).
 *
 * Plain template strings: no template engine, no build step (NFR4). Every value
 * placed in the markup goes through {@link escapeHtml}.
 */

const STATUS_LABELS = {
  lead: 'Prospecto',
  contacted: 'Contactado',
  won: 'Ganado',
  lost: 'Perdido',
};

/** The four pipeline statuses in display order (FR6.2). */
const STATUS_OPTIONS = Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }));

const DATE_FORMATTER = new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

/** Escape a value for use in HTML text and attribute positions. */
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** One local date format for the whole panel (NFR6). */
function formatDate(isoValue) {
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return '—';
  return DATE_FORMATTER.format(date);
}

function navigation(csrfToken = '') {
  return `<nav class="navegacion" data-testid="panel-navigation">
      <a href="/" data-testid="nav-clients-link">Clientes</a>
      <a href="/clients/new" data-testid="nav-new-client-link">Nuevo cliente</a>
      <a href="/accounts/new" data-testid="nav-new-account-link">Nueva cuenta de cliente</a>
      <form method="post" action="/logout" class="en-linea" data-testid="logout-form">
        <input type="hidden" name="_csrf" value="${escapeHtml(csrfToken)}" data-testid="logout-csrf-input" />
        <button type="submit" class="boton-secundario" data-testid="logout-button">Cerrar sesión</button>
      </form>
    </nav>`;
}

/**
 * Wrap page content in the shared shell.
 *
 * @param {{title: string, testId: string, content: string, flash?: string,
 *   signedIn?: boolean, csrfToken?: string}} page
 * @returns {string} a complete HTML document.
 */
function layout({ title, testId, content, flash = '', signedIn = false, csrfToken = '' }) {
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)} · Clientes Atlantis-Nexus</title>
  <link rel="stylesheet" href="/public/styles.css" />
</head>
<body>
  <header class="cabecera" data-testid="panel-header">
    <a class="marca" href="/" data-testid="panel-home-link">Clientes Atlantis-Nexus</a>
    ${signedIn ? navigation(csrfToken) : ''}
  </header>
  ${flash ? `<p class="aviso" role="status" data-testid="panel-flash">${escapeHtml(flash)}</p>` : ''}
  <main data-testid="${escapeHtml(testId)}">
${content}
  </main>
  <footer class="pie" data-testid="panel-footer">
    Panel interno de clientes potenciales · Atlantis-Nexus
  </footer>
</body>
</html>`;
}

module.exports = {
  layout,
  escapeHtml,
  formatDate,
  STATUS_LABELS,
  STATUS_OPTIONS,
};
