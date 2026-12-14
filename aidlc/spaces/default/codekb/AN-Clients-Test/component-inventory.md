# Component Inventory — AN-Clients-Test

Fourteen logical components in two subsystems. Names below are the stable identifiers used
by every other artifact and by `analyzed.components` in
`reverse-engineering-timestamp.md`.

**Panel subsystem** (9): `src/server.js`, `src/app.js`, `src/db/index.js`,
`src/repositories/clients.js`, `src/domain/validation.js`, `src/domain/session.js`,
`Views (src/views/)`, `Stylesheet (src/public/styles.css)`, `Test Suite (test/)`.
**Harness subsystem** (5, one of which is the script itself): `pi-aidlc-init.sh`,
`Engine Tree Initializer`, `pi Surface Installer`, `Persona Converter`,
`AGENTS.md Host-Section Writer`.

The two subsystems do not import or invoke each other.

---

## Panel Subsystem

### src/server.js

- **Type**: Configuration / composition root (82 lines)
- **Location**: `src/server.js`
- **Responsibility**: The only place process-wide state is created. `readConfig(env)`
  (`:28-54`) reads the five documented variables, applies the defaults (`PORT` 3000,
  `ADMIN_USER` `admin`, `DB_PATH` → `./data/clients.db`, `secureCookies: false`), generates
  a random `SESSION_SECRET` when unset and warns that sessions will not survive a restart
  (`:30-37`), and warns when `ADMIN_PASSWORD_HASH` is empty (`:39-45`). `start()` (`:56-76`)
  opens the database, builds the app, listens, logs the URL and database path, and closes
  both on SIGINT/SIGTERM. `readConfig`, `start` and `DEFAULT_PORT` are exported; `start()`
  runs only under `require.main === module` (`:78-80`), which is what lets the tests import
  the module safely.
- **Depends on**: `node:crypto`, `src/db/index.js` (`openDatabase`, `DEFAULT_DB_PATH`),
  `src/app.js` (`createApp`); environment variables `PORT`, `SESSION_SECRET`,
  `ADMIN_USER`, `ADMIN_PASSWORD_HASH`, `DB_PATH`

### src/app.js

- **Type**: Controller/Handler + Middleware (263 lines)
- **Location**: `src/app.js`
- **Responsibility**: The whole HTTP layer. Holds all **11 route handlers** (3 unauthenticated
  in `loginRoutes`, 8 authenticated in `panelRoutes`), the Spanish message constants, the
  boundary helpers `parseId` / `flashFrom` / `formState` / `getClientOrRespond`, the
  middleware registration order (`:239-262`) and the composition function `createApp`.
  It refuses to build without a database or a session secret (`:239-241`) and disables
  `x-powered-by` (`:242`).
- **Depends on**: `express`, `node:path`, `src/repositories/clients.js`,
  `src/domain/validation.js`, `src/domain/session.js`, all six view modules
- **Consumed by**: `src/server.js`; `test/routes.test.js`
- **Focused scan note (2026-12-14)**: the current `src/app.js` is a 70-line composition root that injects `db`, `config` and `throttle` (`src/app.js:31-33`), mounts global `requireCsrf` (`:40-47`), then delegates to `apiRoutes`, `authRoutes`, `clientRoutes`, `accountRoutes` and `staffRoutes` (`:51-55`). It is re-verified as a deep-analyzed component in this focused run; the prior description above is preserved.

### src/db/index.js

- **Type**: Model/Entity + Configuration (106 lines)
- **Location**: `src/db/index.js`
- **Responsibility**: Owns the schema and the connection. Exports `DEFAULT_DB_PATH`
  (`<repo>/data/clients.db`), the `SERVICES` catalogue of twelve Atlantis-Nexus service
  names (`:21-34`), the `SCHEMA` string with three `CREATE TABLE IF NOT EXISTS` statements
  and two indexes (`:36-71`), `seedServices` (upsert by `name`, in a transaction, `:73-89`)
  and `openDatabase` (mkdir the parent, open, `journal_mode = WAL`, `foreign_keys = ON`,
  execute the schema, seed; `:memory:` skips the filesystem, `:91-106`). It contains **no
  migration mechanism**: the DDL is applied idempotently on every open and cannot evolve an
  existing table.
- **Depends on**: `node:fs`, `node:path`, `better-sqlite3`; `process.env.DB_PATH`
- **Consumed by**: `src/server.js`, `test/db.test.js`, `test/clients-repository.test.js`,
  `test/routes.test.js`

### src/repositories/clients.js

- **Type**: Repository/DAO (202 lines)
- **Location**: `src/repositories/clients.js`
- **Responsibility**: The only module that issues SQL. Exports `STATUSES`, the
  `DuplicateEmailError` class (raised only for `SQLITE_CONSTRAINT_UNIQUE`, `:14-20`),
  `listClients(db, {search, status})` with a parameterised `LIKE`/status filter (`:72-99`),
  `getClient(db, id)` (`:101-109`), `createClient` (`:111-137`), `updateClient`
  (`:139-165`), `deleteClient` (`:167-169`, returns whether a row went),
  `setClientServices(db, id, ids)` (delete-then-insert inside a transaction, ignoring ids
  outside the catalogue, `:176-196`) and `listServices` (`:64-66`). Row→camelCase mapping and
  empty-string→NULL coercion happen here (`:22-40`); `servicesByClient` (`:42-62`) attaches
  interests for many clients in one query.
- **Depends on**: the injected `db` only (no module imports, not even the database module)
- **Consumed by**: `src/app.js`, `src/domain/validation.js` (for `STATUSES`),
  `test/clients-repository.test.js`, `test/routes.test.js`

### src/domain/validation.js

- **Type**: Utility/Helper (domain rule, 62 lines)
- **Location**: `src/domain/validation.js`
- **Responsibility**: Pure form validation with no I/O. Exports `validateClient(input)`
  returning `{values, errors, isValid}`, the Spanish `MESSAGES` constants and
  `EMAIL_PATTERN`. Rules: `name` required after trim; `email` required and shape-checked;
  `status` defaults to `lead` when unknown or absent; `notes` kept verbatim; `serviceIds`
  normalised from the repeated form field to integers (`:20-24, 39-60`).
- **Depends on**: `src/repositories/clients.js` for `STATUSES` only (`:11`) — the one edge
  from the domain layer into the data layer
- **Consumed by**: `src/app.js`, `test/validation.test.js`

### src/domain/session.js

- **Type**: Service/UseCase + Middleware (155 lines)
- **Location**: `src/domain/session.js`
- **Responsibility**: Everything about identity. `verifyPassword` compares against the
  configured bcrypt hash and treats a missing value as "no match, never throw"
  (`:25-36`); `signSession` builds `<base64url {user, exp}>.<HMAC-SHA256 base64url>`
  (`:43-49`); `readSession` verifies signature length, then `timingSafeEqual`, then payload
  shape, then expiry (`:57-80`); cookie helpers add `HttpOnly; SameSite=Lax` and an 8-hour
  `Max-Age` (`:98-121`); `requireAuth` is the middleware that redirects anonymous requests
  and attaches `req.session` (`:132-144`).
- **Depends on**: `node:crypto`, `bcryptjs`
- **Consumed by**: `src/app.js`, `test/session.test.js`, `test/routes.test.js`

### Views (src/views/)

- **Type**: Static/Asset — server-side page builders (429 lines, 6 files)
- **Location**: `src/views/layout.js` (90), `login.js` (35), `list.js` (86), `form.js` (102),
  `detail.js` (82), `notFound.js` (34)
- **Responsibility**: Turn plain objects into complete HTML documents. `layout.js` is the
  kernel: the HTML shell with `lang="es"`, the navigation and footer, the flash paragraph,
  the `escapeHtml` helper that is the **only** XSS defence (`:28-36`), the `Intl` `es-CO`
  date formatter (`:19-24, 39-43`) and the status label map (`:12-17`). Each page module
  exports one pure function (`loginPage`, `listPage`, `formPage`, `detailPage`,
  `confirmDeletePage`, `notFoundPage`, `errorPage`) that returns a document through
  `layout(...)` and stamps a stable `data-testid` container. No file performs I/O.
- **Depends on**: `layout.js` only (page modules); `layout.js` depends on nothing
- **Consumed by**: `src/app.js`, `test/views.test.js`

### Stylesheet (src/public/styles.css)

- **Type**: Static/Asset (304 lines)
- **Location**: `src/public/styles.css`, served at `/public/styles.css` with `maxAge: '1h'`
  (`src/app.js:244`)
- **Responsibility**: The entire visual layer: a `:root` custom-property palette (`:1-11`),
  page shell (header, navigation, footer), cards, filter bar, table, status badges
  (`.estado-won`, `.estado-lost`, `.etiqueta`), buttons (`.boton`, `.boton-peligro`,
  `.boton-secundario`), empty/help/flash/error styling and a services list. 41 class
  selectors, no preprocessor, no framework, and — verified by selector listing — **no
  `@media` breakpoint**, so the layout is desktop-only by construction.
- **Depends on**: nothing
- **Consumed by**: the browser; referenced by `layout.js:66`

### Test Suite (test/)

- **Type**: Test (695 lines, 8 files, 28 test cases)
- **Location**: `test/`
- **Responsibility**: The executable specification, one suite per layer: `db.test.js` (4 —
  schema, seeding idempotence, the `name` CHECK, cascade delete), `clients-repository.test.js`
  (5 — CRUD, search, status filter, duplicate email, interest-set replacement),
  `validation.test.js` (4), `session.test.js` (4 — bcrypt, sign/round-trip, tamper/expiry,
  middleware), `routes.test.js` (7 — real HTTP on an ephemeral port, authenticated by a
  directly signed cookie), `views.test.js` (4 — escaping, Spanish labels, empty-services
  state, page containers). `helpers.js` supplies `makeTempDir`/`removeTempDir` (under
  `test/.tmp/`, inside the project) and `makeClient`. `index.js` is the **manual registry**
  that `require`s every suite, because `node --test test/` resolves a directory as a module
  path on Node 22.
- **Depends on**: `node:test`, `node:assert/strict`, `node:events`, `bcryptjs`, and the
  `src/` modules under test
- **Consumed by**: `npm test` → `node --test test/`
- **Focused scan note (2026-12-14)**: two suites verified deeply in this run — `test/auth-domain.test.js` (161 lines, 7 cases: token hashing/match, API-key prefix, CSRF bind/verify, `requireCsrf` pass/refuse, login throttle, staff/client session separation, client payload validation) and `test/client-routes.test.js` (196 lines, 7 cases: client sign-in + staff-route isolation, cross-company 404, entitlement activate/deactivate, CSRF 403 refusal writes nothing, sixth-attempt throttle, sign-out, staff sign-in regression). The prior description above is preserved for the older suites.

---

## Harness Subsystem (`pi-aidlc-init.sh`)

Five components, all inside `pi-aidlc-init.sh` (158 lines). They are the script's numbered
steps plus its entry point. Unrelated to the panel.

### pi-aidlc-init.sh

- **Type**: CLI entry point (Bash executable, mode 755)
- **Location**: `pi-aidlc-init.sh:1-38, 40-49, 116-151`
- **Responsibility**: Program identity and interface: the header contract (purpose, two
  invocations, four steps, idempotency promise), `set -euo pipefail`, the `die`/`note`
  reporting helpers, argv parsing (`<project-folder>`, `--from`, `-h`/`--help`,
  unknown-option rejection), precondition checks (`aidlc` and `python3` on `PATH`, template
  files present), `TARGET`/`TEMPLATE` canonicalisation, orchestration of steps 1–4, and the
  closing guidance block.
- **Depends on**: the four step components, `git`, `aidlc`, `python3`, coreutils

### Engine Tree Initializer

- **Type**: Installer step, `pi-aidlc-init.sh:51-61`
- **Responsibility**: `git init` when `.git` is absent, then
  `aidlc config --harness opencode --yes` from inside the target with
  `AIDLC_PROJECT_DIR`/`CLAUDE_PROJECT_DIR` stripped, then asserts
  `.aidlc/tools/data/harness.json` exists. Prints "engine tree already present" and skips
  when the tree is there.
- **Depends on**: `git`, `aidlc`, `env`; produces the `.aidlc/agents/*.md` the
  `Persona Converter` reads

### pi Surface Installer

- **Type**: Installer step, `pi-aidlc-init.sh:63-68`
- **Responsibility**: Creates `.pi/prompts`, `.pi/extensions`, `.pi/agents` and copies the
  three template files — `settings.json`, `prompts/aidlc.md`, `extensions/aidlc.ts` —
  overwriting whatever is there.
- **Depends on**: the template `.pi/` resolved by the entry point, `mkdir`, `cp`

### Persona Converter

- **Type**: Code generator (embedded Python 3), `pi-aidlc-init.sh:70-107`
- **Responsibility**: Converts each `.aidlc/agents/*.md` into `.pi/agents/<same name>`:
  regex-splits the YAML frontmatter, flattens a possibly folded `description:`, and writes
  generated frontmatter (`tools: read, write, edit, bash, grep, find, ls`,
  `thinking: medium`, `system-prompt: append`, `auto-exit: true`) above the persona body
  verbatim. Prints the converted count; skips unparsable files silently.
- **Depends on**: Python 3 standard library only (`pathlib`, `re`, `sys`)

### AGENTS.md Host-Section Writer

- **Type**: Documentation writer, `pi-aidlc-init.sh:109-114`
- **Responsibility**: Creates `AGENTS.md` if absent, then appends the
  `## pi host surfaces (not part of AI-DLC's managed block)` section once, **outside**
  AI-DLC's managed block so `aidlc config` can keep refreshing its own block.
- **Depends on**: `printf`, `cat`, `grep -q`

---

## Focused Scan Components — Client Password Setup (2026-12-14)

Components added or re-verified in this focused scan (names are stable identifiers and match `analyzed.components`).

### src/routes/auth.js

- **Type**: Controller/Handler — Express router (172 lines)
- **Location**: `src/routes/auth.js`
- **Responsibility**: Builds `authRoutes({db, config, throttle})` (`:44`) exposing 7 handlers: staff `GET /login` (`:46-49`), `POST /login` (`:51-65`), `POST /logout` (`:67-70`); client `GET /consola/entrar` (`:76-82`), `POST /consola/entrar` (`:84-109`); and the public one-time password link `GET /consola/clave/:token` (`:116-123`, 200/410) and `POST /consola/clave/:token` (`:125-159`, 400/410/302). All rendered pages except `setPasswordPage` receive a `csrfToken` derived by `tokenForRequest(req, config.sessionSecret)` (`:37`). Client sign-in is throttled by email (`:87-92`) and sets a `panel_client_session` cookie (`:102-106`). Exports the router and six Spanish message constants (`:161-171`).
- **Depends on**: `express`, `src/repositories/accounts.js`, `src/domain/session.js`, `src/domain/csrf.js` (`tokenForRequest`), `src/domain/throttle.js` (`BLOCKED_MESSAGE`), `src/views/login.js`, `src/views/console/signIn.js`, `src/views/console/setPassword.js`
- **Consumed by**: `src/app.js` (`:52`); indirectly `test/staff-routes.test.js`, `test/client-routes.test.js`

### src/views/console/setPassword.js

- **Type**: Static/Asset — server-side view builder (62 lines)
- **Location**: `src/views/console/setPassword.js`
- **Responsibility**: Exports `setPasswordPage({token, email, error})` (`:28-60`) and `publicTheme()` (`:16-25`). Renders the Spanish "Define tu contraseña" form (`action="/consola/clave/{encodeURIComponent(token)}"`, fields `password` and `passwordConfirm` with `minlength="10" required`, a submit button, optional account email and error paragraph) through `consoleLayout` with `showNavigation: false`. **Accepts no `csrfToken` and emits no `_csrf` hidden field.**
- **Depends on**: `src/views/layout.js` (`escapeHtml`), `src/domain/parameters.js` (`defaults`), `src/views/console/layout.js` (`consoleLayout`)
- **Consumed by**: `src/routes/auth.js` (`:18`, `:119`, `:122`, `:131`, `:138`, `:146`, `:153`)

### src/domain/csrf.js

- **Type**: Middleware + Utility/Helper (97 lines)
- **Location**: `src/domain/csrf.js`
- **Responsibility**: Session-bound CSRF protection (NFR2). Exports `CSRF_FIELD='_csrf'`, `CSRF_HEADER='x-csrf-token'`, `SAFE_METHODS` (GET/HEAD/OPTIONS), `csrfTokenFor(sessionValue, secret)` (`:28-35`, HMAC-SHA256 over `csrf:<sessionValue>`, base64url), `verifyCsrfToken({token, sessionValue, secret})` (`:43-51`, length check + `timingSafeEqual`), `bindingValue(req)` (`:53-57`, client or staff cookie, else `''`), `tokenForRequest(req, secret)` (`:60-62`) and `requireCsrf({secret, onReject})` (`:69-90`). A safe method passes; an unsafe method needs a valid token in `req.body._csrf` or `x-csrf-token`, otherwise `onReject` is invoked.
- **Depends on**: `node:crypto`, `src/domain/session.js` (`parseCookies`, `CLIENT_SESSION_COOKIE_NAME`, `SESSION_COOKIE_NAME`)
- **Consumed by**: `src/app.js` (`:40-47`), `src/routes/auth.js`, `src/routes/staff.js`, `src/routes/accounts.js`, other routers/views via `tokenForRequest`; `test/auth-domain.test.js`, `test/http-helpers.js`

### src/repositories/accounts.js

- **Type**: Repository/DAO (348 lines)
- **Location**: `src/repositories/accounts.js`
- **Responsibility**: Accounts, one-time password links and API keys. Exports error classes `DuplicateAccountEmailError` and `AccountValidationError`; `createClientAccount(db, data)` (`:59-128`) creates/reuses a client and inserts owner user + hashed token in one transaction; `markClientCompany` (`:131-135`); `findUserByClientId` (`:139-146`), `findUserByEmail` (`:149-157`, case-insensitive), `findPasswordHash` (`:160-164`); `setPassword(db, userId, plain)` (`:167-175`, requires >=10 chars, `bcrypt.hashSync` cost 10); `issuePasswordToken(db, userId)` (`:188-204`, deletes unused tokens then inserts a new hashed 48 h token in one transaction); `describePasswordToken` (`:206-215`, expiry only); `findPasswordToken(db, rawToken)` (`:217-239`, hash lookup with `used_at IS NULL AND expires_at > now`); `consumePasswordToken(db, rawToken)` (`:246-278`, transactional single-use consume); `rotateApiKey`, `describeApiKey`, `findClientByApiKey` (`:280-308`).
- **Depends on**: `bcryptjs`, `src/domain/tokens.js` (`generateOneTimeToken`, `generateApiKey`, `hashToken`, `prefixOf`); receives `db`
- **Consumed by**: `src/routes/auth.js`, `src/routes/accounts.js`, `src/routes/staff.js`, `test/staff-routes.test.js`, `test/client-routes.test.js`

## Component Dependency Summary

```
Panel subsystem
src/server.js
 ├─ readConfig                          (env → config object)
 ├─ src/db/index.js  ──> better-sqlite3 ──> data/clients.db (SQLite, WAL)
 └─ src/app.js
     ├─ express (urlencoded, static, router)
     ├─ src/domain/session.js  ──> bcryptjs, node:crypto   [requireAuth middleware]
     ├─ src/repositories/clients.js ──> db (injected)       [all SQL]
     ├─ src/domain/validation.js ──┐
     └─ Views (src/views/) ────────┴─> layout.js (escapeHtml, formatDate, shell)
                                      └─> Stylesheet (src/public/styles.css)

test/ (Test Suite) ──> src/app.js, src/db/index.js, src/domain/*, src/views/*

Harness subsystem (independent)
pi-aidlc-init.sh
 ├─ Engine Tree Initializer ──> aidlc CLI, git ──> .aidlc/agents/*.md
 ├─ pi Surface Installer ─────> template .pi/  ──> .pi/{settings.json,prompts,extensions}
 ├─ Persona Converter ────────> .aidlc/agents/*.md ──> .pi/agents/*.md
 └─ AGENTS.md Host-Section Writer ──> AGENTS.md (pi section)
```

Focused-flow dependency chain (verified 2026-12-14):

```
src/app.js
 ├─ src/domain/csrf.js ──> node:crypto, src/domain/session.js
 ├─ src/domain/throttle.js
 ├─ src/routes/auth.js ──> src/repositories/accounts.js ──> bcryptjs, src/domain/tokens.js
 │                    ├──> src/domain/session.js
 │                    ├──> src/domain/csrf.js
 │                    ├──> src/domain/throttle.js
 │                    └──> src/views/{login.js,console/signIn.js,console/setPassword.js}
 │                          └─> src/views/console/layout.js ──> src/views/layout.js
 ├─ src/routes/client.js, src/routes/accounts.js, src/routes/staff.js, src/routes/api.js (context)
```

## Not Components of This Repository

Produced by the installer or by AI-DLC itself, therefore named nowhere as components:
`.aidlc/` (engine install), `.opencode/` + `opencode.json` (opencode projection), `.pi/`
(harness surfaces and generated personas), `aidlc/` (AI-DLC workspace), `node_modules/`,
`data/` (runtime data), `.git/`.

## Cross-References

- Line-level internals and dependency adjacency: `code-structure.md`
- Route contracts per component: `api-documentation.md`
- Versions of everything these components call: `technology-stack.md`
