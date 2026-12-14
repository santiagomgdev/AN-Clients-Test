# Architecture Analysis — AN-Clients-Test

## System Overview

The repository holds **one running application** and **one installer program**.

1. **The client administration panel** is a single-process Node.js/Express 4 web
   application that renders Spanish HTML on the server from template literals and
   persists everything in one local SQLite file through the synchronous
   `better-sqlite3` driver. It has no client-side JavaScript, no bundler, no build
   step, no ORM, no template engine and no external service of any kind.
2. **`pi-aidlc-init.sh`** is an imperative shell bootstrap that provisions a folder with
   the AI-DLC engine plus the pi harness surfaces. It is tooling, unrelated to the panel,
   and is documented in its own section below.

## Architectural Style

**Monolithic, layered, server-rendered MVC-minus-the-controller-framework**, deployed as
one process. Evidence:

- One `package.json` (`an-clients-test`, `private: true`, `type: commonjs`), one entry
  point `src/server.js:1-82`, one `listen` call (`src/server.js:60`).
- Four explicit layers, each a folder or file, with dependencies pointing one way:
  `src/server.js` (composition root) → `src/app.js` (HTTP/routes) → `src/repositories/`
  (data access) → `src/db/` (schema and connection), with `src/domain/` (rules) and
  `src/views/` (rendering) hanging off the HTTP layer.
- **Dependency injection at the composition root, not module-level singletons**:
  `createApp({ db, config })` receives both (`src/app.js:239-241`), and every repository
  function takes the open `db` as its first argument (`src/repositories/clients.js:72,
  101, 111, 139, 167, 176`). This is what makes the 28 tests able to run each suite
  against its own throwaway database.
- No router module split, no service layer, no middleware folder: all 11 routes live in
  `src/app.js`, and the three middleware are registered inline (`src/app.js:242-248`).
- No framework for the "view": six modules export one function each that returns an HTML
  string (`src/views/*.js`).

## Runtime Components and Layering

```mermaid
flowchart TD
    Env["Environment: PORT, SESSION_SECRET, ADMIN_USER, ADMIN_PASSWORD_HASH, DB_PATH"] --> Server["src/server.js (composition root)"]
    Server --> Config["readConfig()"]
    Server --> OpenDb["src/db/index.js openDatabase()"]
    OpenDb --> Sqlite["SQLite file at DB_PATH, WAL"]
    Server --> App["src/app.js createApp({db, config})"]
    App --> Mw["Middleware: urlencoded, /public static, requireAuth"]
    App --> Routes["11 route handlers"]
    Routes --> Repo["src/repositories/clients.js"]
    Routes --> Valid["src/domain/validation.js"]
    Routes --> Sess["src/domain/session.js"]
    Routes --> Views["src/views/*.js page builders"]
    Views --> Layout["src/views/layout.js: layout(), escapeHtml(), formatDate()"]
    Layout --> Html["HTML response"]
    Views --> Css["src/public/styles.css via /public"]
    Repo --> OpenDb2["prepared statements"]
    OpenDb2 --> Sqlite
    Sess --> Bcrypt["bcryptjs compareSync"]
```

<!-- Text fallback: server.js reads the five environment variables, opens (and if needed creates and seeds) the SQLite file through db/index.js, builds the Express app with createApp({db, config}) and listens on PORT. Inside the app: urlencoded body parsing, a static mount for src/public, a requireAuth middleware applied to everything after the three sign-in routes, then the 11 route handlers. Routes call the repository for data, the validation module for form input, the session module for cookie signing and verification, and the view builders for HTML. Every view builder delegates to layout.js, which owns the shell and escapeHtml. The repository is the only module that issues SQL against the SQLite file. -->

## Data Flow

**Read path (list page).** `GET /` → `requireAuth` (`src/app.js:247`) → filter parse from
`req.query.q` / `req.query.status` (`:90-93`) → `repository.listClients` builds a
parameterised `SELECT * FROM clients` with optional `LIKE` and status clauses
(`src/repositories/clients.js:72-99`) → `servicesByClient` attaches each client's
interests in one `IN (…)` query ordered by catalogue position (`:42-62`) → `listPage`
escapes and renders the table (`src/views/list.js:51-86`) → `layout` wraps it in the
Spanish shell (`src/views/layout.js:59-88`).

**Write path (create).** `POST /clients` → body parsed by
`express.urlencoded({extended:false})` (`src/app.js:243`) → `validateClient` normalises
and returns `values` + field `errors` (`src/domain/validation.js:39-60`) → on error a
`400` re-renders the form with the submitted state; on success `repository.createClient`
inserts and returns the row (`src/repositories/clients.js:111-137`), then
`setClientServices` replaces the interest set in its own transaction (`:176-196`) →
`302` to `/?aviso=creado`, and the flash message is decoded from the query string
(`src/app.js:37-40, 24-28`).

**Session flow.** `POST /login` compares the submitted user and the bcrypt hash
(`src/domain/session.js:25-36`), signs a `<base64url payload>.<HMAC-SHA256>` token
(`:43-49`) and sets `panel_session` with `HttpOnly; SameSite=Lax; Max-Age=28800`
(`:98-109`). Every later request re-verifies the HMAC in constant time and the expiry
(`:57-80`) inside `requireAuth`, which also attaches `req.session` (`:132-144`).

## Persistence Model

Three tables, created idempotently from one `SCHEMA` string on every open
(`src/db/index.js:36-71, 99`):

| Table | Columns | Constraints |
|---|---|---|
| `services` | `id`, `name`, `sort_order` | `name` UNIQUE; `sort_order` drives every list order |
| `clients` | `id`, `name`, `company`, `email`, `phone`, `status`, `notes`, `created_at`, `updated_at` | `name` must be non-blank (`CHECK length(trim(name)) > 0`); `status` restricted to `lead/contacted/won/lost`; **unique index on `email COLLATE NOCASE`**; index on `status` |
| `client_services` | `client_id`, `service_id` | composite primary key, both `REFERENCES … ON DELETE CASCADE` |

Connection pragmas: `journal_mode = WAL` and `foreign_keys = ON`
(`src/db/index.js:97-98`) — the second one is what makes the cascade delete real. Twelve
services are seeded by an upsert on `name`, inside a transaction, on every open
(`:73-89`).

## Key Design Decisions

Observed in the code, recorded — not proposed — by this stage:

1. **No build step and no template engine.** Views are template literals returning
   strings, CSS is a single plain stylesheet (`README.md:12-14`, `src/views/*.js`).
   Consequence: the run path is `node src/server.js` exactly, but every page is a string
   concatenation and there is no HTML-validity or syntax-level safety net beyond the one
   escaping helper.
2. **One escaping helper as the only XSS defence.** `escapeHtml` replaces `& < > " '`
   (`src/views/layout.js:28-36`) and is applied to every interpolated stored or submitted
   value in all six view modules. Consequence: correctness depends on discipline, and the
   only automated check is one assertion in `test/views.test.js:36-43`.
3. **Session identity is a signed cookie, not a session store.** HMAC-SHA256 over a
   base64url JSON payload with `exp`, verified with `crypto.timingSafeEqual`
   (`src/domain/session.js:43-80`). Consequence: no server-side state, no revocation —
   and the secret is per-process when `SESSION_SECRET` is unset (`src/server.js:30-37`).
4. **Synchronous SQLite on the request thread.** `better-sqlite3` runs statements
   synchronously; there is no connection pool, no async driver, no transaction spanning
   route steps. Consequence: simple and fast for one process, but `bcrypt.compareSync`
   (`src/domain/session.js:31`) and any large query block the whole event loop.
5. **Composition root injects the database; nothing reaches for global state.**
   `openDatabase` is called once in `start()` (`src/server.js:57`) and handed to
   `createApp`. Consequence: the tests build real app instances against temporary files
   (`test/routes.test.js:22-36`) instead of mocking.
6. **The service catalogue lives in code, not in a screen.** `SERVICES` in
   `src/db/index.js:21-34`, upserted on every open; the README states that adding or
   renaming a service is an edit plus a restart (`README.md:99-106`).
7. **Validation at the HTTP boundary only.** `validateClient` returns `values` and field
   `errors` in one object so the same call serves both the decision and the re-render
   (`src/domain/validation.js:39-60`). The database independently enforces name
   non-emptiness, the status enum and email uniqueness, and
   `SQLITE_CONSTRAINT_UNIQUE` is translated into a domain error
   (`src/repositories/clients.js:14-20, 130-135`).
8. **Read-modify-write for the interest set.** `setClientServices` deletes then re-inserts
   the whole set inside one transaction and silently drops ids not in the catalogue
   (`src/repositories/clients.js:176-196`).

## Improvement Opportunities

Observations only; no decision is taken here.

- Introduce a migration mechanism before the schema changes (there is none — one
  `CREATE TABLE IF NOT EXISTS` block is the whole story).
- Make the client row and its service interests one transaction.
- Add CSRF tokens, security headers and a `Secure`-cookie switch; move the password
  comparison off the request thread or at least throttle `/login`.
- Paginate `listClients`, and attach services with a join instead of one `IN (…)` per page
  of ids.
- Split `src/app.js` (263 lines, 11 routes, 3 helpers) into router modules before adding
  screens, so route growth does not centralise in one file.
- Replace the hand-maintained `test/index.js` suite list with a discovery mechanism.
- Give the repository its first commit, and ignore `node_modules/`, `data/` and `.env`.

## Interaction Diagrams

**1. Sign-in and authenticated list render (the transaction every other page repeats).**

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as Express app (src/app.js)
    participant S as src/domain/session.js
    participant R as src/repositories/clients.js
    participant D as SQLite (better-sqlite3)
    participant V as src/views

    B->>A: GET /
    A->>S: requireAuth middleware, read panel_session cookie
    S-->>A: null (no valid signature) -> 302 to /login
    B->>A: GET /login
    A->>V: loginPage({})
    V-->>B: Spanish sign-in form
    B->>A: POST /login (username, password)
    A->>S: verifyPassword(password, ADMIN_PASSWORD_HASH)
    S-->>A: bcrypt compareSync true
    A->>S: signSession(user, SESSION_SECRET)
    S-->>A: payload.signature
    A-->>B: 302 / plus Set-Cookie panel_session (HttpOnly, SameSite=Lax, Max-Age 28800)
    B->>A: GET / with cookie
    A->>S: readSession -> HMAC verify -> exp check
    S-->>A: {user, exp}
    A->>R: listClients(db, {search, status})
    R->>D: SELECT * FROM clients WHERE ... ORDER BY name COLLATE NOCASE
    D-->>R: rows
    R->>D: SELECT client_services JOIN services ... IN (ids) ORDER BY sort_order
    D-->>R: selected services per client
    R-->>A: clients with services
    A->>V: listPage({clients, filters, flash})
    V-->>B: HTML table wrapped in the Spanish layout
```

<!-- Text fallback: A browser requests the list. The requireAuth middleware reads the panel_session cookie, verifies its HMAC signature and expiry, and redirects to /login when either check fails. The sign-in page is the only page rendered without a session. A successful POST /login compares the submitted password with the configured bcrypt hash, signs a new session token and answers 302 to / with a HttpOnly, SameSite=Lax cookie. The authenticated list request re-verifies the cookie, then the repository runs one parameterised SELECT over clients with the optional search and status clauses, followed by one query that joins client_services and services for the returned ids. The view layer escapes every value and renders the table inside the shared layout. -->

**2. Create-a-client transaction across HTTP, domain, persistence and view layers.**

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as Express app
    participant Val as src/domain/validation.js
    participant R as src/repositories/clients.js
    participant D as SQLite
    participant V as src/views/form.js

    B->>A: GET /clients/new
    A->>R: listServices(db)
    A->>V: formPage({mode: create, services, errors: {}})
    V-->>B: empty form, status preselected to lead
    B->>A: POST /clients (name, company, email, phone, status, notes, serviceIds[])
    A->>Val: validateClient(body)
    alt name blank or email missing/malformed
        Val-->>A: {errors, isValid: false}
        A-->>B: 400 plus form re-rendered with per-field Spanish messages
    else valid
        Val-->>A: {values, isValid: true}
        A->>R: createClient(db, values)
        R->>D: INSERT INTO clients ...
        alt email already taken
            D-->>R: SQLITE_CONSTRAINT_UNIQUE
            R-->>A: DuplicateEmailError
            A-->>B: 409 plus form re-rendered with the duplicate-email message
        else inserted
            R->>D: SELECT the new row
            R-->>A: created client
            A->>R: setClientServices(db, id, values.serviceIds)
            R->>D: BEGIN, DELETE client_services, INSERT each known id, COMMIT
            A-->>B: 302 /?aviso=creado
        end
    end
```

<!-- Text fallback: The create form is rendered from the seeded catalogue with the status list. On submit the app validates the body first: a blank name, or a missing or malformed email, returns HTTP 400 and re-renders the same form with Spanish per-field messages while keeping what the user typed. When validation passes, the repository inserts the row and returns the stored client; a unique-index collision on the case-insensitive email is translated into a domain error and answered with HTTP 409 and the duplicate-email message. Only then does the service-interest set get replaced, in its own transaction, and the browser is redirected to the list with a flash code in the query string. -->

**3. Delete, including the confirmation step and the cascade.**

```mermaid
flowchart TD
    L["List or detail page"] --> G["GET /clients/:id/delete"]
    G --> P{"parseId and getClient"}
    P -->|not found| NF["404 client-not-found-page"]
    P -->|found| C["confirmDeletePage (Sí, eliminar / Cancelar)"]
    C -->|Cancelar| Dt["GET /clients/:id"]
    C -->|Sí, eliminar| POST["POST /clients/:id/delete"]
    POST --> Del{"deleteClient returns changes > 0"}
    Del -->|false| NF
    Del -->|true| Cas["client_services rows removed by ON DELETE CASCADE (foreign_keys = ON)"]
    Cas --> Red["302 /?aviso=eliminado"]
```

<!-- Text fallback: Deletion is a two-step transaction. The GET renders a confirmation page and changes nothing. The POST re-parses the id, deletes the row and reports whether anything was removed; zero changes or an unparsable id renders the 404 page. Because foreign keys are enabled on the connection, the client_services rows for that client disappear with it. Success redirects to the list with the "eliminado" flash code. -->

## The Installer (separate subsystem)

`pi-aidlc-init.sh` (158 lines) is a fail-fast (`set -euo pipefail`) four-step pipeline
with no runtime relationship to the panel:

```mermaid
flowchart LR
    Dev["Developer shell"] --> Script["pi-aidlc-init.sh"]
    Script --> GitCli["git init (when .git absent)"]
    Script --> AidlcCli["aidlc config --harness opencode --yes (env sanitised)"]
    AidlcCli --> EngineTree[".aidlc/ engine tree, aidlc/ workspace, opencode.json, .opencode/"]
    Script --> TemplatePi["template .pi/ (--from, default parent repo)"]
    TemplatePi --> PiSurfaces[".pi/settings.json, prompts/aidlc.md, extensions/aidlc.ts"]
    EngineTree --> Persona["Persona Converter (embedded python3)"]
    Persona --> PiAgents[".pi/agents/*.md"]
    Script --> AgentsMd["AGENTS.md pi host-surfaces section"]
    PiSurfaces --> PiHarness["pi harness runtime"]
    PiAgents --> PiHarness
    AgentsMd --> PiHarness
```

<!-- Text fallback: The developer runs the script with a target folder and an optional template folder. It creates a git repository when the target has none, then runs aidlc config with the opencode harness under a stripped environment, which writes the engine tree, the record workspace and the opencode scaffolding. It copies the template's three pi surface files into the target's .pi/, runs an embedded python3 converter over the freshly installed .aidlc/agents/*.md to regenerate .pi/agents/*.md, and appends a pi host-surfaces section to AGENTS.md when that heading is absent. Those three outputs together are what the pi harness loads. -->

## Focused Scan Update — Client Password Setup (2026-12-14)

This focused run verified the current shape of the password-setup flow and its CSRF layer; the prior architecture prose above is preserved for the rest of the application.

### Current composition root and middleware order (`src/app.js`, 70 lines)

`createApp({ db, config, throttle = createLoginThrottle() })` (`src/app.js:31`) now delegates routing to five routers:

1. `app.disable('x-powered-by')` (`:36`)
2. `express.urlencoded({ extended: false })` (`:37`) — form bodies only
3. `express.static('/public' → src/public, { maxAge: '1h' })` (`:38`)
4. **Global CSRF middleware** `requireCsrf({ secret, onReject })` (`:40-47`) — rejects any non-safe request without a valid token with `403` + `forbiddenPage()`
5. `app.use('/api', apiRoutes({ db }))` (`:51`)
6. `app.use(authRoutes({ db, config, throttle }))` (`:52`) — staff sign-in, client sign-in, and `/consola/clave/:token`
7. `app.use('/consola', clientRoutes({ db, config }))` (`:53`)
8. `app.use(accountRoutes({ db, config }))` (`:54`)
9. `app.use(staffRoutes({ db, config }))` (`:55`)
10. 404 catch-all (`:57-60`) and 500 error handler (`:61-66`)

The password-link route is registered in `authRoutes` at the root mount *before* the `/consola` client router (`:52-53`), so no route-order conflict exists; only the global CSRF middleware stands in front of it.

### CSRF mechanism (`src/domain/csrf.js`)

- `csrfTokenFor(sessionValue, secret)` (`:28-35`) = `HMAC-SHA256(secret, "csrf:" + sessionValue)` base64url; anonymous requests bind to `''`.
- `bindingValue(req)` (`:52-57`) reads the client cookie `panel_client_session` or the staff cookie `panel_session`, falling back to `''`.
- `tokenForRequest(req, secret)` (`:60-62`) derives the token a page must embed for the request's own session.
- `verifyCsrfToken` (`:44-51`) performs a length check then `crypto.timingSafeEqual`.
- `requireCsrf` (`:69-90`) lets `GET`/`HEAD`/`OPTIONS` through and otherwise reads `req.body._csrf ?? req.headers['x-csrf-token']`; a missing or wrong token calls `onReject` (403).

### Password-setup interaction (as coded, including the defect)

```mermaid
sequenceDiagram
    participant Staff as Staff browser
    participant S as src/routes/accounts.js + views/account.js
    participant D as SQLite
    participant Owner as Owner browser
    participant A as Express app + requireCsrf
    participant Auth as src/routes/auth.js
    participant Acc as src/repositories/accounts.js
    participant V as src/views/console/setPassword.js

    Staff->>S: POST /accounts or POST /clients/:id/password-link
    S->>Acc: createClientAccount / issuePasswordToken
    Acc->>D: INSERT clients/users/password_setup_tokens (transaction)
    S-->>Staff: password-link-page with absolute URL /consola/clave/{token} (shown once)
    Owner->>A: GET /consola/clave/{token}
    A->>Auth: route handler (GET is safe)
    Auth->>Acc: findPasswordToken(db, token) -> used_at NULL and expires_at > now
    Acc-->>Auth: {userId, email} or null (410)
    Auth->>V: setPasswordPage({token, email}) (no csrfToken passed)
    V-->>Owner: HTML form with password + passwordConfirm, NO _csrf field
    Owner->>A: POST /consola/clave/{token} (password, passwordConfirm)
    A->>A: requireCsrf -> body._csrf undefined -> onReject 403 forbiddenPage
    A-->>Owner: 403 Forbidden (handler never reached; password not stored)
```

<!-- Text fallback: Staff create a client account or reissue its link; the repository writes the company, owner user and hashed one-time token in one transaction and the staff page shows the absolute /consola/clave/{token} URL once. The owner opens GET /consola/clave/{token}, a safe GET, and the auth router validates the token (unused and unexpired, 48-hour TTL). The rendered set-password page contains only password and passwordConfirm fields and no _csrf hidden input. When the owner submits the form, the globally mounted requireCsrf middleware runs before the router, finds no token in the body or x-csrf-token header, and answers 403. The POST handler that would validate the password, consume the token and store the bcrypt hash is never invoked. -->

### Staff-side link issuance and display (skimmed context)

- `absoluteLink(req, token)` (`src/routes/staff.js:69-72`) builds `${req.protocol}://${req.get('host')}/consola/clave/${encodeURIComponent(token)}` — the same path the auth router serves.
- `POST /accounts`, `POST /clients/:id/account` and `POST /clients/:id/password-link` (`src/routes/accounts.js`) render `passwordLinkPage` with that absolute URL and the expiry; the link is shown once (`src/views/account.js:75-94`, `data-testid="password-link-value"`).
- The client detail page shows only the live link's expiry (`describePasswordToken`, `src/repositories/accounts.js:206-215`) and an "Emitir enlace de contraseña" form that does carry `_csrf` (`src/views/account.js:115-134`).

### Note on the prior improvement list

The prior store's bullet "Add CSRF tokens…" has since been implemented for most forms (see `src/domain/csrf.js` and the `_csrf` inputs in `login.js`, `form.js`, `detail.js`, `console/*.js`, `account.js`); the focused run found exactly one form — the public set-password page — that was left without the hidden field.

## Cross-References

- Route-by-route contract (inputs, status codes, failure modes): `api-documentation.md`
- Module internals, file classes, line ranges: `code-structure.md`
- Component responsibilities and dependency list: `component-inventory.md`
- Versions of every runtime and library: `technology-stack.md`
- Debt that the architecture above produces: `code-quality-assessment.md`
