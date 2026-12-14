'use strict';

/**
 * Environment configuration (NFR1, NFR7): the Secure cookie flag is opt-in.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { readConfig } = require('../src/server');

test('keeps the session cookies non-Secure by default (local http)', () => {
  const config = readConfig({});
  assert.equal(config.secureCookies, false);
});

test('turns the Secure attribute on for truthy flags (NFR1)', () => {
  for (const value of ['true', 'TRUE', '1', 'yes', 'on']) {
    assert.equal(readConfig({ SECURE_COOKIES: value }).secureCookies, true, value);
  }
});

test('keeps the Secure attribute off for false or unknown values', () => {
  for (const value of ['false', '0', 'no', '', 'quizás']) {
    assert.equal(readConfig({ SECURE_COOKIES: value }).secureCookies, false, value);
  }
});

test('reads the other documented variables with their defaults', () => {
  const config = readConfig({ PORT: '4321', ADMIN_USER: 'staff', DB_PATH: './x.db' });
  assert.equal(config.port, 4321);
  assert.equal(config.adminUser, 'staff');
  assert.equal(config.dbPath, './x.db');
  assert.equal(readConfig({}).adminUser, 'admin');
});
