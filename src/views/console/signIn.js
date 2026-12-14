'use strict';

/**
 * Client sign-in page (FR1.3, FR1.4, NFR3, NFR6).
 *
 * Deliberately its own shell: a client never sees the staff navigation, and the
 * page carries no company data before the visitor proves who they are.
 */

const { escapeHtml } = require('../layout');
const { consoleLayout } = require('./layout');
const { publicTheme } = require('./setPassword');

/**
 * @param {{error?: string, email?: string, notice?: string, csrfToken?: string}} state
 * @returns {string} the client sign-in page.
 */
function signInPage({ error = '', email = '', notice = '', csrfToken = '' } = {}) {
  const content = `
    <section class="tarjeta tarjeta-angosta" data-testid="console-sign-in-section">
      <h1>Entrar a mi consola</h1>
      <p class="ayuda">Acceso de las empresas clientes de Atlantis-Nexus.</p>
      ${error ? `<p class="error" role="alert" data-testid="console-sign-in-error">${escapeHtml(error)}</p>` : ''}
      ${notice ? `<p class="aviso" role="status" data-testid="console-sign-in-notice">${escapeHtml(notice)}</p>` : ''}
      <form method="post" action="/consola/entrar" data-testid="console-sign-in-form">
        <label for="email">Correo</label>
        <input id="email" name="email" type="email" value="${escapeHtml(email)}" required
               autocomplete="email" data-testid="console-sign-in-email-input" />

        <label for="password">Contraseña</label>
        <input id="password" name="password" type="password" required
               autocomplete="current-password" data-testid="console-sign-in-password-input" />

        <input type="hidden" name="_csrf" value="${escapeHtml(csrfToken)}" data-testid="console-sign-in-csrf-input" />
        <button type="submit" class="boton boton-consola" data-testid="console-sign-in-submit-button">Entrar</button>
      </form>
      <p class="ayuda">¿Todavía no tienes contraseña? Pídele el enlace a tu contacto en Atlantis-Nexus.</p>
    </section>`;

  return consoleLayout({
    title: 'Entrar',
    testId: 'console-sign-in-page',
    content,
    theme: publicTheme(),
    showNavigation: false,
  });
}

module.exports = { signInPage };
