'use strict';

/**
 * Pages shown when a client id is unknown or deleted (FR8.1), and the last-resort
 * error page (no stack trace reaches the browser).
 */

const { layout } = require('./layout');

/** @returns {string} the "not found" page. */
function notFoundPage() {
  const content = `
    <section class="tarjeta tarjeta-angosta">
      <h1>Cliente no encontrado</h1>
      <p>El cliente que buscas no existe o ya fue eliminado.</p>
      <a class="boton" href="/" data-testid="not-found-back-link">Volver a la lista</a>
    </section>`;

  return layout({ title: 'Cliente no encontrado', testId: 'client-not-found-page', content, signedIn: true });
}

/**
 * The page shown when a state-changing request carries no valid CSRF token
 * (NFR2). Nothing was written when it is rendered.
 *
 * @returns {string} the 403 page.
 */
function forbiddenPage() {
  const content = `
    <section class="tarjeta tarjeta-angosta">
      <h1>Solicitud rechazada</h1>
      <p>La solicitud no incluye un token de seguridad válido. Recarga la página e inténtalo de nuevo.</p>
      <a class="boton" href="/" data-testid="forbidden-back-link">Volver al inicio</a>
    </section>`;

  return layout({ title: 'Solicitud rechazada', testId: 'client-forbidden-page', content });
}

/** @returns {string} the internal error page. */
function errorPage() {
  const content = `
    <section class="tarjeta tarjeta-angosta">
      <h1>Ocurrió un error</h1>
      <p>El panel no pudo completar la operación. Intenta de nuevo en unos segundos.</p>
      <a class="boton" href="/" data-testid="error-back-link">Volver a la lista</a>
    </section>`;

  return layout({ title: 'Error', testId: 'client-error-page', content, signedIn: true });
}

module.exports = { notFoundPage, errorPage, forbiddenPage };
