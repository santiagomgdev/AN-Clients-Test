'use strict';

/**
 * Theme preview (FR5.1, FR5.2).
 *
 * The console shell rendered with the draft title and colours. Nothing here
 * reads or writes the published layer: the values arrive already resolved with
 * the draft as the last layer.
 */

const { escapeHtml } = require('../layout');
const { consoleLayout } = require('./layout');

/**
 * @param {{company: string, resolved: object, theme: object, csrfToken: string,
 *   hasDraft?: boolean}} page
 * @returns {string} the preview page.
 */
function previewPage({ company, resolved, theme, csrfToken, hasDraft = false }) {
  const content = `
    <section class="encabezado-seccion">
      <h1>Vista previa del borrador</h1>
      <p class="ayuda" data-testid="preview-notice">
        Así se verá tu consola con los valores del borrador. La configuración publicada no cambia hasta que publiques.
      </p>
      <a class="enlace-secundario" href="/consola/configuracion" data-testid="preview-back-link">Volver a configuración</a>
    </section>

    <section class="tarjeta" data-testid="preview-sample">
      <h2 data-testid="preview-title">${escapeHtml(resolved.app_title.value)}</h2>
      <p class="ayuda">
        Título, color primario y color de acento tomados ${hasDraft ? 'del borrador' : 'de la configuración vigente'}.
      </p>
      <p>
        <span class="etiqueta" data-testid="preview-primary-color">${escapeHtml(resolved.primary_color.value)}</span>
        <span class="etiqueta acento-consola" data-testid="preview-accent-color">${escapeHtml(resolved.accent_color.value)}</span>
      </p>
      <p>
        Registros por página: <strong data-testid="preview-items-per-page">${escapeHtml(resolved.items_per_page.value)}</strong>
        · Moneda: <strong data-testid="preview-currency">${escapeHtml(resolved.default_currency.value)}</strong>
      </p>
      <p data-testid="preview-advanced" data-visible="${resolved.show_advanced_options.value ? 'true' : 'false'}">
        Opciones avanzadas: ${resolved.show_advanced_options.value ? 'visibles' : 'ocultas'}
      </p>
      <button type="button" class="boton boton-consola" data-testid="preview-sample-button">Botón de ejemplo</button>
    </section>`;

  return consoleLayout({
    title: 'Vista previa',
    testId: 'console-preview-page',
    content,
    theme,
    csrfToken,
    company,
  });
}

module.exports = { previewPage };
