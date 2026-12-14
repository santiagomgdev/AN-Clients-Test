# Code Structure — AN-Clients-Test

## Repository Layout (own code)

```
AN-Clients-Test/
├── package.json              # npm manifest: scripts start/test, 3 runtime deps, engines.node >= 20
├── package-lock.json         # lockfileVersion 3
├── README.md                 # 121 lines: purpose, config, run, test, data, catalogue, layout, limits
├── .env.example              # the five environment variables, documented in Spanish
├── pi-aidlc-init.sh          # 158 lines of Bash: the AI-DLC-on-pi installer (harness tooling)
├── src/
│   ├── server.js             # 82   process entry: readConfig, openDatabase, listen, shutdown
│   ├── app.js                # 263  Express app: 11 routes, boundary helpers, middleware order
│   ├── db/index.js           # 106  schema string, pragmas, service catalogue seed, openDatabase
│   ├── repositories/clients.js # 202  all SQL: clients, interests, catalogue; DuplicateEmailError
│   ├── domain/validation.js  # 62   form validation → {values, errors, isValid}
│   ├── domain/session.js     # 155  bcrypt verify, HMAC-signed cookie, requireAuth middleware
│   ├── views/                # 429  six page builders + the shared layout and escapeHtml
│   │   ├── layout.js         # 90   shell, escapeHtml, formatDate, STATUS_LABELS/OPTIONS
│   │   ├── login.js          # 35   sign-in page
│   │   ├── list.js           # 86   list page: filter form, table, empty state
│   │   ├── form.js           # 102  create/edit form with per-field errors
│   │   ├── detail.js         # 82   detail page and delete confirmation
│   │   └── notFound.js       # 34   404 page and 500 error page
│   └── public/styles.css     # 304  plain CSS: :root tokens, layout, table, buttons, states
└── test/                     # 695  node:test suites, shared fixtures, suite-entry shim
    ├── index.js              # 19   requires every suite so `node --test test/` runs them
    ├── helpers.js            # 41   makeTempDir/removeTempDir inside test/.tmp, makeClient
    ├── db.test.js            # 109  4 tests: schema, seeding, CHECK, cascade
    ├── clients-repository.test.js # 111  5 tests: CRUD, search, status filter, duplicate, interests
    ├── validation.test.js    # 53   4 tests: accept, name, email, status/notes
    ├── session.test.js       # 78   4 tests: bcrypt, sign/round-trip, tamper/expiry, middleware
    ├── routes.test.js        # 196  7 tests over real HTTP on an ephemeral port
    └── views.test.js         # 88   4 tests: escaping, Spanish labels, empty services, containers
```

Total own code: **1 299 lines of application JavaScript (12 files)**, **695 lines of
tests (8 files)**, **304 lines of CSS**, **158 lines of Bash**, plus four root files.
No `dist/`, `build/`, `target/` or generated assets exist.

## File Classification

| File | Category | Notes |
|---|---|---|
| `src/server.js` | Configuration (composition root) | Reads 5 env vars, applies defaults, warns on missing secret/hash, opens the DB, listens, handles SIGINT/SIGTERM |
| `src/app.js` | Controller/Handler + Middleware | All 11 routes, `parseId`/`flashFrom`/`formState` helpers, middleware order, 404 and 500 fallbacks |
| `src/db/index.js` | Model/Entity + Configuration | The full DDL, the 12-service catalogue constant, pragmas, idempotent seed |
| `src/repositories/clients.js` | Repository/DAO | The only module issuing SQL; row→camelCase mapping; `DuplicateEmailError` |
| `src/domain/validation.js` | Utility/Helper (domain rule) | Pure function, no I/O, Spanish message constants, email regex |
| `src/domain/session.js` | Service/UseCase + Middleware | Password check, token sign/verify, cookie serialisation, `requireAuth` |
| `src/views/layout.js` | Static/Asset (view shell) | The escaping helper and the date formatter — the security-critical file |
| `src/views/{login,list,form,detail,notFound}.js` | Static/Asset (view builders) | One exported page function each, pure string → string |
| `src/public/styles.css` | Static/Asset | Served at `/public/styles.css` with a 1-hour cache |
| `test/*.test.js` | Test | One suite per layer: db, repository, domain, session, routes, views |
| `test/helpers.js`, `test/index.js` | Test (fixtures / runner shim) | Temp dirs under `test/.tmp/`; the manual suite registry |
| `pi-aidlc-init.sh` | Utility/Helper (bootstrap CLI) + embedded code generator | Argument parsing, environment guard, four install steps |

No migration files exist anywhere — schema changes live inside `SCHEMA` in
`src/db/index.js`.

## Internal Structure by Module

### `src/app.js` (263 lines)

| Lines | Section |
|---|---|
| 1-19 | Module docblock, requires (repository, validation, session, six view modules) |
| 21-35 | Spanish message constants (`LOGIN_ERROR`, `FLASH_MESSAGES`, `DUPLICATE_EMAIL_MESSAGE`) |
| 33-35 | `parseId` — `parseInt` + positive-integer check |
| 37-40 | `flashFrom(query)` — maps `?aviso=` to a Spanish flash string |
| 42-53 | `formState(input)` — normalises a body/client into the shape the form view expects |
| 56-88 | `loginRoutes(app, config)` — `GET /login`, `POST /login`, `POST /logout` |
| 89-217 | `panelRoutes(app, db)` — the eight authenticated routes |
| 221-231 | `getClientOrRespond(db, req, res)` — fetch-or-404 helper used by three routes |
| 239-262 | `createApp({db, config})` — guard clauses, `express()`, `x-powered-by` off, urlencoded, static, login routes, `requireAuth`, panel routes, 404, error handler |
| 264 | export `{ createApp, FLASH_MESSAGES, DUPLICATE_EMAIL_MESSAGE, LOGIN_ERROR }` |

Note the **middleware order is the authorisation model**: `loginRoutes` is registered
*before* `app.use(session.requireAuth(...))` (`:246-247`), so only `/login` (GET and POST)
and `/logout` are reachable anonymously. `/public` is likewise mounted before it, so the
stylesheet loads on the sign-in page.

### `src/db/index.js` (106 lines)

`DEFAULT_DB_PATH` (`:15`) resolves to `<repo>/data/clients.db`; `SERVICES` (`:21-34`) is
the catalogue; `SCHEMA` (`:36-71`) is one template string holding three `CREATE TABLE IF
NOT EXISTS` statements plus two indexes; `seedServices` (`:73-89`) upserts by `name`
inside a `db.transaction`; `openDatabase` (`:91-106`) creates the parent directory,
opens the file, sets `journal_mode = WAL` and `foreign_keys = ON`, executes the schema and
seeds. `:memory:` is special-cased so tests can skip the filesystem
(`:92-95`).

### `src/repositories/clients.js` (202 lines)

`STATUSES` (`:11`) is the single source of the status enum, imported by
`src/domain/validation.js`. `mapClientRow` (`:22-34`) and `toNullable` (`:36-40`) are the
row-shape boundary. `servicesByClient` (`:42-62`) is the N+1-avoiding join, keyed by a
`Map`. `listServices` (`:64-66`), `listClients` (`:72-99`), `getClient` (`:101-109`),
`createClient` (`:111-137`), `updateClient` (`:139-165`), `deleteClient` (`:167-169`) and
`setClientServices` (`:176-196`) complete the module. Every statement is parameterised;
`listClients` is the only place SQL text is composed, and it composes *clause names*, never
values.

### `src/domain/session.js` (155 lines)

`SESSION_COOKIE_NAME = 'panel_session'` and an 8-hour `SESSION_TTL_MS` (`:14-15`);
`signatureFor` (`:17-19`); `verifyPassword` (`:25-36`); `signSession` (`:43-49`);
`readSession` (`:57-80`, which does the length check before `timingSafeEqual`);
`parseCookies` (`:83-95`); `serializeSessionCookie` (`:98-109`); `clearSessionCookie`
(`:111-121`); `readRequestSession` (`:124-126`); `requireAuth` (`:132-144`).

### Views (429 lines total)

`layout.js` owns the only escaping function (`:28-36`), the `Intl.DateTimeFormat('es-CO')`
date formatter (`:19-24, 39-43`), the status labels/options map (`:12-17`) and the HTML
shell with its `data-testid` hooks (`:59-88`). The five page modules each export one pure
function that returns a complete document through `layout(...)`, and each page has a stable
`data-testid` container the tests assert on.

## Code Patterns Observed

- **Composition root, injected collaborators**: `createApp({db, config})` and
  `openDatabase(path)` are called once in `start()`; nothing imports a live connection.
- **Pure view builders**: every function in `src/views/` is `input object → string`, with
  no I/O, which is why `test/views.test.js` can call them without a database.
- **Result object instead of exceptions for validation**: `validateClient` returns
  `{values, errors, isValid}` so a route both branches and re-renders from one call.
- **Domain exception for one database fact**: `DuplicateEmailError` is thrown only for
  `SQLITE_CONSTRAINT_UNIQUE`; every other database error propagates to the 500 handler.
- **Redirect-after-POST with a query-string flash**: `?aviso=creado|actualizado|eliminado`
  mapped through `FLASH_MESSAGES` and rendered as a `role="status"` paragraph.
- **Parameterised SQL only**: named parameters for the filter query, positional for the
  rest; the one dynamic fragment is a repeated `?` placeholder list.
- **camelCase boundary**: only `mapClientRow` knows column names; routes and views see
  `createdAt`/`updatedAt`.
- **Requirement-tagged comments**: inline comments cite the intent's `FR`/`NFR` ids
  throughout `src/` (e.g. `src/app.js:1-7, 111-113`, `src/domain/session.js:1-8`).
- **`data-testid` on every interactive element**, so the frontend tests assert through
  stable hooks rather than on Spanish copy alone.

## Dependency Adjacency (own code)

```
package.json                 -> express, better-sqlite3, bcryptjs ; scripts -> node --env-file-if-exists=.env src/server.js, node --test test/
src/server.js                -> node:crypto, ./db (openDatabase, DEFAULT_DB_PATH), ./app (createApp)
src/app.js                   -> node:path, express, ./repositories/clients, ./domain/validation,
                                ./domain/session, ./views/{login,list,form,detail,notFound}
src/repositories/clients.js  -> (none — receives db)
src/domain/validation.js     -> ../repositories/clients (STATUSES only)
src/domain/session.js        -> node:crypto, bcryptjs
src/views/layout.js          -> (none)
src/views/{login,list,form,detail,notFound}.js -> ./layout
src/db/index.js              -> node:fs, node:path, better-sqlite3
test/index.js                -> ./db.test.js, ./clients-repository.test.js, ./validation.test.js,
                                ./session.test.js, ./routes.test.js, ./views.test.js
test/routes.test.js          -> node:test, node:assert/strict, node:events (once), bcryptjs,
                                ../src/app, ../src/db, ../src/repositories/clients,
                                ../src/domain/session, ./helpers
pi-aidlc-init.sh             -> bash, git, aidlc, python3, coreutils
                                reads $TARGET/.aidlc/agents/*.md, $TEMPLATE/.pi/*
```

**No circular dependency in `src/`.** The one edge worth flagging is
`src/domain/validation.js -> src/repositories/clients.js` for `STATUSES` (`:11`): the
domain layer reaches into the data layer for an enum, the closest thing to an inversion in
this tree. `test/index.js` depends on every suite, and nothing depends on it except the
test runner.

## Focused Scan Update — Client Password Setup (2026-12-14)

This focused run re-verified seven files in the password-setup area. The repository now contains more files than the 2026-12-11 layout above (routers under `src/routes/`, console views under `src/views/console/`, additional repositories/domain modules and test suites); the prior layout prose is preserved for the rest of the tree.

### Verified files and classification

| File | Lines | Category | Focused notes |
|---|---|---|---|
| `src/app.js` | 70 | Configuration / Composition root + Middleware | Now mounts `requireCsrf` globally (`:40-47`) and registers `apiRoutes`, `authRoutes`, `clientRoutes`, `accountRoutes`, `staffRoutes` (`:51-55`); 404 and 500 fallbacks remain (`:57-66`) |
| `src/routes/auth.js` | 172 | Controller/Handler (router) | Staff `GET/POST /login`, `POST /logout`; client `GET/POST /consola/entrar`; public `GET/POST /consola/clave/:token`; exports `authRoutes` and Spanish message constants |
| `src/views/console/setPassword.js` | 62 | Static/Asset (view builder) | Exports `setPasswordPage({token, email, error})` and `publicTheme()`; renders the password form through `consoleLayout` with `showNavigation: false`; **no `_csrf` hidden field** |
| `src/domain/csrf.js` | 97 | Middleware + Utility/Helper | `csrfTokenFor`, `verifyCsrfToken`, `bindingValue`, `tokenForRequest`, `requireCsrf`; constants `CSRF_FIELD = '_csrf'`, `CSRF_HEADER = 'x-csrf-token'`, `SAFE_METHODS = {GET, HEAD, OPTIONS}` |
| `src/repositories/accounts.js` | 348 | Repository/DAO | Accounts, owner-user lookup, bcrypt `setPassword`, one-time password tokens (`findPasswordToken`, `consumePasswordToken`, `issuePasswordToken`, `describePasswordToken`), API keys; all multi-row writes in transactions |
| `test/auth-domain.test.js` | 161 | Test | 7 cases: token hashing/matching, API key prefix, CSRF derivation/verification, `requireCsrf` pass/refuse, login throttle, staff/client session separation, client payload validation |
| `test/client-routes.test.js` | 196 | Test | 7 cases: client sign-in, cross-company 404, entitlement activate/deactivate, CSRF refusal 403, sixth-attempt throttle, sign-out, staff sign-in regression |

### Focused view structure — `src/views/console/setPassword.js`

| Lines | Section |
|---|---|
| 1-9 | Module docblock (FR1.2; public by necessity; constraint C3: no email) |
| 11-13 | Requires `escapeHtml` from `../layout`, `defaults` from `../../domain/parameters`, `consoleLayout` from `./layout` |
| 16-25 | `publicTheme()` — shell colours/title from platform defaults before a company is known |
| 27-60 | `setPasswordPage({token, email, error})` — heading, optional account email, error paragraph, `<form method="post" action="/consola/clave/{encoded token}">` with `password` and `passwordConfirm` inputs (both `minlength="10" required`) and submit button |
| 62 | Exports `{ setPasswordPage, publicTheme }` |

### Focused structure — `src/routes/auth.js`

| Lines | Section |
|---|---|
| 1-28 | Docblock and requires (`accounts`, `session`, `tokenForRequest`, `BLOCKED_MESSAGE`, `loginPage`, `signInPage`, `setPasswordPage`) |
| 30-36 | Spanish message constants (`LOGIN_ERROR`, `PASSWORD_SET_NOTICE`, `WRONG_CREDENTIALS`, `SHORT_PASSWORD`, `MISMATCHED_PASSWORD`, `INVALID_LINK`) |
| 44-48 | `authRoutes({db, config, throttle})` setup; `csrfToken(req) = tokenForRequest(req, config.sessionSecret)` |
| 50-77 | Staff routes `GET /login`, `POST /login`, `POST /logout` — all render pages with `csrfToken` |
| 79-109 | Client sign-in `GET/POST /consola/entrar` — throttle check, `accounts.findUserByEmail` + `findPasswordHash`, `signClientSession`, `panel_client_session` cookie |
| 111-123 | `GET /consola/clave/:token` — `accounts.findPasswordToken`; 410 `INVALID_LINK` when absent; otherwise `setPasswordPage({token, email})` **with no `csrfToken`** |
| 125-159 | `POST /consola/clave/:token` — `password`/`passwordConfirm` body fields, token lookup (410), length < 10 (400 `SHORT_PASSWORD`), mismatch (400 `MISMATCHED_PASSWORD`), `accounts.consumePasswordToken` (410 when race lost), `accounts.setPassword`, redirect `/consola/entrar?aviso=clave` |
| 161-171 | Exports `authRoutes` and six message constants |

### Focused structure — `src/domain/csrf.js`

| Lines | Section |
|---|---|
| 1-14 | Docblock (NFR2; token is HMAC of session cookie value; anonymous binds to `''`) and require (`node:crypto`, `parseCookies`/cookie names from `./session`) |
| 17-19 | `CSRF_FIELD = '_csrf'`, `CSRF_HEADER = 'x-csrf-token'`, `SAFE_METHODS` |
| 28-35 | `csrfTokenFor(sessionValue, secret)` — HMAC-SHA256 over `csrf:${sessionValue ?? ''}`, base64url; throws when secret empty |
| 43-51 | `verifyCsrfToken({token, sessionValue, secret})` — length check + `timingSafeEqual` |
| 53-57 | `bindingValue(req)` — `panel_client_session` or `panel_session` cookie value, else `''` |
| 60-62 | `tokenForRequest(req, secret)` |
| 69-90 | `requireCsrf({secret, onReject})` — safe methods pass; unsafe methods need `req.body._csrf` or `x-csrf-token`; else `onReject` |
| 92-97 | Exports constants and functions |

### Focused structure — `src/repositories/accounts.js`

| Lines | Section |
|---|---|
| 1-14 | Docblock (FR1.1–FR1.4, FR7.2, FR8.2; transactions FR9.3; hashes only NFR1), require `bcryptjs` and `../domain/tokens` |
| 14-20 | `PASSWORD_TOKEN_TTL_MS = 48h`, `PASSWORD_ROUNDS = 10` |
| 22-42 | `DuplicateAccountEmailError`, `AccountValidationError`, `required`, `toNullable`, `isUniqueViolation` |
| 44-53 | `mapUserRow(row)` — camelCase + `hasPassword` boolean |
| 59-128 | `createClientAccount(db, data)` — one transaction inserts client (or marks existing), owner user, hashed password token; returns `{client, user, passwordToken: {token, expiresAt}}`; translates unique violation to `DuplicateAccountEmailError` |
| 131-135 | `markClientCompany(db, clientId)` |
| 138-157 | `findUserByClientId`, `findUserByEmail` (COLLATE NOCASE) |
| 159-165 | `findPasswordHash(db, userId)` |
| 167-175 | `setPassword(db, userId, plainPassword)` — requires >=10 chars, `bcrypt.hashSync`, updates `password_hash`/`password_set_at` |
| 182-204 | `issuePasswordToken(db, userId, opts)` — deletes unused tokens for the user, inserts new hashed token with TTL, in one transaction; returns raw token once |
| 206-215 | `describePasswordToken(db, userId, opts)` — live token's `createdAt`/`expiresAt` only |
| 217-239 | `findPasswordToken(db, rawToken, opts)` — hash lookup joined to users, requires `used_at IS NULL` and `expires_at > now`; returns `{userId, email}` |
| 241-278 | `consumePasswordToken(db, rawToken, opts)` — transaction reads the live row, updates `used_at` with `used_at IS NULL` guard, returns `{userId, email, clientId}` or null |
| 280-308 | `rotateApiKey`, `describeApiKey`, `findClientByApiKey` |
| 310-348 | Exports (all functions and two error classes) |

### Focused dependency adjacency

```
src/app.js                 -> ./domain/csrf (requireCsrf), ./domain/throttle (createLoginThrottle),
                              ./routes/auth (authRoutes), ./routes/staff, ./routes/accounts,
                              ./routes/client, ./routes/api, ./views/notFound; express, node:path
src/routes/auth.js         -> express, ../repositories/accounts, ../domain/session,
                              ../domain/csrf (tokenForRequest), ../domain/throttle (BLOCKED_MESSAGE),
                              ../views/login, ../views/console/signIn, ../views/console/setPassword
src/domain/csrf.js         -> node:crypto, ./session (parseCookies, cookie name constants)
src/repositories/accounts.js -> bcryptjs, ../domain/tokens (generateOneTimeToken, generateApiKey,
                              hashToken, prefixOf); receives db
src/views/console/setPassword.js -> ../layout (escapeHtml), ../../domain/parameters (defaults),
                              ./layout (consoleLayout)
test/auth-domain.test.js   -> ../src/domain/tokens, ../src/domain/csrf, ../src/domain/throttle, ../src/domain/session
test/client-routes.test.js -> ../src/repositories/accounts, ../src/repositories/entitlements,
                              ../src/repositories/configuration, ../src/domain/session,
                              ../src/domain/throttle, ./http-helpers, ./helpers
```

No circular dependency appears among the focused files. `src/domain/csrf.js -> src/domain/session.js` is a one-way edge; `src/views/console/setPassword.js` is a pure view builder with no I/O.

### Focused code-pattern observations

- **CSRF token plumbing**: views that post forms receive a `csrfToken` string and render `<input type="hidden" name="_csrf" value="${escapeHtml(csrfToken)}" data-testid="...-csrf-input" />` (verified pattern in `login.js`, `signIn.js`, `account.js`, console views). `setPasswordPage` is the sole exception in the focused flow.
- **Transactions for multi-row writes**: `createClientAccount`, `issuePasswordToken` and `consumePasswordToken` all wrap their work in `db.transaction` (`accounts.js:73, 193, 252`).
- **Token secrecy**: only SHA-256 hashes are stored (`hashToken`), the raw token is returned once to the staff page and presented once by the owner.
- **Spanish copy in constants**: all error messages live as module-level constants in `src/routes/auth.js:30-36`.

## Not Project Code

Left unlisted and unopened by this knowledge base: `.aidlc/` (engine install), `aidlc/`
(AI-DLC workspace), `.opencode/`, `.pi/`, `node_modules/`, `data/` (the SQLite file and its
WAL), `.git/`, and the AI-DLC-marked sections of `AGENTS.md`, `.gitignore`,
`.gitattributes` and `opencode.json`. `.env` was not opened either: it holds live secrets
that `.env.example` documents instead.

## Cross-References

- Component responsibilities: `component-inventory.md`
- Routes and inputs: `api-documentation.md`
- Layer diagram and request lifecycle: `architecture.md`
