'use strict';

/**
 * The page behind a one-time password link (FR1.2).
 *
 * Public by necessity: the visitor is proving ownership of the link, which is
 * exactly what lets them set their own password (constraint C3: no email).
 */

const { escapeHtml } = require('../layout');
const { defaults } = require('../../domain/parameters');
const { consoleLayout } = require('./layout');

/** The shell with the platform defaults, used before a company is known. */
function publicTheme() {
  const values = defaults();
  return {
    appTitle: values.app_title,
    primaryColor: values.primary_color,
    accentColor: values.accent_color,
  };
}

/**
 * @param {{token: string, email?: string, error?: string, csrfToken?: string,
 *   formEnabled?: boolean}} page
 * @returns {string} the set-password page. With `formEnabled` false (invalid,
 *   expired or already-used link, FR1.5) only the heading and the message are
 *   rendered: no form, no password inputs and no token field.
 */
function setPasswordPage({ token, email = '', error = '', csrfToken = '', formEnabled = true }) {
  const content = `
    <section class="tarjeta tarjeta-angosta" data-testid="set-password-section">
      <h1>Define tu contraseña</h1>
      ${
        formEnabled
          ? `<p class="ayuda">
        ${email ? `Cuenta: <strong>${escapeHtml(email)}</strong>. ` : ''}
        Elige una contraseña de al menos 10 caracteres. El enlace se usa una sola vez.
      </p>`
          : ''
      }
      ${error ? `<p class="error" role="alert" data-testid="set-password-error">${escapeHtml(error)}</p>` : ''}
      ${
        formEnabled
          ? `<form method="post" action="/consola/clave/${encodeURIComponent(token)}" data-testid="set-password-form">
        <input type="hidden" name="_csrf" value="${escapeHtml(csrfToken)}" data-testid="set-password-csrf-input" />

        <label for="password">Contraseña</label>
        <input id="password" name="password" type="password" minlength="10" required
               autocomplete="new-password" data-testid="set-password-input" />

        <label for="passwordConfirm">Repite la contraseña</label>
        <input id="passwordConfirm" name="passwordConfirm" type="password" minlength="10" required
               autocomplete="new-password" data-testid="set-password-confirm-input" />

        <button type="submit" class="boton boton-consola" data-testid="set-password-submit-button">
          Guardar contraseña
        </button>
      </form>`
          : ''
      }
    </section>`;

  return consoleLayout({
    title: 'Define tu contraseña',
    testId: 'client-set-password-page',
    content,
    theme: publicTheme(),
    showNavigation: false,
    company: '',
  });
}

module.exports = { setPasswordPage, publicTheme };
