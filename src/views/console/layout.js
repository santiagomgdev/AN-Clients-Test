'use strict';

/**
 * The client console shell (FR5.1, NFR6).
 *
 * The title and the two colours come from the effective configuration, which is
 * why the preview can render the same shell with draft values and change
 * nothing that is published.
 */

const { escapeHtml } = require('../layout');

/** The six colours/titles the shell needs, already resolved. */
function themeOf(resolved) {
  return {
    appTitle: resolved.app_title.value,
    primaryColor: resolved.primary_color.value,
    accentColor: resolved.accent_color.value,
    showAdvancedOptions: resolved.show_advanced_options.value,
  };
}

function navigation({ csrfToken }) {
  return `<nav class="navegacion" data-testid="console-navigation">
      <a href="/consola" data-testid="console-nav-home">Inicio</a>
      <a href="/consola/productos" data-testid="console-nav-products">Mis productos</a>
      <a href="/consola/configuracion" data-testid="console-nav-configuration">Configuración</a>
      <a href="/consola/revisiones" data-testid="console-nav-revisions">Cambios</a>
      <a href="/consola/historial" data-testid="console-nav-history">Historial</a>
      <form method="post" action="/consola/salir" class="en-linea" data-testid="console-logout-form">
        <input type="hidden" name="_csrf" value="${escapeHtml(csrfToken)}" data-testid="console-logout-csrf-input" />
        <button type="submit" class="boton-secundario" data-testid="console-logout-button">Cerrar sesión</button>
      </form>
    </nav>`;
}

/**
 * Wrap console content in the console shell.
 *
 * @param {{title: string, testId: string, content: string, theme: object,
 *   csrfToken?: string, flash?: string, company?: string,
 *   showNavigation?: boolean}} page
 * @returns {string} a complete HTML document.
 */
function consoleLayout({
  title,
  testId,
  content,
  theme,
  csrfToken = '',
  flash = '',
  company = '',
  showNavigation = true,
}) {
  const primary = escapeHtml(theme?.primaryColor ?? '#1F6FEB');
  const accent = escapeHtml(theme?.accentColor ?? '#F59E0B');
  const appTitle = escapeHtml(theme?.appTitle ?? 'Atlantis-Nexus');

  return `<!DOCTYPE html>
<html lang="es" style="--consola-primario: ${primary}; --consola-acento: ${accent}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)} · ${appTitle}</title>
  <link rel="stylesheet" href="/public/styles.css" />
  <style>
    .cabecera-consola { background: ${primary}; }
    .boton-consola { background: ${primary}; }
    .acento-consola { color: ${accent}; }
  </style>
</head>
<body>
  <header class="cabecera cabecera-consola" data-testid="console-header" data-color-primario="${primary}">
    <a class="marca" href="/consola" data-testid="console-title">${appTitle}</a>
    <span class="contador" data-testid="console-company">${escapeHtml(company)}</span>
    ${showNavigation ? navigation({ csrfToken }) : ''}
  </header>
  ${flash ? `<p class="aviso" role="status" data-testid="console-flash">${escapeHtml(flash)}</p>` : ''}
  <main data-testid="${escapeHtml(testId)}">
${content}
  </main>
  <footer class="pie" data-testid="console-footer">
    Consola de cliente · ${appTitle}
  </footer>
</body>
</html>`;
}

/**
 * The console's "not found" page (FR2.2).
 *
 * One company's revision must look exactly like a missing one, so the page
 * carries the session's own company and nothing else.
 *
 * @param {{theme: object, csrfToken?: string, company?: string}} page
 * @returns {string} the 404 page.
 */
function consoleNotFoundPage({ theme, csrfToken = '', company = '' }) {
  const content = `
    <section class="tarjeta tarjeta-angosta">
      <h1>No encontrado</h1>
      <p>El recurso que buscas no existe.</p>
      <a class="boton boton-consola" href="/consola" data-testid="console-not-found-back-link">Volver al inicio</a>
    </section>`;

  return consoleLayout({
    title: 'No encontrado',
    testId: 'console-not-found-page',
    content,
    theme,
    csrfToken,
    company,
  });
}

module.exports = { consoleLayout, consoleNotFoundPage, themeOf };
