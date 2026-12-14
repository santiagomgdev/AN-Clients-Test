'use strict';

/**
 * The twelve products with their activation state (FR3.1, FR3.2).
 */

const { escapeHtml } = require('../layout');
const { consoleLayout } = require('./layout');

function stateCell(product) {
  const label = product.active ? 'Activo' : 'Inactivo';
  return `<span class="etiqueta ${product.active ? 'estado-won' : 'estado-lead'}"
               data-testid="product-state-${product.id}"
               data-active="${product.active ? 'true' : 'false'}">${label}</span>`;
}

function actionCell(product, csrfToken) {
  const action = product.active
    ? { path: 'desactivar', label: 'Desactivar', testId: 'product-deactivate-button' }
    : { path: 'activar', label: 'Activar', testId: 'product-activate-button' };

  return `<form method="post" action="/consola/productos/${product.id}/${action.path}" class="en-linea"
              data-testid="product-form-${product.id}">
            <input type="hidden" name="_csrf" value="${escapeHtml(csrfToken)}"
                   data-testid="product-csrf-input-${product.id}" />
            <button type="submit" class="boton-secundario"
                    data-testid="${action.testId}-${product.id}">${action.label}</button>
          </form>`;
}

/**
 * @param {{company: string, products: Array<object>, theme: object,
 *   csrfToken: string, flash?: string}} page
 * @returns {string} the products page.
 */
function productsPage({ company, products = [], theme, csrfToken, flash = '' }) {
  const activeCount = products.filter((product) => product.active).length;
  const rows = products
    .map(
      (product) => `        <tr data-testid="product-row-${product.id}">
          <td data-testid="product-name-${product.id}">${escapeHtml(product.name)}</td>
          <td>${stateCell(product)}</td>
          <td>${actionCell(product, csrfToken)}</td>
        </tr>`,
    )
    .join('\n');

  const content = `
    <section class="encabezado-seccion">
      <h1>Mis productos</h1>
      <p class="contador" data-testid="product-active-count">${activeCount} de ${products.length} activos</p>
    </section>

    <table class="tabla" data-testid="product-table">
      <thead>
        <tr><th>Producto</th><th>Estado</th><th>Acción</th></tr>
      </thead>
      <tbody>
${rows}
      </tbody>
    </table>`;

  return consoleLayout({
    title: 'Mis productos',
    testId: 'console-products-page',
    content,
    theme,
    csrfToken,
    flash,
    company,
  });
}

module.exports = { productsPage };
