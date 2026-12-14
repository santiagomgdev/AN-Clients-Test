'use strict';

/**
 * Test entry point for `node --test test/`.
 *
 * On current Node releases the `--test` argument is resolved as a module path,
 * so a bare directory argument only works when that directory exposes an entry
 * file. This module is that entry: it loads every suite below so the recorded
 * command (`node --test test/`) runs the whole panel test set.
 *
 * Add the `require` for a suite here when the suite is added.
 */
require('./db.test.js');
require('./migrations.test.js');
require('./clients-repository.test.js');
require('./accounts-repository.test.js');
require('./configuration-repository.test.js');
require('./validation.test.js');
require('./parameters.test.js');
require('./session.test.js');
require('./auth-domain.test.js');
require('./routes.test.js');
require('./client-routes.test.js');
require('./staff-routes.test.js');
require('./api-config.test.js');
require('./views.test.js');
require('./console-views.test.js');
require('./password-setup.test.js');
require('./server-config.test.js');
