'use strict';

/**
 * The six typed configuration parameters (FR4.1–FR4.4, constraint C8).
 *
 * The catalogue is data: key, Spanish label, type, platform default and the
 * rule that decides whether a submitted value is acceptable. Everything else —
 * the console form, the resolver, the API document — reads from it, so adding a
 * parameter is one entry plus a restart.
 */

const CONTROL_CHARACTERS = /[\u0000-\u001F\u007F]/;
const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;
const CURRENCIES = ['COP', 'USD', 'EUR', 'MXN'];

/** Where an effective value came from, in resolution order (constraint C2). */
const SOURCES = ['platform', 'client', 'draft'];

function reject(message) {
  return { isValid: false, value: null, error: message };
}

function accept(value) {
  return { isValid: true, value, error: '' };
}

const PARAMETERS = [
  {
    key: 'app_title',
    label: 'Título de la aplicación',
    type: 'text',
    defaultValue: 'Atlantis-Nexus',
    rule: '1 a 60 caracteres, sin caracteres de control',
    validate(raw) {
      const text = typeof raw === 'string' ? raw.trim() : '';
      if (text.length < 1 || text.length > 60) {
        return reject('El título debe tener entre 1 y 60 caracteres.');
      }
      if (CONTROL_CHARACTERS.test(text)) {
        return reject('El título no admite caracteres de control.');
      }
      return accept(text);
    },
  },
  {
    key: 'primary_color',
    label: 'Color primario',
    type: 'color',
    defaultValue: '#1F6FEB',
    rule: 'color hexadecimal #RRGGBB',
    validate(raw) {
      const text = typeof raw === 'string' ? raw.trim() : '';
      if (!HEX_COLOR.test(text)) {
        return reject('El color primario debe tener el formato #RRGGBB (ejemplo: #1F6FEB).');
      }
      return accept(text.toUpperCase());
    },
  },
  {
    key: 'accent_color',
    label: 'Color de acento',
    type: 'color',
    defaultValue: '#F59E0B',
    rule: 'color hexadecimal #RRGGBB',
    validate(raw) {
      const text = typeof raw === 'string' ? raw.trim() : '';
      if (!HEX_COLOR.test(text)) {
        return reject('El color de acento debe tener el formato #RRGGBB (ejemplo: #F59E0B).');
      }
      return accept(text.toUpperCase());
    },
  },
  {
    key: 'items_per_page',
    label: 'Registros por página',
    type: 'integer',
    defaultValue: 20,
    rule: 'número entero entre 5 y 100',
    validate(raw) {
      const text = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.trim() : '';
      if (!/^-?\d+$/.test(text)) {
        return reject('Los registros por página deben ser un número entero entre 5 y 100.');
      }
      const value = Number.parseInt(text, 10);
      if (value < 5 || value > 100) {
        return reject('Los registros por página deben estar entre 5 y 100.');
      }
      return accept(value);
    },
  },
  {
    key: 'default_currency',
    label: 'Moneda por defecto',
    type: 'enum',
    defaultValue: 'COP',
    rule: 'uno de COP, USD, EUR, MXN',
    options: CURRENCIES,
    validate(raw) {
      const text = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
      if (!CURRENCIES.includes(text)) {
        return reject('La moneda debe ser una de: COP, USD, EUR, MXN.');
      }
      return accept(text);
    },
  },
  {
    key: 'show_advanced_options',
    label: 'Mostrar opciones avanzadas',
    type: 'boolean',
    defaultValue: false,
    rule: 'true o false',
    validate(raw) {
      if (raw === true || raw === 'true') return accept(true);
      if (raw === false || raw === 'false') return accept(false);
      return reject('El interruptor debe ser true o false.');
    },
  },
];

const PARAMETER_KEYS = PARAMETERS.map((parameter) => parameter.key);

function definitionOf(key) {
  return PARAMETERS.find((parameter) => parameter.key === key) ?? null;
}

/**
 * Validate one submitted value against its parameter rule (FR4.2).
 *
 * @param {string} key parameter key.
 * @param {unknown} raw the value as it arrived from the boundary.
 * @returns {{isValid: boolean, value: unknown, error: string}} the typed value
 *   or a Spanish message naming the parameter and its rule.
 */
function validateParameter(key, raw) {
  const definition = definitionOf(key);
  if (!definition) return reject(`El parámetro «${key}» no existe.`);
  return definition.validate(raw);
}

/** The platform defaults, typed (FR4.1). */
function defaults() {
  return Object.fromEntries(PARAMETERS.map((parameter) => [parameter.key, parameter.defaultValue]));
}

/** Store a typed value in a TEXT column. */
function serializeValue(key, value) {
  const definition = definitionOf(key);
  if (!definition) return null;
  if (definition.type === 'boolean') return value === true || value === 'true' ? 'true' : 'false';
  return String(value);
}

/** Read a stored value back as its declared type; null when it is unusable. */
function parseStored(key, raw) {
  if (raw === null || raw === undefined) return null;
  const result = validateParameter(key, raw);
  return result.isValid ? result.value : null;
}

/** A stored layer (`{param_key, value}` rows or a key→value object) as typed values. */
function typedLayer(rows = {}) {
  const entries = Array.isArray(rows)
    ? rows.map((row) => [row.param_key ?? row.key, row.value])
    : Object.entries(rows);
  const typed = {};
  for (const [key, raw] of entries) {
    const value = parseStored(key, raw);
    if (value !== null) typed[key] = value;
  }
  return typed;
}

/**
 * Resolve every parameter through an ordered list of layers (constraint C2):
 * platform default, then client override, then — for a preview only — the
 * draft. A later layer wins; the source names the layer that supplied the value.
 *
 * @param {object|Array<object>} [overrides] the published client layer.
 * @param {object|Array<object>|null} [draft] the unpublished layer, or null.
 * @returns {Record<string, {key: string, value: unknown, source: string}>}
 */
function resolveEffective(overrides = {}, draft = null) {
  const layers = [
    { source: 'platform', values: defaults() },
    { source: 'client', values: typedLayer(overrides) },
  ];
  if (draft !== null && draft !== undefined) {
    layers.push({ source: 'draft', values: typedLayer(draft) });
  }

  const resolved = {};
  for (const key of PARAMETER_KEYS) {
    resolved[key] = { key, value: null, source: 'platform' };
    for (const layer of layers) {
      if (!Object.hasOwn(layer.values, key)) continue;
      resolved[key] = { key, value: layer.values[key], source: layer.source };
    }
  }
  return resolved;
}

/** The effective values without their source, for a JSON document (FR7.1). */
function effectiveValues(overrides = {}, draft = null) {
  const resolved = resolveEffective(overrides, draft);
  return Object.fromEntries(PARAMETER_KEYS.map((key) => [key, resolved[key].value]));
}

module.exports = {
  PARAMETERS,
  PARAMETER_KEYS,
  SOURCES,
  CURRENCIES,
  definitionOf,
  validateParameter,
  defaults,
  serializeValue,
  parseStored,
  resolveEffective,
  effectiveValues,
};
