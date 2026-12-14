'use strict';

/**
 * Staff-side account views: creating the owner account, showing the one-time
 * link once, and the account/API-key/entitlement sections of a client detail
 * page (FR1.1, FR1.2, FR3.3, FR7.2, FR8.2).
 */

const { layout, escapeHtml, formatDate } = require('./layout');

function fieldError(errors, field) {
  return errors[field]
    ? `<p class="error" role="alert" data-testid="account-form-error-${field}">${escapeHtml(errors[field])}</p>`
    : '';
}

/**
 * The account creation form, for a new company or for an existing prospect.
 *
 * @param {{mode: 'new'|'prospect', client: object, values?: object,
 *   errors?: object, csrfToken?: string}} page
 * @returns {string} the form page.
 */
function accountPage({ mode, client, values = {}, errors = {}, csrfToken = '' }) {
  const isProspect = mode === 'prospect';
  const action = isProspect ? `/clients/${client.id}/account` : '/accounts';
  const heading = isProspect ? 'Crear cuenta de cliente' : 'Nueva cuenta de cliente';
  const state = {
    name: values.name ?? client.name ?? '',
    company: values.company ?? client.company ?? '',
    email: values.email ?? client.email ?? '',
    ownerEmail: values.ownerEmail ?? '',
  };

  const content = `
    <section class="encabezado-seccion">
      <h1>${heading}</h1>
      <a href="${isProspect ? `/clients/${client.id}` : '/'}" class="enlace-secundario" data-testid="account-form-cancel-link">Cancelar</a>
    </section>

    <form method="post" action="${action}" class="tarjeta" data-testid="account-form">
      <label for="name">Empresa <span class="requerido">*</span></label>
      <input id="name" name="name" type="text" value="${escapeHtml(state.name)}" required
             ${isProspect ? 'readonly' : ''} data-testid="account-form-name-input" />
      ${fieldError(errors, 'name')}

      <label for="company">Razón social</label>
      <input id="company" name="company" type="text" value="${escapeHtml(state.company)}"
             ${isProspect ? 'readonly' : ''} data-testid="account-form-company-input" />

      <label for="email">Correo de contacto</label>
      <input id="email" name="email" type="email" value="${escapeHtml(state.email)}"
             data-testid="account-form-email-input" />
      ${fieldError(errors, 'email')}

      <label for="ownerEmail">Correo del responsable <span class="requerido">*</span></label>
      <input id="ownerEmail" name="ownerEmail" type="email" value="${escapeHtml(state.ownerEmail)}" required
             data-testid="account-form-owner-email-input" />
      ${fieldError(errors, 'ownerEmail')}

      <input type="hidden" name="_csrf" value="${escapeHtml(csrfToken)}" data-testid="account-form-csrf-input" />
      <button type="submit" class="boton" data-testid="account-form-submit-button">Crear cuenta</button>
    </form>`;

  return layout({
    title: heading,
    testId: 'account-form-page',
    content,
    signedIn: true,
  });
}

/**
 * The one-time password link, shown once right after it is generated (FR1.2).
 *
 * @param {{client: object, link: string, expiresAt: string}} page
 * @returns {string} the link page.
 */
function passwordLinkPage({ client, link, expiresAt }) {
  const content = `
    <section class="encabezado-seccion">
      <h1>Enlace de contraseña</h1>
      <a href="/clients/${client.id}" class="enlace-secundario" data-testid="password-link-back-link">Volver al cliente</a>
    </section>

    <section class="tarjeta" data-testid="password-link-section">
      <p>Entrega este enlace al responsable de <strong>${escapeHtml(client.name)}</strong>.
        Solo se puede usar una vez y vence el ${escapeHtml(formatDate(expiresAt))}.</p>
      <p class="ayuda">Cópialo ahora: no se vuelve a mostrar.</p>
      <p><code data-testid="password-link-value">${escapeHtml(link)}</code></p>
    </section>`;

  return layout({
    title: 'Enlace de contraseña',
    testId: 'password-link-page',
    content,
    signedIn: true,
  });
}

function accountDetails(account) {
  if (!account) {
    return `      <p class="vacio" data-testid="account-none">
        Este cliente todavía no tiene cuenta. Créala para que pueda entrar a su consola.
      </p>`;
  }

  return `      <dl data-testid="account-details">
        <dt>Responsable</dt><dd data-testid="account-email">${escapeHtml(account.email)}</dd>
        <dt>Contraseña</dt>
        <dd data-testid="account-password-state">${account.hasPassword ? 'Definida' : 'Pendiente (sin definir)'}</dd>
      </dl>`;
}

function passwordLinkState(account, passwordToken, csrfToken) {
  if (!account) return '';

  const state = passwordToken
    ? `<p class="ayuda" data-testid="password-link-state">Enlace vigente hasta el ${escapeHtml(formatDate(passwordToken.expiresAt))}.</p>`
    : `<p class="ayuda" data-testid="password-link-state">Sin enlace vigente. Emite uno nuevo si hace falta.</p>`;

  return `${state}
      <form method="post" action="/clients/${account.clientId}/password-link" class="en-linea"
            data-testid="password-link-form">
        <input type="hidden" name="_csrf" value="${escapeHtml(csrfToken)}" data-testid="password-link-csrf-input" />
        <button type="submit" class="boton-secundario" data-testid="password-link-issue-button">
          Emitir enlace de contraseña
        </button>
      </form>`;
}

/**
 * The account section of a client detail page (FR8.2).
 *
 * @param {{client: object, account: object|null, passwordToken: object|null,
 *   csrfToken?: string}} page
 * @returns {string} the section markup.
 */
function accountSection({ client, account, passwordToken = null, csrfToken = '' }) {
  const createLink = account
    ? ''
    : `<a class="boton" href="/clients/${client.id}/account" data-testid="account-create-link">Crear cuenta</a>`;

  return `
    <section class="tarjeta" data-testid="client-account-section">
      <h2>Cuenta del cliente</h2>
${accountDetails(account)}
      ${createLink}
${passwordLinkState(account, passwordToken, csrfToken)}
    </section>`;
}

/**
 * The API key section: the prefix of the live key, or the full key the one time
 * it is generated (FR7.2).
 *
 * @param {{client: object, apiKey: object|null, shownApiKey?: string,
 *   csrfToken?: string}} page
 * @returns {string} the section markup.
 */
function apiKeySection({ client, apiKey, shownApiKey = '', csrfToken = '' }) {
  const state = apiKey
    ? `<p class="ayuda" data-testid="api-key-state">Clave vigente: <code>${escapeHtml(apiKey.prefix)}…</code>
         (creada el ${escapeHtml(formatDate(apiKey.createdAt))}).</p>`
    : `<p class="ayuda" data-testid="api-key-state">Sin clave activa.</p>`;

  const revealed = shownApiKey
    ? `<p class="aviso" role="status" data-testid="api-key-reveal">
         Copia esta clave ahora, no se vuelve a mostrar: <code data-testid="api-key-value">${escapeHtml(shownApiKey)}</code>
       </p>`
    : '';

  return `
    <section class="tarjeta" data-testid="client-api-key-section">
      <h2>Clave de API</h2>
${state}
${revealed}
      <form method="post" action="/clients/${client.id}/api-key" class="en-linea" data-testid="api-key-form">
        <input type="hidden" name="_csrf" value="${escapeHtml(csrfToken)}" data-testid="api-key-csrf-input" />
        <button type="submit" class="boton-secundario" data-testid="api-key-rotate-button">
          ${apiKey ? 'Rotar clave' : 'Generar clave'}
        </button>
      </form>
    </section>`;
}

/**
 * The staff view of a company's entitlements, with the revoke action (FR3.3).
 *
 * @param {{client: object, products: Array<object>, csrfToken?: string}} page
 * @returns {string} the section markup.
 */
function entitlementsSection({ client, products = [], csrfToken = '' }) {
  if (!client.isClient) {
    return `
    <section class="tarjeta" data-testid="client-entitlements-section">
      <h2>Productos</h2>
      <p class="ayuda" data-testid="client-entitlements-none">
        Este cliente aún no tiene cuenta, así que no hay productos activados.
      </p>
    </section>`;
  }

  const rows = products
    .filter((product) => product.active)
    .map(
      (product) => `        <tr data-testid="staff-entitlement-row-${product.id}">
          <td>${escapeHtml(product.name)}</td>
          <td>
            <form method="post" action="/clients/${client.id}/entitlements/${product.id}/revoke" class="en-linea"
                  data-testid="staff-entitlement-revoke-form-${product.id}">
              <input type="hidden" name="_csrf" value="${escapeHtml(csrfToken)}"
                     data-testid="staff-entitlement-csrf-input-${product.id}" />
              <button type="submit" class="boton-peligro"
                      data-testid="staff-entitlement-revoke-button-${product.id}">Revocar</button>
            </form>
          </td>
        </tr>`,
    )
    .join('\n');

  const body =
    rows === ''
      ? `      <p class="vacio" data-testid="client-entitlements-empty">Este cliente no tiene productos activos.</p>`
      : `      <table class="tabla" data-testid="client-entitlements-table">
        <thead><tr><th>Producto</th><th>Acción</th></tr></thead>
        <tbody>
${rows}
        </tbody>
      </table>`;

  return `
    <section class="tarjeta" data-testid="client-entitlements-section">
      <h2>Productos activos</h2>
${body}
    </section>`;
}

module.exports = {
  accountPage,
  passwordLinkPage,
  accountSection,
  apiKeySection,
  entitlementsSection,
};
