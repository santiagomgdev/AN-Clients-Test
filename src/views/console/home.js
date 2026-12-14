'use strict';

/**
 * Console home: the company, its products in one line and the state of its
 * configuration (FR1.3, FR3.1, FR6.2).
 */

const { escapeHtml, formatDate } = require('../layout');
const { consoleLayout } = require('./layout');

function revisionLine(revision) {
  if (!revision) {
    return `      <p data-testid="console-home-no-revision">
        Todavía no has publicado tu configuración. Los valores vigentes son los predeterminados de la plataforma.
      </p>`;
  }
  return `      <p data-testid="console-home-revision">
        Última publicación: revisión <strong data-testid="console-home-revision-number">${revision.number}</strong>
        del ${escapeHtml(formatDate(revision.createdAt))}.
      </p>`;
}

function productSummary(activeProducts) {
  if (activeProducts.length === 0) {
    return `      <p class="vacio" data-testid="console-home-no-products">
        No tienes productos activos. Actívalos desde «Mis productos».
      </p>`;
  }
  const items = activeProducts
    .map((name) => `        <li data-testid="console-home-product">${escapeHtml(name)}</li>`)
    .join('\n');
  return `      <ul class="lista-servicios" data-testid="console-home-products">
${items}
      </ul>`;
}

/**
 * @param {{company: string, activeProducts: string[], resolved: object,
 *   revision: object|null, theme: object, csrfToken: string, flash?: string}} page
 * @returns {string} the console home.
 */
function consoleHomePage({ company, activeProducts = [], resolved, revision = null, theme, csrfToken, flash = '' }) {
  const content = `
    <section class="encabezado-seccion">
      <h1 data-testid="console-home-heading">Hola, ${escapeHtml(company)}</h1>
      <a class="boton boton-consola" href="/consola/configuracion" data-testid="console-home-configuration-link">Configurar mi consola</a>
    </section>

    <section class="tarjeta" data-testid="console-home-products-section">
      <h2>Mis productos activos</h2>
${productSummary(activeProducts)}
      <a class="enlace-secundario" href="/consola/productos" data-testid="console-home-products-link">Administrar productos</a>
    </section>

    <section class="tarjeta" data-testid="console-home-configuration-section">
      <h2>Configuración vigente</h2>
      <dl>
        <dt>Título</dt><dd data-testid="console-home-app-title">${escapeHtml(resolved.app_title.value)}</dd>
        <dt>Color primario</dt><dd data-testid="console-home-primary-color">${escapeHtml(resolved.primary_color.value)}</dd>
        <dt>Color de acento</dt><dd data-testid="console-home-accent-color">${escapeHtml(resolved.accent_color.value)}</dd>
        <dt>Registros por página</dt><dd data-testid="console-home-items-per-page">${escapeHtml(resolved.items_per_page.value)}</dd>
        <dt>Moneda</dt><dd data-testid="console-home-currency">${escapeHtml(resolved.default_currency.value)}</dd>
      </dl>
${revisionLine(revision)}
    </section>`;

  return consoleLayout({
    title: 'Inicio',
    testId: 'console-home-page',
    content,
    theme,
    csrfToken,
    flash,
    company,
  });
}

module.exports = { consoleHomePage };
