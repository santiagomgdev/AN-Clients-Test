'use strict';

/**
 * Validation at the trust boundary: the create/edit forms (FR3.2, FR6.2, FR6.3).
 *
 * Returns field-level Spanish messages so the form can show each error beside
 * the field that caused it, together with the normalised values to persist.
 */

const { STATUSES } = require('../repositories/clients');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const MESSAGES = {
  nameRequired: 'El nombre es obligatorio.',
  emailRequired: 'El correo es obligatorio.',
  emailInvalid: 'El correo no tiene un formato válido (ejemplo: nombre@empresa.com).',
};

function asText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/** Checkbox groups arrive as one string or an array; keep only integers. */
function asServiceIds(value) {
  const raw = Array.isArray(value) ? value : value === undefined ? [] : [value];
  return raw.map((item) => Number.parseInt(item, 10)).filter((id) => Number.isInteger(id));
}

/**
 * Validate one client form submission.
 *
 * @param {object} input raw body fields (`name`, `company`, `email`, `phone`,
 *   `status`, `notes`, `serviceIds`).
 * @returns {{values: object, errors: object, isValid: boolean}}
 */
function validateClient(input = {}) {
  const name = asText(input.name);
  const email = asText(input.email);
  const status = asText(input.status);
  const errors = {};

  if (name === '') errors.name = MESSAGES.nameRequired;
  if (email === '') errors.email = MESSAGES.emailRequired;
  else if (!EMAIL_PATTERN.test(email)) errors.email = MESSAGES.emailInvalid;

  return {
    values: {
      name,
      company: asText(input.company),
      email,
      phone: asText(input.phone),
      status: STATUSES.includes(status) ? status : 'lead',
      notes: typeof input.notes === 'string' ? input.notes : '',
      serviceIds: asServiceIds(input.serviceIds),
    },
    errors,
    isValid: Object.keys(errors).length === 0,
  };
}

module.exports = { validateClient, MESSAGES, EMAIL_PATTERN };
