'use strict';

/**
 * Business logic: the six typed parameters, their rules and the layered
 * resolver (FR4.1–FR4.4).
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  PARAMETERS,
  PARAMETER_KEYS,
  validateParameter,
  defaults,
  resolveEffective,
  effectiveValues,
  serializeValue,
} = require('../src/domain/parameters');

test('defines exactly the six documented parameters with their platform defaults (FR4.1)', () => {
  assert.deepEqual(PARAMETER_KEYS, [
    'app_title',
    'primary_color',
    'accent_color',
    'items_per_page',
    'default_currency',
    'show_advanced_options',
  ]);
  assert.deepEqual(defaults(), {
    app_title: 'Atlantis-Nexus',
    primary_color: '#1F6FEB',
    accent_color: '#F59E0B',
    items_per_page: 20,
    default_currency: 'COP',
    show_advanced_options: false,
  });
  for (const parameter of PARAMETERS) {
    assert.ok(parameter.label.length > 0);
    assert.ok(parameter.rule.length > 0);
    assert.equal(validateParameter(parameter.key, parameter.defaultValue).isValid, true);
  }
});

test('accepts and rejects a value of each declared type (FR4.2)', () => {
  assert.equal(validateParameter('app_title', 'Mi consola').value, 'Mi consola');
  assert.equal(validateParameter('app_title', '   ').isValid, false);
  assert.equal(validateParameter('app_title', 'x'.repeat(61)).isValid, false);
  assert.equal(validateParameter('app_title', 'Titulo\u0007').isValid, false);
  assert.match(validateParameter('app_title', '').error, /título/i);

  assert.equal(validateParameter('primary_color', '#ff0000').value, '#FF0000');
  assert.equal(validateParameter('primary_color', 'blue').isValid, false);
  assert.match(validateParameter('primary_color', 'blue').error, /#RRGGBB/);

  assert.equal(validateParameter('accent_color', '#0A0B0C').value, '#0A0B0C');
  assert.equal(validateParameter('accent_color', '#12345').isValid, false);

  assert.equal(validateParameter('items_per_page', '50').value, 50);
  assert.equal(validateParameter('items_per_page', '4').isValid, false);
  assert.match(validateParameter('items_per_page', '4').error, /5 y 100/);
  assert.equal(validateParameter('items_per_page', '101').isValid, false);
  assert.equal(validateParameter('items_per_page', '20,5').isValid, false);

  assert.equal(validateParameter('default_currency', 'usd').value, 'USD');
  assert.equal(validateParameter('default_currency', 'GBP').isValid, false);
  assert.match(validateParameter('default_currency', 'GBP').error, /COP/);

  assert.equal(validateParameter('show_advanced_options', 'true').value, true);
  assert.equal(validateParameter('show_advanced_options', 'false').value, false);
  assert.equal(validateParameter('show_advanced_options', 'si').isValid, false);
});

test('rejects an unknown parameter key instead of storing it (FR4.2)', () => {
  const rejected = validateParameter('parametro_inventado', 'x');
  assert.equal(rejected.isValid, false);
  assert.match(rejected.error, /no existe/);
});

test('names the source of every effective value and prefers the client layer (FR4.3, FR4.4)', () => {
  const resolved = resolveEffective({ primary_color: '#FF0000' });

  assert.equal(resolved.primary_color.value, '#FF0000');
  assert.equal(resolved.primary_color.source, 'client');
  for (const key of PARAMETER_KEYS.filter((parameterKey) => parameterKey !== 'primary_color')) {
    assert.equal(resolved[key].source, 'platform');
    assert.equal(resolved[key].value, defaults()[key]);
  }

  assert.equal(resolveEffective({}).app_title.source, 'platform');
  assert.equal(resolveEffective({ items_per_page: '50' }).items_per_page.value, 50);
});

test('ignores an unusable stored value rather than serving it (FR4.3)', () => {
  const resolved = resolveEffective({ primary_color: 'azul', items_per_page: '999' });
  assert.equal(resolved.primary_color.value, defaults().primary_color);
  assert.equal(resolved.primary_color.source, 'platform');
  assert.equal(resolved.items_per_page.value, defaults().items_per_page);
});

test('keeps the draft in its own layer, visible only to a preview (FR5.1, FR5.2, FR6.1)', () => {
  const overrides = { primary_color: '#00FF00' };
  const draft = { primary_color: '#FF0000', app_title: 'Borrador' };

  assert.deepEqual(effectiveValues(overrides), {
    ...defaults(),
    primary_color: '#00FF00',
  });

  const preview = resolveEffective(overrides, draft);
  assert.equal(preview.primary_color.value, '#FF0000');
  assert.equal(preview.primary_color.source, 'draft');
  assert.equal(preview.app_title.value, 'Borrador');
  assert.equal(preview.app_title.source, 'draft');
  assert.equal(preview.accent_color.source, 'platform');
});

test('stores a typed value in a shape every layer reads back (FR6.2)', () => {
  assert.equal(serializeValue('items_per_page', 20), '20');
  assert.equal(serializeValue('show_advanced_options', false), 'false');
  assert.equal(serializeValue('show_advanced_options', true), 'true');
  assert.equal(resolveEffective({ show_advanced_options: 'false' }).show_advanced_options.value, false);
  assert.equal(resolveEffective({ show_advanced_options: 'true' }).show_advanced_options.value, true);
});
