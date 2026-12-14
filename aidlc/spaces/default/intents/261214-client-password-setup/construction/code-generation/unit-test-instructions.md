# Unit Test Instructions — Client Password Setup Fix

Stage-level implementation (zero-Unit bugfix workflow): one unit, one command.

## Test framework

- **Runner**: Node's built-in `node:test` with `node:assert/strict`; no dependency, no
  build step (NFR2).
- **Entry point**: `test/index.js` `require`s every suite, and `node --test test/` resolves
  to that file. **The new suite `test/password-setup.test.js` must be registered there in
  the same step that writes it** — an unregistered suite never runs and the command still
  reports green. This is the second review finding (R-02) and the reason this defect
  escaped the previous suite.
- **Existing suites that must stay green** (bugfix floor, FR2.4): `db`, `migrations`,
  `clients-repository`, `accounts-repository`, `configuration-repository`, `validation`,
  `parameters`, `session`, `auth-domain`, `routes`, `client-routes`, `staff-routes`,
  `api-config`, `views`, `console-views` — 86 tests.

## Exact command

Run from the workspace root, exactly as written:

```
node --test test/
```

`npm test` is the same command. The new suite must appear in the command's own output —
checking that it ran is part of FR2.4, not an assumption.

## Test data management

- Each test opens its own SQLite file in a fresh temporary directory via
  `test/helpers.js` → `makeTempDir` / `removeTempDir`; nothing touches `./data/clients.db`.
- A company, its owner and a one-time token come from the real repository functions
  (`accounts.createClientAccount`, `accounts.issuePasswordToken`), so the fixture has the
  shape the application really produces.
- **The CSRF token is never fabricated by a helper for this path.** `test/http-helpers.js`
  appends `_csrf` to every POST it sends, which is exactly what hid the missing field; the
  new suite reads the token out of the rendered page HTML with a small regex on
  `name="_csrf" value="..."`. A helper may be used for everything else.
- The expired-token case (FR1.5) writes a token row with a past `expires_at` directly,
  since expiry cannot be waited out.

## Mocking / stubbing guidance

- No mocking framework. The only boundary is the filesystem (SQLite) and the HTTP server,
  both real: `createApp` listens on `listen(0)` and the tests use `fetch` against it.
- Sessions are signed with the test's own `SESSION_SECRET`; the password page needs none,
  which is the whole point of the bug.

## Expected coverage targets

- Strategy: **Minimal** with the **bugfix scope floor** — a targeted regression for the
  specific defect at the narrowest level that reproduces it: 7 tests in
  `test/password-setup.test.js` (one per numbered item in plan Step 4), covering FR1.1–FR1.5,
  FR2.1–FR2.3 and NFR1.
- No line-coverage floor applies to this scope; no coverage command is configured.
- The existing 86 tests stay green (FR2.4).
