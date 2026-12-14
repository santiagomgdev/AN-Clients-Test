# API Documentation — AN-Clients-Test

## Summary

Two callable surfaces exist in this repository:

1. **The panel's HTTP surface** — 11 route handlers serving Spanish HTML documents.
   There is **no JSON API**: every route answers with an HTML page or a `302` redirect.
   The consuming client is a browser form, not a program.
2. **`pi-aidlc-init.sh`'s CLI** — one positional target folder plus `--from` and
   `-h`/`--help`.

No GraphQL schema, gRPC service, message-queue consumer or webhook receiver exists.

## HTTP Surface — The Panel

### Global middleware chain (the order is the contract)

| Order | Registration | Effect |
|---|---|---|
| 1 | `app.disable('x-powered-by')` `src/app.js:242` | No framework banner |
| 2 | `express.urlencoded({ extended: false })` `:243` | Form bodies only; no nested objects from the query string parser; default 100 kB cap |
| 3 | `express.static('/public' → src/public, { maxAge: '1h' })` `:244` | `GET /public/styles.css`, cacheable one hour |
| 4 | `loginRoutes(app, config)` `:246` | The three unauthenticated routes below |
| 5 | `session.requireAuth(config.sessionSecret)` `:247` | Everything registered after this point requires a valid signed cookie; otherwise `302 /login` |
| 6 | `panelRoutes(app, db)` `:248` | The eight authenticated routes below |
| 7 | catch-all `app.use((req,res) => …)` `:250-252` | Authenticated but unrouted → `404` not-found page |
| 8 | `app.use((error, req, res, next) => …)` `:255-258` | Logs to `console.error`, answers `500` with the error page; no stack reaches the browser |

### Unauthenticated routes

| Method | Path | Handler | Input | Responses |
|---|---|---|---|---|
| GET | `/login` | `src/app.js:58-65` | — | `200` sign-in page; `302 /` when a valid session cookie is already present |
| POST | `/login` | `src/app.js:66-80` | form: `username`, `password` | `302 /` + `Set-Cookie: panel_session=…` on success; `401` sign-in page with `LOGIN_ERROR` (`"Usuario o contraseña incorrectos."`) and the typed username echoed back on failure. The same message and status are returned for a wrong user and a wrong password — no user enumeration |
| POST | `/logout` | `src/app.js:82-87` | — | `302 /login` + `Set-Cookie: panel_session=; Max-Age=0`. No session invalidation server-side (there is no store) |

### Authenticated routes

| # | Method | Path | Handler | Query / body | Responses |
|---|---|---|---|---|---|
| 1 | GET | `/` | `:89-103` | `q` (search term), `status` (one of the four), `aviso` (flash code) | `200` list page: filter form, count, table or empty state |
| 2 | GET | `/clients/new` | `:105-109` | — | `200` create form, status preselected `lead` |
| 3 | POST | `/clients` | `:111-140` | `name`, `company`, `email`, `phone`, `status`, `notes`, `serviceIds` (repeated) | `302 /?aviso=creado`; `400` form with field errors; `409` form with the duplicate-email message (`"Ya existe un cliente registrado con ese correo. Usa un correo distinto."`) |
| 4 | GET | `/clients/:id` | `:142-146` | — | `200` detail page; `404` not-found page |
| 5 | GET | `/clients/:id/edit` | `:148-159` | — | `200` edit form prefilled, services preselected; `404` not-found page |
| 6 | POST | `/clients/:id` | `:161-202` | same fields as #3 | `302 /clients/:id?aviso=actualizado`; `400`; `404` when the id is unknown; `409` on duplicate email |
| 7 | GET | `/clients/:id/delete` | `:204-208` | — | `200` confirmation page (changes nothing); `404` |
| 8 | POST | `/clients/:id/delete` | `:210-216` | — | `302 /?aviso=eliminado`; `404` when nothing was deleted |

**Redirect targets and flash codes**: `?aviso=creado | actualizado | eliminado`
(`FLASH_MESSAGES`, `src/app.js:24-28`), rendered as a `role="status"` paragraph
(`src/views/layout.js:73`). An unknown or absent code renders no flash.

**Path-parameter parsing**: `parseId` (`src/app.js:33-35`) accepts only a positive integer
prefix — `/clients/12abc` resolves to id `12`, `/clients/0` and `/clients/abc` produce
`404`.

**Page containers** (`data-testid`) for any consumer that drives the HTML:
`login-page`, `client-list-page`, `client-form-page`, `client-detail-page`,
`client-delete-page`, `client-not-found-page`, `client-error-page`
(`test/views.test.js:73-87`). Individual controls carry their own ids
(`client-form-name-input`, `client-form-submit-button`, `logout-button`, …).

### Request/response shapes

There is no JSON schema to publish. The effective contract of each page is the HTML plus
these semantics:

- **Statuses** accepted anywhere: `lead | contacted | won | lost` (`STATUSES`,
  `src/repositories/clients.js:11`). An unknown status falls back to `lead` in the form
  layer (`src/domain/validation.js:53`) and is ignored as a filter
  (`src/repositories/clients.js:83`).
- **Validation rules** (`src/domain/validation.js:39-60`): `name` required after trim;
  `email` required and must match `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`; every other field is
  optional; `serviceIds` are parsed to integers and later filtered against the catalogue.
- **Session cookie**: `panel_session=<base64url(payload)>.<base64url HMAC-SHA256>`,
  `Path=/; HttpOnly; SameSite=Lax; Max-Age=28800` and `Secure` only when
  `config.secureCookies` is true — which `src/server.js:52` never sets.
- **Identity**: `req.session = {user, exp}` is the only authenticated identity available to
  downstream handlers (`src/domain/session.js:132-144`). No route currently reads it other
  than to exist behind the middleware.

## CLI Surface — `pi-aidlc-init.sh`

### Invocations

| Invocation | Effect |
|---|---|
| `pi-aidlc-init.sh <project-folder>` | Installs AI-DLC on pi into `<project-folder>`; the pi template defaults to the script's parent repository |
| `pi-aidlc-init.sh <project-folder> --from <repo-with-.pi>` | Same, with the template taken from an explicit folder |
| `pi-aidlc-init.sh -h` / `--help` | Prints lines 2–22 of the script with the leading `# ` stripped, exit 0 |
| `pi-aidlc-init.sh` (no argument) | Usage line on stderr, exit 1 |

### Arguments

| Argument | Required | Validation |
|---|---|---|
| `<project-folder>` | yes | Created with `mkdir -p` if absent, then canonicalised with `cd … && pwd` |
| `--from <folder>` | no | `${2:?--from needs a folder}`; the folder must hold `.pi/extensions/aidlc.ts` and `.pi/prompts/aidlc.md` |
| `-h`, `--help` | no | Acts before any precondition check |
| any other `-*` | — | `die "unknown option <token>"` |

### Failure modes (stderr, prefix `pi-aidlc-init: `, exit 1)

| Condition | Message |
|---|---|
| Bad usage / unknown option / missing `--from` value | `usage: pi-aidlc-init.sh <project-folder> [--from <repo-with-.pi>]`, `unknown option …`, `--from needs a folder` |
| `aidlc` missing from `PATH` | `aidlc is not on PATH. Install it from https://github.com/awslabs/aidlc-workflows/releases and re-run.` |
| `python3` missing from `PATH` | `python3 is needed to convert the AI-DLC personas into pi subagents.` |
| Template incomplete | `no pi template at <TEMPLATE> (expected .pi/extensions/aidlc.ts). Use --from <repo-with-.pi>.` (and the `prompts/aidlc.md` twin) |
| `aidlc config` wrote no engine tree | `aidlc config did not write an engine tree into <TARGET> (check AIDLC_PROJECT_DIR in this shell)` |

Any other failing command ends the run with that command's own status, because of
`set -euo pipefail`. There are no retries and no rollback.

### Side effects (the observable contract)

| Step | Written into `<TARGET>` |
|---|---|
| 1 | `.git/` (when absent), then `.aidlc/`, `aidlc/`, `AGENTS.md`, `.gitignore`, `.opencode/`, `opencode.json` — all by `aidlc config --harness opencode --yes` |
| 2 | `.pi/settings.json`, `.pi/prompts/aidlc.md`, `.pi/extensions/aidlc.ts` (overwritten on every run) |
| 3 | `.pi/agents/*.md`, one per persona found in `.aidlc/agents/` |
| 4 | the `## pi host surfaces (not part of AI-DLC's managed block)` section of `AGENTS.md`, appended once |

Guarantees: idempotent for step 1 (engine tree present ⇒ skipped), step 3 (files
overwritten), step 4 (heading sentinel). It does **not** remove `.pi/agents/*.md` whose
persona disappeared upstream, and it does **not** verify the installed `aidlc` version.

## External Command Contracts Consumed (by the installer)

| Command | Form used | Relied-on contract |
|---|---|---|
| `git init` | `git -C "$TARGET" init -q` | Creates `.git/`, quiet |
| `aidlc config` | `( cd "$TARGET" && env -u AIDLC_PROJECT_DIR -u CLAUDE_PROJECT_DIR aidlc config --harness opencode --yes )` | Non-interactive install; leaves `.aidlc/tools/data/harness.json`, which the script treats as the success sentinel |
| `python3` | `python3 - "$TARGET" <<'PY' … PY` | Runs a script from stdin with the target as `sys.argv[1]`; standard library only |
| `cp`, `mkdir -p` | plain calls | POSIX behaviour |

`unset_aidlc_env` exists because `AIDLC_PROJECT_DIR`/`CLAUDE_PROJECT_DIR` outrank the
working directory inside the CLI (`pi-aidlc-init.sh:46-48`).

## Programmatic (in-process) Surfaces

For completeness — the CommonJS exports another module could call:

| Module | Exports |
|---|---|
| `src/app.js` | `createApp({db, config})`, `FLASH_MESSAGES`, `DUPLICATE_EMAIL_MESSAGE`, `LOGIN_ERROR` |
| `src/server.js` | `readConfig(env)`, `start()`, `DEFAULT_PORT` |
| `src/db/index.js` | `openDatabase(path?)`, `seedServices(db)`, `SERVICES`, `DEFAULT_DB_PATH` |
| `src/repositories/clients.js` | `STATUSES`, `DuplicateEmailError`, `listClients`, `getClient`, `createClient`, `updateClient`, `deleteClient`, `setClientServices`, `listServices` |
| `src/domain/validation.js` | `validateClient(input)`, `MESSAGES`, `EMAIL_PATTERN` |
| `src/domain/session.js` | `SESSION_COOKIE_NAME`, `SESSION_TTL_MS`, `verifyPassword`, `signSession`, `readSession`, `readRequestSession`, `parseCookies`, `serializeSessionCookie`, `clearSessionCookie`, `requireAuth` |
| `src/views/*.js` | `loginPage`, `listPage`, `formPage`, `detailPage`, `confirmDeletePage`, `notFoundPage`, `errorPage`, plus `layout`, `escapeHtml`, `formatDate`, `STATUS_LABELS`, `STATUS_OPTIONS` |

## Surfaces That Do Not Exist

No JSON/REST resource API, no versioning, no pagination parameters, no `DELETE`/`PUT`
verbs (deletion and update are form `POST`s), no CORS headers, no rate limiting, no API
keys, no webhook or callback, no file upload, no health or metrics endpoint.

## Focused Scan Update — Client Password Setup HTTP Surface (2026-12-14)

This focused run verified the current middleware chain, the auth router and the password-setup endpoints. The prior tables above describe the earlier 11-route shape and are preserved for the rest of the application.

### Current middleware chain (`src/app.js`, 70 lines)

| Order | Registration | Effect |
|---|---|---|
| 1 | `app.disable('x-powered-by')` `src/app.js:36` | No framework banner |
| 2 | `express.urlencoded({ extended: false })` `:37` | Form bodies only (parses `_csrf`) |
| 3 | `express.static('/public' → src/public, { maxAge: '1h' })` `:38` | Static stylesheet |
| 4 | `requireCsrf({ secret: config.sessionSecret, onReject })` `:40-47` | **Global CSRF gate for every unsafe method**; reject → `403` `forbiddenPage()` |
| 5 | `app.use('/api', apiRoutes({ db }))` `:51` | API router (out of focused scope) |
| 6 | `app.use(authRoutes({ db, config, throttle }))` `:52` | Staff and client sign-in, logout, and `/consola/clave/:token` |
| 7 | `app.use('/consola', clientRoutes({ db, config }))` `:53` | Authenticated client console (out of focused scope) |
| 8 | `app.use(accountRoutes({ db, config }))` `:54` | Staff account/password-link API-key actions (out of focused scope) |
| 9 | `app.use(staffRoutes({ db, config }))` `:55` | Staff panel routes (out of focused scope) |
| 10 | catch-all `app.use((req, res) => 404)` `:57-60` | Not-found page |
| 11 | error handler `app.use((error, req, res, next) => 500)` `:61-66` | Logs and renders `errorPage()` |

### CSRF contract (`src/domain/csrf.js`)

- **Accepted token locations**: form field `_csrf` (`CSRF_FIELD`, `csrf.js:17`) or header `x-csrf-token` (`CSRF_HEADER`, `:18`).
- **Safe methods**: `GET`, `HEAD`, `OPTIONS` pass without a token (`SAFE_METHODS`, `:19`; `requireCsrf`, `:70-73`).
- **Token value**: `HMAC-SHA256(SESSION_SECRET, "csrf:" + sessionCookieValue)` base64url, where `sessionCookieValue` is the `panel_client_session` or `panel_session` cookie, or `''` when anonymous (`csrfTokenFor` `:28-35`, `bindingValue` `:53-57`, `tokenForRequest` `:60-62`).
- **Rejection**: a missing, empty or wrong token calls `onReject` (`:86-88`), which in `src/app.js:41-46` sends `403` with `forbiddenPage()`; the route handler is never reached.
- **Public pages**: an anonymous page must embed `tokenForRequest(req, secret)` (derived from the empty binding) as a hidden `_csrf` input so its POST validates against the same empty binding.

### Auth routes verified (`src/routes/auth.js`, 172 lines)

| Method | Path | Handler lines | Input | Responses |
|---|---|---|---|---|
| GET | `/login` | `46-49` | — | `200` `loginPage` with `csrfToken`; `302 /` if a valid staff session cookie exists |
| POST | `/login` | `51-65` | `username`, `password`, `_csrf` | `302 /` + `panel_session` cookie on success; `401` `loginPage` with `LOGIN_ERROR` and echoed username + fresh `csrfToken` |
| POST | `/logout` | `67-70` | `_csrf` | `302 /login` + cleared session cookie |
| GET | `/consola/entrar` | `76-82` | query `aviso=clave` | `200` `signInPage` with `csrfToken` (and `PASSWORD_SET_NOTICE` when `aviso=clave`); `302 /consola` if a valid client session exists |
| POST | `/consola/entrar` | `84-109` | `email`, `password`, `_csrf` | `429` `signInPage` with `BLOCKED_MESSAGE` when throttled; `401` `signInPage` with `WRONG_CREDENTIALS` and fresh `csrfToken` on bad credentials; `302 /consola` + `panel_client_session` cookie on success |
| GET | `/consola/clave/:token` | `116-123` | path token | `200` `setPasswordPage({token, email})` when the token is live; `410` `setPasswordPage` with `INVALID_LINK` when missing/used/expired. **Rendered page has no `_csrf` field** |
| POST | `/consola/clave/:token` | `125-159` | path token; body `password`, `passwordConfirm`, (required) `_csrf` | **With no `_csrf` → `403` from `requireCsrf` before the handler runs.** If reached: `410` `INVALID_LINK` (token unusable/raced), `400` `SHORT_PASSWORD` (`password.length < 10`), `400` `MISMATCHED_PASSWORD` (`password !== passwordConfirm`), `302 /consola/entrar?aviso=clave` on success after consuming the token and storing the bcrypt hash |

Message constants (`src/routes/auth.js:30-36`):
- `LOGIN_ERROR = "Usuario o contraseña incorrectos."`
- `PASSWORD_SET_NOTICE = "Tu contraseña quedó guardada. Ya puedes entrar."`
- `WRONG_CREDENTIALS = "Correo o contraseña incorrectos."`
- `SHORT_PASSWORD = "La contraseña debe tener al menos 10 caracteres."`
- `MISMATCHED_PASSWORD = "Las contraseñas no coinciden."`
- `INVALID_LINK = "El enlace ya fue usado o venció. Pide al equipo de Atlantis-Nexus que emita uno nuevo."`

Form field names in the rendered page (`src/views/console/setPassword.js:37-47`):
- `password` (`:39`) ↔ handler reads `req.body.password` (`auth.js:126`)
- `passwordConfirm` (`:43`) ↔ handler reads `req.body.passwordConfirm` (`auth.js:127`)
- **Missing**: `_csrf` hidden input (contrast `loginPage`, `signInPage`, `accountPage`, console views which all embed it)

Page containers: `set-password-page` container (`setPasswordPage` testId `client-set-password-page`), `set-password-section`, `set-password-form`, `set-password-input`, `set-password-confirm-input`, `set-password-submit-button`, `set-password-error`; the 403 page container is `client-forbidden-page` (`forbiddenPage()` used in `src/app.js:44`).

### Staff-side password-link endpoints (skimmed context, out of focused deep set)

| Method | Path | Handler | Responses |
|---|---|---|---|
| POST | `/accounts` | `src/routes/accounts.js:51-75` | `200` `passwordLinkPage` showing the absolute link once; `409` form with `DUPLICATE_ACCOUNT_MESSAGE` |
| POST | `/clients/:id/account` | `src/routes/accounts.js:81-108` | `200` `passwordLinkPage`; `404`; `409` |
| POST | `/clients/:id/password-link` | `src/routes/accounts.js:110-127` | `200` `passwordLinkPage` with a freshly issued token; `404` when client or account absent |

The displayed URL is built by `absoluteLink(req, token)` = `${req.protocol}://${req.get('host')}/consola/clave/${encodeURIComponent(token)}` (`src/routes/staff.js:69-72`) and rendered as `data-testid="password-link-value"` (`src/views/account.js:89`). It matches the `GET/POST /consola/clave/:token` path exactly.

### Programmatic exports added by the focused area

| Module | Exports |
|---|---|
| `src/domain/csrf.js` | `CSRF_FIELD`, `CSRF_HEADER`, `SAFE_METHODS`, `csrfTokenFor`, `verifyCsrfToken`, `bindingValue`, `tokenForRequest`, `requireCsrf` (`:92-97`) |
| `src/routes/auth.js` | `authRoutes`, `LOGIN_ERROR`, `WRONG_CREDENTIALS`, `SHORT_PASSWORD`, `MISMATCHED_PASSWORD`, `INVALID_LINK`, `PASSWORD_SET_NOTICE` (`:161-171`) |
| `src/repositories/accounts.js` | `PASSWORD_TOKEN_TTL_MS`, `DuplicateAccountEmailError`, `AccountValidationError`, `createClientAccount`, `markClientCompany`, `findUserByClientId`, `findUserByEmail`, `findPasswordHash`, `setPassword`, `issuePasswordToken`, `describePasswordToken`, `consumePasswordToken`, `findPasswordToken`, `rotateApiKey`, `describeApiKey`, `findClientByApiKey` (`:310-348`) |
| `src/views/console/setPassword.js` | `setPasswordPage`, `publicTheme` (`:62`) |

### Focused contract defect

`GET /consola/clave/:token` produces HTML whose only `POST` form lacks the `_csrf` input that `requireCsrf` demands, so the documented contract "the owner submits `password` + `passwordConfirm` and receives `302 /consola/entrar?aviso=clave`" fails with `403` in every browser-driven attempt. The handler's own validations (expiry, single-use, length, confirmation) are correct but unreachable until the hidden field is emitted.
