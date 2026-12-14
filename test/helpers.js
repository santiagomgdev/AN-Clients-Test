'use strict';

/**
 * Shared helpers for the panel's test suite: disposable directories and
 * fixture factories built from the shapes the repository itself accepts.
 */

const fs = require('node:fs');
const path = require('node:path');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const TEMP_ROOT = path.join(PROJECT_ROOT, 'test', '.tmp');

/** Create a unique, disposable directory for one test (inside the project). */
function makeTempDir(prefix = 'case-') {
  fs.mkdirSync(TEMP_ROOT, { recursive: true });
  return fs.mkdtempSync(path.join(TEMP_ROOT, prefix));
}

/** Remove a directory created by {@link makeTempDir}, ignoring a missing one. */
function removeTempDir(directory) {
  fs.rmSync(directory, { recursive: true, force: true });
}

/**
 * Build a client payload: a valid prospect whose single changed field is the
 * one a test is about.
 */
function makeClient(overrides = {}) {
  return {
    name: 'Acme',
    company: 'Acme S.A.S.',
    email: 'contacto@acme.test',
    phone: '+57 300 000 0000',
    status: 'lead',
    notes: '',
    ...overrides,
  };
}

/**
 * Build a client-company account payload: a valid company whose owner differs
 * only where a test changes it (FR1.1).
 */
function makeCompanyAccount(overrides = {}) {
  return {
    name: 'Acme',
    company: 'Acme S.A.S.',
    email: 'contacto@acme.test',
    ownerEmail: 'duena@acme.test',
    ...overrides,
  };
}

module.exports = { makeTempDir, removeTempDir, makeClient, makeCompanyAccount };
