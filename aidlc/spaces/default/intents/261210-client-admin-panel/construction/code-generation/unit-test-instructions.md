# Unit Test Instructions — Client Administration Panel

Stage-level implementation (zero-Unit express workflow): the "unit" is the whole panel,
so the command below runs every test this stage writes and nothing else.

## Test framework

- **Runner**: Node's built-in `node:test` with `node:assert/strict` — no dependency, no
  build step, no configuration file (NFR1, NFR4).
- **Why**: the contract puts a runnable command before the first executable test, and
  the panel must start from source with `npm install && npm start` and nothing else.
- **Test files**: `test/db.test.js`, `test/clients-repository.test.js`,
  `test/validation.test.js`, `test/session.test.js`, `test/routes.test.js`,
  `test/views.test.js` — adjacent to the layers they cover, in one `test/` folder.

## Exact command

Run from the workspace root, exactly as written:

```
node --test test/
```

`npm test` is an alias for the same command (`package.json` → `"test": "node --test test/"`).

## Test data management

- Every database-touching test opens its own SQLite file under a fresh temporary
  directory created by the test and removed in `afterEach`; no test writes to
  `./data/clients.db`.
- Route tests start `createApp` on an ephemeral port with `listen(0)`, take the assigned
  port from `server.address()`, and close the server in `afterEach`.
- Fixtures are built from the repository's own shapes by small factory helpers in
  `test/helpers.js` (`makeClient(overrides)`), never from raw JSON literals.
- Sessions in route tests are produced by signing a cookie with the test's own
  `SESSION_SECRET`, so no test needs to type a password except the FR1.2 login test,
  which hashes its known password with `bcryptjs` at setup time.

## Mocking / stubbing guidance

- No mocking framework. The only external boundary is the filesystem (SQLite file) and it
  is redirected with `DB_PATH`, so tests exercise real SQL rather than a stubbed
  repository.
- `Date.now()` sensitive behaviour (cookie expiry) is tested by passing an explicit
  expiry into `signSession` rather than by faking the clock.

## Expected coverage targets

- Strategy: **Minimal** — one verifiable test per requirement group (FR1–FR9), plus at
  least one happy-path test per layer (database, repository, domain, routes, views):
  about 16 tests total, all unit-level.
- No line-coverage floor applies to this scope (express adds no floor beyond the selected
  strategy), so no coverage command is recorded here and no threshold is configured that
  a later stage would have to satisfy. Build and Test runs the command above on the
  assembled project.
- `express` scope floor: the existing suite (there is none before this work) must remain
  green after the build.

## Style rules applied by these tests

- Arrange-Act-Assert, one behaviour per test, no test that passes regardless of the
  implementation.
- Test names say the requirement they protect, e.g. `rejects a duplicate email (FR3.3)`.
