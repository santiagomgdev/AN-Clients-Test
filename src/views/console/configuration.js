'use strict';

/**
 * Configuration page: one field per typed parameter, the effective value, the
 * layer it came from, the per-field error and a reset action for an overridden
 * parameter (FR4.2–FR4.4, FR6.1).
 */

const { escapeHtml } = require('../layout');
const { PARAMETERS, parseStored } = require('../../domain/parameters');
const { consoleLayout } = require('./layout');

const SOURCE_LABELS = {
  platform: 'Predeterminado de plataforma',
  client: 'Cliente',
  draft: 'Borrador',
};

/** The Spanish form control for one parameter type. */
function control(parameter, value) {
  const testId = `config-input-${parameter.key}`;

  if (parameter.type === 'enum') {
    const options = parameter.options
      .map(
        (option) =>
          `<option value="${option}"${option === value ? ' selected' : ''}>${escapeHtml(option)}</option>`,
      )
      .join('');
    return `<select id="${parameter.key}" name="${parameter.key}" data-testid="${testId}">${options}</select>`;
  }

  if (parameter.type === 'boolean') {
    const selected = value === true ? 'true' : 'false';
    return `<select id="${parameter.key}" name="${parameter.key}" data-testid="${testId}">
        <option value="true"${selected === 'true' ? ' selected' : ''}>Sí</option>
        <option value="false"${selected === 'false' ? ' selected' : ''}>No</option>
      </select>`;
  }

  if (parameter.type === 'integer') {
    return `<input id="${parameter.key}" name="${parameter.key}" type="number" min="5" max="100"
                   value="${escapeHtml(value)}" data-testid="${testId}" />`;
  }

  if (parameter.type === 'color') {
    return `<input id="${parameter.key}" name="${parameter.key}" type="color"
                   value="${escapeHtml(value)}" data-testid="${testId}" />`;
  }

  return `<input id="${parameter.key}" name="${parameter.key}" type="text" maxlength="60"
                 value="${escapeHtml(value)}" data-testid="${testId}" />`;
}

function displayValue(parameter, value) {
  if (parameter.type === 'boolean') return value === true ? 'Sí' : 'No';
  return escapeHtml(value);
}

function resetAction(parameter, csrfToken) {
  return `        <form method="post" action="/consola/configuracion/reiniciar" class="en-linea"
                    data-testid="config-reset-form-${parameter.key}">
          <input type="hidden" name="key" value="${parameter.key}" />
          <input type="hidden" name="_csrf" value="${escapeHtml(csrfToken)}"
                 data-testid="config-reset-csrf-${parameter.key}" />
          <button type="submit" class="boton-secundario"
                  data-testid="config-reset-button-${parameter.key}">Restablecer</button>
        </form>`;
}

function field(parameter, { resolved, draft, errors, csrfToken }) {
  const effective = resolved[parameter.key];
  const draftValue = Object.hasOwn(draft, parameter.key)
    ? parseStored(parameter.key, draft[parameter.key])
    : null;
  const shown = draftValue ?? effective.value;
  const error = errors[parameter.key] ?? '';

  return `      <div class="campo" data-testid="config-field-${parameter.key}">
        <label for="${parameter.key}">${escapeHtml(parameter.label)}</label>
        <p class="ayuda" data-testid="config-rule-${parameter.key}">${escapeHtml(parameter.rule)}</p>
        ${control(parameter, shown)}
        <p class="ayuda">
          Valor vigente: <span data-testid="config-effective-${parameter.key}">${displayValue(parameter, effective.value)}</span>
          · Origen: <span data-testid="config-source-${parameter.key}">${escapeHtml(SOURCE_LABELS[effective.source])}</span>
          ${draftValue === null ? '' : `<span data-testid="config-draft-${parameter.key}"> · Borrador: ${displayValue(parameter, draftValue)}</span>`}
        </p>
        ${error ? `<p class="error" role="alert" data-testid="config-error-${parameter.key}">${escapeHtml(error)}</p>` : ''}
${effective.source === 'client' ? resetAction(parameter, csrfToken) : ''}
      </div>`;
}

/**
 * @param {{company: string, resolved: object, draft?: object, errors?: object,
 *   theme: object, csrfToken: string, flash?: string}} page
 * @returns {string} the configuration page.
 */
function configurationPage({ company, resolved, draft = {}, errors = {}, theme, csrfToken, flash = '' }) {
  const fields = PARAMETERS.map((parameter) =>
    field(parameter, { resolved, draft, errors, csrfToken }),
  ).join('\n');

  const content = `
    <section class="encabezado-seccion">
      <h1>Configuración</h1>
      <p class="ayuda">Los cambios se guardan como borrador. Nada cambia para los consumidores hasta que publiques.</p>
      <div class="acciones">
        <a class="boton-secundario" href="/consola/vista-previa" data-testid="config-preview-link">Vista previa</a>
        <a class="enlace-secundario" href="/consola/revisiones" data-testid="config-revisions-link">Ver cambios publicados</a>
      </div>
    </section>

    <form method="post" action="/consola/configuracion" class="tarjeta" data-testid="config-form">
${fields}
      <input type="hidden" name="_csrf" value="${escapeHtml(csrfToken)}" data-testid="config-csrf-input" />
      <button type="submit" class="boton boton-consola" data-testid="config-save-button">Guardar borrador</button>
    </form>

    <form method="post" action="/consola/publicar" class="tarjeta" data-testid="config-publish-form">
      <h2>Publicar</h2>
      <p class="ayuda">Publicar crea una revisión numerada con los seis valores vigentes.</p>
      <input type="hidden" name="_csrf" value="${escapeHtml(csrfToken)}" data-testid="config-publish-csrf-input" />
      <button type="submit" class="boton boton-consola" data-testid="config-publish-button">Publicar configuración</button>
    </form>`;

  return consoleLayout({
    title: 'Configuración',
    testId: 'console-configuration-page',
    content,
    theme,
    csrfToken,
    flash,
    company,
  });
}

module.exports = { configurationPage, SOURCE_LABELS };
