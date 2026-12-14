# Code Summary — Client Password Setup Fix

**Stage**: code-generation · **Intent**: `client-password-setup` · **Scope**: bugfix · **Testing Contract**: `test-after`, Minimal strategy, bugfix scope floor

## Root cause

`setPasswordPage()` (`src/views/console/setPassword.js`) rendered the one-time password form
with no `_csrf` hidden field, while `requireCsrf` (`src/app.js:40-47`, `src/domain/csrf.js`)
runs in front of every router. Every `POST /consola/clave/:token` was refused with 403
before the route ran, so the password was never stored. `test/http-helpers.js` appends
`_csrf` to every POST it sends, which is why `test/staff-routes.test.js` passed while the
rendered form could never succeed.

## Fix

- `src/views/console/setPassword.js`
  - `setPasswordPage({ token, email, error, csrfToken = '', formEnabled = true })` gains
    `csrfToken` and renders
    `<input type="hidden" name="_csrf" value="${escapeHtml(csrfToken)}" data-testid="set-password-csrf-input" />`
    as the first field of the form (FR1.1).
  - `formEnabled = false` (FR1.5) renders only the heading and the message: no `<form>`, no
    password inputs and no token field.
- `src/routes/auth.js`
  - `GET /consola/clave/:token` (valid link) passes `csrfToken: csrfToken(req)` where
    `csrfToken(req)` is the existing local wrapper around `tokenForRequest(req, config.sessionSecret)`.
  - The two 400 validation re-renders (short password, mismatched confirmation) pass the
    same `csrfToken(req)` so the corrected submission succeeds from the error page (FR1.4).
  - All three invalid-link renders (GET not found, POST not found, POST lost the
    single-use race on consume) pass `formEnabled: false` with `INVALID_LINK`, keeping
    status 410 and the existing Spanish message (FR1.5).
  - `requireCsrf`, `src/domain/csrf.js` and `src/repositories/accounts.js` are unchanged
    (constraint C1, NFR1). No `userId`/token logic, password policy or data model changed.

## Files changed

| File | Change |
|---|---|
| `src/views/console/setPassword.js` | `csrfToken` and `formEnabled` options; `_csrf` hidden field in the form; no-form invalid-link page |
| `src/routes/auth.js` | Pass `csrfToken` on the GET and both 400 re-renders; `formEnabled: false` on the three 410 invalid-link renders |
| `test/password-setup.test.js` | New regression suite (7 tests) driving the real rendered form |
| `test/index.js` | Registers `./password-setup.test.js` so `node --test test/` actually runs it |

## Review findings from the requirements stage

| ID | Finding | Disposition |
|---|---|---|
| R-01 | FR1.5 "no form on invalid link" was a view change not stated as intentional | **Implemented** — `formEnabled: false` renders heading + `INVALID_LINK` only, no `<form>`, no `_csrf`, no password inputs; the two 400 re-renders keep the form and a valid token |
| R-02 | New suites must be registered in `test/index.js` or they silently never run | **Implemented** — `require('./password-setup.test.js')` added to `test/index.js`; the new tests appear in the `node --test test/` output |
| R-03 | NFR3 wording ("cannot be replayed from another session") was inaccurate for the anonymous empty binding value | **Left as a documentation note** — no code change; the fix uses `tokenForRequest`, the same binding value `requireCsrf` verifies |
| R-04 | 400 error criteria did not name the message/element | **Implemented** — tests assert `data-testid="set-password-error"` with `La contraseña debe tener al menos 10 caracteres.` and `Las contraseñas no coinciden.`, reusing the constants `SHORT_PASSWORD` / `MISMATCHED_PASSWORD` from `src/routes/auth.js` |

## Tests added (`test/password-setup.test.js`)

Fixtures come from the real repositories (`accounts.createClientAccount`,
`makeCompanyAccount`); sessions/HTTP are real (`createTestPanel`, `fetch`). The CSRF token
is read out of the rendered HTML with `/name="_csrf"\s+value="([^"]*)"/`; posts are sent
with a plain `fetch` so no helper injects `_csrf`.

1. Rendered page carries `name="_csrf"` with a non-empty value alongside `password` and `passwordConfirm` (FR1.1, FR2.1).
2. Posting exactly the rendered fields stores a bcrypt hash that verifies against the password and marks the token used, 302 to `/consola/entrar?aviso=clave` (FR1.2, FR2.2).
3. Reusing the consumed token answers 410 with the invalid-link message and leaves the hash unchanged (FR1.3).
4. A short password answers 400 with the named message in `data-testid="set-password-error"` and a fresh valid `_csrf`; the corrected password posted with that token is stored (FR1.4, FR2.3).
5. A mismatched confirmation answers 400 with `Las contraseñas no coinciden.` and a reusable `_csrf`; the corrected password is stored (FR1.4, R-04).
6. An expired token (row inserted with a past `expires_at`) answers 410 with the `INVALID_LINK` message and renders no `<form>`, no `_csrf` and no password input (FR1.5).
7. A password POST with no token and with a wrong token both answer 403 and write nothing; the link stays live (NFR1).

## Test results

Command: `node --test test/` (run from the workspace root after the fix).

- Baseline before the change: 86 tests, 86 pass, 0 fail.
- Final after the change: **93 tests, 93 pass, 0 fail, 0 skipped** (`pass 93`, `fail 0`).
- New suite confirmed in the command output: `ok 87` through `ok 93` are the 7 tests of
  `test/password-setup.test.js`; the pre-existing 86 stay green (FR2.4).

## Data model

No data-model element was added, changed or removed by this plan.
