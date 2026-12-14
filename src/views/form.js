'use strict';

/**
 * Create and edit form (FR3, FR4, FR6, FR7).
 */

const { layout, escapeHtml, STATUS_OPTIONS } = require('./layout');

function fieldError(errors, field) {
  return errors[field]
    ? `<p class="error" role="alert" data-testid="client-form-error-${field}">${escapeHtml(errors[field])}</p>`
    : '';
}

function statusOptions(selected) {
  const value = selected === '' ? 'lead' : selected;
  return STATUS_OPTIONS.map(
    (option) =>
      `            <option value="${option.value}"${option.value === value ? ' selected' : ''}>${escapeHtml(option.label)}</option>`,
  ).join('\n');
}

function serviceCheckboxes(services, selectedIds) {
  if (services.length === 0) {
    return '        <p class="ayuda">El catálogo de servicios está vacío.</p>';
  }

  return services
    .map((service) => {
      const checked = selectedIds.includes(service.id) ? ' checked' : '';
      return `          <label class="opcion" for="service-${service.id}">
            <input id="service-${service.id}" name="serviceIds" type="checkbox" value="${service.id}"${checked}
                   data-testid="client-form-service-checkbox-${service.id}" />
            ${escapeHtml(service.name)}
          </label>`;
    })
    .join('\n');
}

/**
 * @param {{mode: 'create'|'edit', client: object, services: Array<object>,
 *   errors?: object, csrfToken?: string}} page
 * @returns {string} the create or edit form.
 */
function formPage({ mode, client, services, errors = {}, csrfToken = '' }) {
  const isEdit = mode === 'edit';
  const action = isEdit ? `/clients/${client.id}` : '/clients';
  const heading = isEdit ? 'Editar cliente' : 'Nuevo cliente';
  const submitLabel = isEdit ? 'Guardar cambios' : 'Crear cliente';
  const selectedIds = Array.isArray(client.serviceIds) ? client.serviceIds : [];

  const content = `
    <section class="encabezado-seccion">
      <h1>${heading}</h1>
      <a href="${isEdit ? `/clients/${client.id}` : '/'}" class="enlace-secundario" data-testid="client-form-cancel-link">Cancelar</a>
    </section>

    <form method="post" action="${action}" class="tarjeta" data-testid="client-form">
      <label for="name">Nombre <span class="requerido">*</span></label>
      <input id="name" name="name" type="text" value="${escapeHtml(client.name)}" required
             data-testid="client-form-name-input" />
      ${fieldError(errors, 'name')}

      <label for="company">Empresa</label>
      <input id="company" name="company" type="text" value="${escapeHtml(client.company)}"
             data-testid="client-form-company-input" />

      <label for="email">Correo <span class="requerido">*</span></label>
      <input id="email" name="email" type="email" value="${escapeHtml(client.email)}" required
             data-testid="client-form-email-input" />
      ${fieldError(errors, 'email')}

      <label for="phone">Teléfono</label>
      <input id="phone" name="phone" type="text" value="${escapeHtml(client.phone)}"
             data-testid="client-form-phone-input" />

      <label for="status">Estado</label>
      <select id="status" name="status" data-testid="client-form-status-select">
${statusOptions(client.status ?? '')}
      </select>
      ${fieldError(errors, 'status')}

      <label for="notes">Notas</label>
      <textarea id="notes" name="notes" rows="4" data-testid="client-form-notes-textarea">${escapeHtml(client.notes)}</textarea>

      <fieldset class="grupo-servicios">
        <legend>Servicios de interés</legend>
${serviceCheckboxes(services, selectedIds)}
      </fieldset>

      <button type="submit" class="boton" data-testid="client-form-submit-button">${submitLabel}</button>
      <input type="hidden" name="_csrf" value="${escapeHtml(csrfToken)}" data-testid="client-form-csrf-input" />
    </form>`;

  return layout({
    title: heading,
    testId: 'client-form-page',
    content,
    signedIn: true,
    csrfToken,
  });
}

module.exports = { formPage };
