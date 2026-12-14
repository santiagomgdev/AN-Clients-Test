## Developer Code Scan Results

### Scan Coverage
- **Analyzed deeply**:
  - `src/routes/auth.js` (172 lines) — staff and client sign-in, logout, and the `GET`/`POST /consola/clave/:token` set-password handlers
  - `src/views/console/setPassword.js` (62 lines) — the public one-time-link password form
  - `src/domain/csrf.js` (97 lines) — HMAC session-bound CSRF token derivation, verification and `requireCsrf` middleware
  - `src/repositories/accounts.js` (348 lines) — accounts, one-time password tokens, bcrypt password storage, API keys
  - `src/app.js` (70 lines) — composition root and middleware/router registration order
  - `test/auth-domain.test.js` (161 lines) — tokens, CSRF, throttle, staff/client session separation
  - `test/client-routes.test.js` (196 lines) — client console HTTP flows including CSRF refusal and sign-in throttling
- **Skimmed only**:
  - `src/routes/staff.js` — `absoluteLink` link construction and `detailState`
  - `src/routes/accounts.js` — staff account creation and password-link issuance routes
  - `src/views/account.js` — `accountPage`, `passwordLinkPage`, `accountSection`
  - `src/views/console/layout.js` — `consoleLayout` shell and `showNavigation` behaviour
  - `src/domain/tokens.js` — `generateOneTimeToken`, `hashToken`, `tokensMatch`
  - `test/staff-routes.test.js`, `test/http-helpers.js` — the staff-route password-link test and its CSRF-injecting HTTP helper
- **Left out** (not the project's code, unlisted and unopened): `.aidlc/`, `aidlc/`, `.opencode/`, `.pi/`, `node_modules/`, `data/`, `.git/`, build outputs, tool caches, the AI-DLC-marked sections of `AGENTS.md`, `.gitignore`, `.gitattributes` and `opencode.json`; `.env` was also left unopened (live secrets; `.env.example` documents the same variables)

### Packages Found
- `an-clients-test` — Node.js/Express application — JavaScript (CommonJS) — Atlantis-Nexus client administration panel and client console
- `pi-aidlc-init.sh` — Bash installer — Bash — AI-DLC-on-pi bootstrap tooling (outside this focused scan)

### Build System
- **Type**: npm scripts only; no build step (`npm start` → `node --env-file-if-exists=.env src/server.js`, `npm test` → `node --test test/`)
- **Config Files**: `package.json`, `package-lock.json`, `.env.example`
- **Build Dependencies**: no compiler/bundler; `better-sqlite3` native addon only

### APIs Discovered
- HTTP (server-rendered HTML) — `src/routes/auth.js` — 7 route handlers: `GET/POST /login`, `POST /logout`, `GET/POST /consola/entrar`, `GET/POST /consola/clave/:token`
- HTTP middleware — `src/domain/csrf.js` — `requireCsrf` applied globally to all unsafe methods (`POST`, etc.) before every router
- HTTP (staff link/account routes skimmed) — `src/routes/accounts.js` — `POST /accounts`, `GET/POST /clients/:id/account`, `POST /clients/:id/password-link`

### Frameworks & Libraries
- `express` `^4.21.2` — routing, `Router`, `express.urlencoded`, static mount
- `better-sqlite3` `^13.2.0` — synchronous SQLite driver (indirect, via `db` injection)
- `bcryptjs` `^2.4.3` — password hash verification in `src/domain/session.js` and `hashSync` in `src/repositories/accounts.js`
- Node built-ins — `node:crypto` (HMAC CSRF, session signatures, token hashing), `node:path`

### Test Coverage
- **Test Directories**: `test/`
- **Test Frameworks**: Node built-ins only (`node:test`, `node:assert/strict`, global `fetch`, `node:events`)
- **Coverage Config**: absent
- This focused run verified `test/auth-domain.test.js` (7 cases) and `test/client-routes.test.js` (7 cases); the broader `test/` suite is covered by the prior store prose only.

### Code Quality Indicators
- **Linting**: none configured; `// eslint-disable-next-line no-unused-vars` remains at `src/app.js:61`
- **CI/CD**: none (no `.github/`, no pipeline file)
- **Documentation**: README present; modules carry `/** ... */` docblocks with FR/NFR tags; inline comments explain CSRF and session binding

### Technical Debt Signals
- `src/views/console/setPassword.js:28-51` — `setPasswordPage` accepts no `csrfToken` and its form (`:37-47`) has no `_csrf` hidden field, while the global `requireCsrf` middleware (`src/app.js:40-47`) rejects any tokenless `POST` with `403`
- `src/routes/auth.js:116-122` — `GET /consola/clave/:token` never computes or passes a CSRF token to `setPasswordPage` (all other forms in `loginPage`, `signInPage`, `accountPage` do embed one)
- `test/http-helpers.js:109-123` — the shared `post()` helper always appends `_csrf` bound to `sessionValue ?? ''`, so `test/staff-routes.test.js:41-57` exercises the POST successfully even though the rendered form lacks the field; no test asserts the set-password HTML contains `_csrf`
- The prior store's code-level prose (11 routes in `src/app.js`, no CSRF) predates this code shape; this focused run records only the verified password-setup area and keeps prior prose elsewhere

## Handoff Summary
- **Intent-relevant finding**: CONFIRMED root cause of "cannot define a password for the client account". `src/views/console/setPassword.js:37-47` renders `<form method="post" action="/consola/clave/{token}">` with only `password` (`:39`), `passwordConfirm` (`:43`) and the submit button — no `_csrf` hidden input, and `setPasswordPage({token, email, error})` (`:28`) has no `csrfToken` parameter. `src/app.js:40-47` mounts `requireCsrf` before every router (`authRoutes` at `:52`), and `src/domain/csrf.js:69-90` accepts a token only from `req.body._csrf` or `x-csrf-token` and calls `onReject`, which answers `403` with `forbiddenPage()` (`src/app.js:41-46`). Therefore a real browser form submission never reaches `POST /consola/clave/:token` (`src/routes/auth.js:125-159`); the password is never stored.
- **Risks / follow-up**:
  - Field names match between the form and the handler: `password` (`setPassword.js:39` ↔ `auth.js:126`) and `passwordConfirm` (`setPassword.js:43` ↔ `auth.js:127`); minimum length 10 is enforced by the form (`:39, :43`), the handler (`auth.js:134-139`) and `accounts.setPassword` (`accounts.js:160-165`).
  - Token lookup/expiry itself is sound: `findPasswordToken` (`accounts.js:217-239`) hashes the raw token with SHA-256 and requires `used_at IS NULL` and `expires_at > now` (48 h TTL, `accounts.js:14`); `consumePasswordToken` (`accounts.js:246-278`) marks the row used inside one transaction before `setPassword` (`accounts.js:167-171`) stores the bcrypt hash.
  - Route ordering is not a problem: `authRoutes` is mounted at `/` before `clientRoutes` at `/consola` (`src/app.js:52-53`), so `/consola/clave/:token` resolves to `src/routes/auth.js:116/125`; the only blocker before it is the global `requireCsrf`.
  - CSRF binding for this public page is the empty session value (`csrf.js:53-57`): `tokenForRequest(req, secret)` derives an unforgeable HMAC of `csrf:` when no session cookie is present, and the same empty binding validates on POST. Any fix must compute `tokenForRequest(req, config.sessionSecret)` in both `GET` and `POST` render paths (`src/routes/auth.js:119, 122, 131, 138, 146, 153`) and embed it via `setPasswordPage`.
  - Staff-side link issuance/display matches the route: `src/routes/accounts.js:45,84,110` builds the link with `absoluteLink(req, token)` (`src/routes/staff.js:69-72` → `${req.protocol}://${req.get('host')}/consola/clave/${encodeURIComponent(token)}`), and `src/views/account.js:75-94` shows it once as `data-testid="password-link-value"`; `issuePasswordToken` (`accounts.js:188-204`) deletes unused tokens for the user before inserting the new one, and `describePasswordToken` (`accounts.js:206-215`) exposes only the expiry date on the detail page.
  - The test gap is masked by `test/http-helpers.js`: every POST is given `_csrf` automatically, so an end-to-end HTTP test does not catch the missing hidden field. A regression test should fetch the rendered set-password page, assert the `_csrf` input exists, and submit the form's own fields/token.
