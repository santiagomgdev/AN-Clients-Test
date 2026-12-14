'use strict';

/**
 * Sign-in page (FR1.1, FR1.2).
 */

const { layout, escapeHtml } = require('./layout');

/**
 * @param {{error?: string, username?: string, csrfToken?: string}} state
 * @returns {string} the sign-in page.
 */
function loginPage({ error = '', username = '', csrfToken = '' } = {}) {
  const content = `
    <section class="tarjeta tarjeta-angosta">
      <h1>Iniciar sesión</h1>
      <p class="ayuda">Acceso del equipo al panel de clientes.</p>
      ${error ? `<p class="error" role="alert" data-testid="login-error">${escapeHtml(error)}</p>` : ''}
      <form method="post" action="/login" data-testid="login-form">
        <input type="hidden" name="_csrf" value="${escapeHtml(csrfToken)}" data-testid="login-csrf-input" />
        <label for="username">Usuario</label>
        <input id="username" name="username" type="text" autocomplete="username"
               value="${escapeHtml(username)}" required data-testid="login-username-input" />

        <label for="password">Contraseña</label>
        <input id="password" name="password" type="password" autocomplete="current-password"
               required data-testid="login-password-input" />

        <button type="submit" class="boton" data-testid="login-submit-button">Entrar</button>
      </form>
    </section>`;

  return layout({ title: 'Iniciar sesión', testId: 'login-page', content });
}

module.exports = { loginPage };
