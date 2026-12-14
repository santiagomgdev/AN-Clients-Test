# Unit Test Instructions — Atlantis-Nexus Client Console

Stage-level implementation (zero-Unit express workflow): the "unit" is the whole
increment, so one command runs everything.

## Test framework

- **Runner**: Node's built-in `node:test` with `node:assert/strict` — no dependency, no
  build step, no configuration file (NFR4).
- **Entry point**: `test/index.js` `require`s every suite. **A new suite that is not
  registered there never runs** — the reverse engineering scan recorded this as a trap
  (manual test discovery), so every step that adds a suite edits `test/index.js` in the
  same step.
- **Existing suites that must stay green** (NFR8): `db`, `clients-repository`,
  `validation`, `session`, `routes`, `views` — 28 tests.
- **New suites**: `migrations`, `accounts-repository`, `configuration-repository`,
  `parameters`, `auth-domain`, `client-routes`, `api-config`, `staff-routes`,
  `console-views`.

## Exact command

Run from the workspace root, exactly as written:

```
node --test test/
```

`npm test` is the same command.

## Test data management

- Every database-touching test opens its own SQLite file in a fresh temporary directory
  (reuse `test/helpers.js` → `makeTempDir` / `removeTempDir`) and removes it in
  `afterEach`; nothing writes to `./data/clients.db`.
- Fixtures come from the repository's own shapes via `makeClient(overrides)` and a new
  `makeCompanyAccount(overrides)` helper; no raw JSON literals.
- The migration-preservation test (FR9.2) builds a database with **migration 1 only**,
  inserts clients, services and interests, then runs the current migrations over it and
  asserts every row survives. It never copies `./data/clients.db`.
- Sessions are produced by signing a cookie directly (`signSession`) with the test's own
  secret, for both the staff and the client kind; the FR1.3 throttle test's hash is
  generated with `bcryptjs` at setup.
- Route tests start the app with `listen(0)` on an ephemeral port and close it in
  `afterEach`.

## Mocking / stubbing guidance

- No mocking framework. The only external boundary is the filesystem (SQLite), redirected
  with `DB_PATH`, so tests exercise real SQL and real migrations.
- Cookie expiry and token expiry are tested by passing explicit `expiresAt` values rather
  than faking the clock; the throttle window is tested by injecting its clock.

## Expected coverage targets

- Strategy: **Minimal** — one verifiable test per requirement group (FR1–FR9) plus a
  happy-path test per layer (migrations, repository, domain, routes, views): about 40 new
  tests, all unit or in-process HTTP.
- NFR8 regression floor: the existing 28 tests stay green; a failure in them is a
  regression, not a flaky test.
- No line-coverage floor applies to the express scope, so no coverage command is recorded
  and no threshold is configured. Build and Test runs the command above on the assembled
  project.
- NFR5's latency targets are measured in Build and Test, not here: the correct behaviour
  under 1,000 companies is not a unit assertion.

## Style rules applied by these tests

- Arrange-Act-Assert, one behaviour per test, no test that passes regardless of the
  implementation.
- Each test names the requirement it protects, e.g.
  `consumes a one-time password token only once (FR1.2)`.
- A test that asserts a rejection also asserts that nothing was written.
