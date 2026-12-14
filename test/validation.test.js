'use strict';

/**
 * Business logic: form validation (FR3.2, FR6.2, FR6.3).
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { validateClient, MESSAGES } = require('../src/domain/validation');
const { makeClient } = require('./helpers');

test('accepts a complete client and normalises the status (FR3.2, FR6.2)', () => {
  const result = validateClient({
    ...makeClient({ email: '  contacto@acme.test ', status: 'contacted' }),
    serviceIds: ['3', '1'],
  });

  assert.equal(result.isValid, true);
  assert.deepEqual(result.errors, {});
  assert.equal(result.values.email, 'contacto@acme.test');
  assert.equal(result.values.status, 'contacted');
  assert.deepEqual(result.values.serviceIds, [3, 1]);
});

test('rejects a client without a name and names the field (FR3.2)', () => {
  const result = validateClient(makeClient({ name: '   ' }));

  assert.equal(result.isValid, false);
  assert.equal(result.errors.name, MESSAGES.nameRequired);
  assert.equal(result.errors.email, undefined);
});

test('rejects a missing or malformed email (FR3.2)', () => {
  const missing = validateClient(makeClient({ email: '' }));
  assert.equal(missing.isValid, false);
  assert.equal(missing.errors.email, MESSAGES.emailRequired);

  const malformed = validateClient(makeClient({ email: 'not-an-email' }));
  assert.equal(malformed.isValid, false);
  assert.equal(malformed.errors.email, MESSAGES.emailInvalid);
});

test('defaults an unknown or absent status to lead and keeps notes as typed (FR6.2, FR6.3)', () => {
  const result = validateClient(makeClient({ status: '', notes: 'Primera línea\nSegunda línea' }));

  assert.equal(result.isValid, true);
  assert.equal(result.values.status, 'lead');
  assert.equal(result.values.notes, 'Primera línea\nSegunda línea');

  const unknown = validateClient(makeClient({ status: 'inventado' }));
  assert.equal(unknown.values.status, 'lead');
});
