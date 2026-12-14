# Code Summary — Atlantis-Nexus Client Console

Stage-level implementation of the `code-generation` stage for intent
`261211-client-console` (express scope, zero-Unit, `test-after` / Minimal
strategy). The existing Express + SQLite panel was extended in place; nothing was
rebuilt from scratch and no dependency was added.

- Requirements: `inception/requirements-analysis/requirements.md` (FR1–FR9, NFR1–NFR8)
- Plan: `construction/code-generation/code-generation-plan.md` (16 steps, all completed)
- Traceability: `construction/code-generation/traceability.json` (38 upstream IDs, sensor `traceability` **passed**)

## What the increment adds

One application with two roles:

- **Staff** keep the eleven existing panel routes, unchanged, and gain client-company
  accounts, one-time password links, API keys and entitlement revocation.
- **Clients** sign in at `/consola/entrar`, see only their own company, activate or
  deactivate the twelve products, edit six typed configuration parameters with a live
  theme preview, publish numbered revisions, roll back, and read their entitlement
  history.
- **Consumers** read `GET /api/v1/config` with a per-company API key and receive the
  published values only.
- **The database** is now owned by an ordered, transactional migration ledger.

## Files created

| File | Purpose |
|---|---|
| `src/db/catalogue.js` | The twelve-product catalogue and its idempotent seed (shared by migration 1) |
| `src/migrations/index.js` | Ordered migrations, `schema_migrations` ledger, one transaction per step (FR9.1–FR9.3) |
| `src/repositories/accounts.js` | Company + owner creation, one-time password links, API keys (FR1.1, FR1.2, FR7.2) |
| `src/repositories/entitlements.js` | Products, activation state and the event history in one transaction (FR3) |
| `src/repositories/configuration.js` | Overrides, draft, publish, revisions, rollback (FR4.3, FR4.4, FR6) |
| `src/domain/parameters.js` | The six typed parameters, their rules and the layered resolver (FR4.1–FR4.4) |
| `src/domain/tokens.js` | Token/API-key generation, SHA-256 hashing, constant-time compare, prefix (NFR1) |
| `src/domain/csrf.js` | Session-bound CSRF token and the rejecting middleware (NFR2) |
| `src/domain/throttle.js` | Five-failure / ten-minute sign-in counter with an injectable clock (FR1.3, NFR3) |
| `src/routes/staff.js` | The eleven existing staff routes plus the helpers the staff routers share (FR8.1) |
| `src/routes/accounts.js` | Staff actions on a client: account creation, password link, API key, revoke (FR1.1, FR1.2, FR3.3, FR7.2, FR8.2, FR8.3) |
| `src/routes/client.js` | The console: home, products, configuration, preview, revisions, history, sign-out |
| `src/routes/auth.js` | Staff sign-in, client sign-in and the one-time password page |
| `src/routes/api.js` | `GET /api/v1/config`, authenticated by API key (FR7) |
| `src/views/console/layout.js` | The console shell, theme variables, navigation and the console 404 |
| `src/views/console/home.js` | Console home |
| `src/views/console/products.js` | Twelve products, state and activate/deactivate forms |
| `src/views/console/configuration.js` | One field per parameter, effective value, source, reset, field errors |
| `src/views/console/preview.js` | The shell rendered with draft values (FR5.1) |
| `src/views/console/revisions.js` | Revision list, newest first, with changed parameters |
| `src/views/console/revision.js` | One revision, its values and the rollback action |
| `src/views/console/history.js` | Entitlement history |
| `src/views/console/setPassword.js` | The page behind a one-time link |
| `src/views/console/signIn.js` | Client sign-in page |
| `src/views/account.js` | Staff-side account form, one-time link page, account/API-key/entitlement sections |
| `test/http-helpers.js` | Shared harness: ephemeral-port app, signed sessions, CSRF-aware POST |
| `test/*.test.js` (9 new suites) | See "Tests written" below |
| `construction/code-generation/traceability.json` | Requirement → file map validated by the traceability sensor |
| `construction/code-generation/code-summary.md` | This document |

## Files changed

| File | Change |
|---|---|
| `src/app.js` | Became the composition root: body parsing → CSRF → API router → auth router → console router → account router → staff router, one 404 and one error handler |
| `src/db/index.js` | The inline `CREATE TABLE` block became migration 1; `openDatabase` now calls `applyMigrations` |
| `src/domain/session.js` | Two session kinds (`staff`, `client`) with separate cookies and a `kind` claim; `requireSession`/`requireClientAuth` added; existing exports and behaviour preserved |
| `src/repositories/clients.js` | `mapClientRow` exposes `isClient` (FR8.3) |
| `src/views/layout.js`, `login.js`, `list.js`, `form.js`, `detail.js`, `notFound.js` | CSRF hidden inputs on every state-changing form, the client-company badge, the console entry points, the account/API-key/entitlement sections and the 403 page |
| `test/index.js` | Registers the nine new suites (an unregistered suite never runs) |
| `test/helpers.js` | Adds `makeCompanyAccount(overrides)` |
| `test/db.test.js` | **Existing assertion updated** — the table list now includes the console tables and `schema_migrations` |
| `test/routes.test.js` | **Existing helper updated** — `post()` sends a CSRF token bound to the same session |

`package.json` was **not** changed: its `start` script is already
`node --env-file-if-exists=.env src/server.js`, which is exactly what Step 15 asks for.
The person's root files and the `aidlc/`, `.aidlc/`, `.pi/`, `.opencode/` trees were left
as they were, apart from ticking the plan's checkboxes and writing this stage's artifacts.

## Key decisions

1. **Layered parameter resolver.** `resolveEffective(overrides, draft)` walks an ordered
   list of layers — platform default, then client override, then (preview only) the
   draft — and returns `{value, source}` per key. A plan layer can be inserted later
   without touching callers (constraint C2). Values are typed by their declaration and
   serialised to TEXT only at the SQLite boundary, so `false` never becomes the string
   `'false'` in a comparison.
2. **Transactional migrations.** `schema_migrations` is created defensively, each step
   runs with its ledger row inside one `db.transaction`, and migration 1 holds the exact
   previous schema plus an idempotent seed. An existing `data/clients.db` therefore
   upgrades in place (verified by the FR9.2 test, which builds a version-1 database and
   reopens it through the current code).
3. **Publishing is a fold, not a switch.** `publish` folds the draft into the published
   overrides, snapshots all six effective values, and writes nothing when they match the
   newest revision — which is how "no changes, no new revision" is guaranteed. Rollback
   replaces the published layer with a revision's values and appends a new revision;
   history is never rewritten.
4. **Draft edits are only stored where they differ.** The configuration form posts all
   six fields; the route keeps a draft entry only for a value that differs from the
   published effective value. Publishing therefore never turns every parameter into a
   "client override", so FR4.3's source display stays meaningful.
5. **Two session kinds, not one session with a flag.** The staff cookie and the client
   cookie have different names, and the signed payload carries `kind` plus (for clients)
   `userId` and `clientId`. `requireSession('client')` refuses a staff cookie and vice
   versa (FR2.3). The company of a request comes from that signed payload and never from
   the URL or the body (FR2.1).
6. **CSRF by HMAC, synchronizer style.** The token is `HMAC-SHA256(secret, "csrf:" + session
   cookie value)`, compared with `timingSafeEqual`. It is bound to one session, unforgeable
   without the secret, and readable only by the page that renders it. Anonymous requests
   (the sign-in form) bind to the empty value, which is still unforgeable. Every
   non-`GET` request is checked before any router runs; a rejection is a 403 that writes
   nothing.
7. **Secrets are hashes.** One-time links and API keys are 256-bit random values stored
   as SHA-256 hashes; the raw value is rendered exactly once (FR1.2, FR7.2). API keys are
   looked up by hash and compared in constant time; rotating revokes the previous row in
   the same transaction, so the old key finds nothing (a partial unique index keeps one
   live key per company).
8. **Split routers, self-guarding.** `src/app.js` is 70 lines of composition; each router
   mounts its own authentication middleware as its first layer, so there is no route
   outside a guard (FR8.1 behaviour preserved). The panel's own file keeps just the
   eleven original routes (264 lines, the size it had before); the actions this
   increment adds to a client sit in `src/routes/accounts.js` (168 lines), so no file
   became the monolith the increment removed.
9. **Views stay pure and escaped.** Every console page is a function of already-resolved
   state, interpolates only through the existing `escapeHtml`, carries Spanish copy and
   stable `data-testid` values, and takes its title and colours from the effective
   configuration — which is why the preview is the same shell with the draft as the last
   layer, not a second renderer.

## Run notes (kept out of the person's `README.md`)

- **Start**: `npm start` → `node --env-file-if-exists=.env src/server.js`. The app reads
  `.env` when present and starts without it: `SESSION_SECRET` is generated per process
  with a warning, and `ADMIN_PASSWORD_HASH` unset simply refuses staff credentials. No
  new environment variable is required by this increment.
- **Existing database**: starting the application against an existing `data/clients.db`
  applies migration 2 on open (three `CREATE TABLE`s groups plus
  `ALTER TABLE clients ADD COLUMN is_client`, all inside a transaction). Existing
  clients, services and interests are kept; `is_client` defaults to 0. This was **not**
  run against the person's file during the stage — only against freshly created and
  version-1 databases in the test suite — so the first real start performs it.
  Take a copy of `data/clients.db` first if you want a rollback point.
- **URLs**: staff at `/` and `/clients/*`; console at `/consola`, sign-in at
  `/consola/entrar`, password link at `/consola/clave/:token`; API at `/api/v1/config`
  with `X-API-Key: <key>` or `Authorization: Bearer <key>`.
- **Handing over a password link**: no email is sent (constraint C3). Staff see the full
  link once after creating the account or reissuing it from the client detail page; the
  page then shows only that a link is live and when it expires.
- **Tests**: `node --test test/` (identical to `npm test`). Every suite must be registered
  in `test/index.js`; the nine new suites are.
- **Rejected value behaviour**: an invalid configuration submission re-renders with the
  Spanish field error and writes nothing; a rejected draft therefore leaves the previous
  draft untouched.

## Tests written

`node --test test/` — **86 tests, 86 pass, 0 fail** (28 pre-existing kept green + 58 new).

| Suite | Tests | Layer | Requirements |
|---|---|---|---|
| `db` (existing) | 4 | Data model | FR7.2, FR9.1 (table list updated for the new schema) |
| `migrations` (new) | 4 | Data model | FR9.1, FR9.2, FR9.3 |
| `clients-repository` (existing) | 5 | Repository | FR2.2, FR3.3, FR7.1 |
| `accounts-repository` (new) | 6 | Repository | FR1.1, FR1.2, FR7.2, FR8.3, FR9.3, NFR1 |
| `configuration-repository` (new) | 6 | Repository | FR2.2, FR4.4, FR6.1–FR6.4, FR9.3 |
| `validation` (existing) | 4 | Business logic | FR3.2, FR6.2, FR6.3 |
| `parameters` (new) | 7 | Business logic | FR4.1–FR4.4, FR5.1, FR5.2, FR6.1, FR6.2 |
| `session` (existing) | 4 | Business logic | FR1.1, FR1.2, NFR3 |
| `auth-domain` (new) | 7 | Business logic | FR1.2, FR1.3, FR2.1, FR2.3, NFR1, NFR2, NFR3 |
| `routes` (existing) | 7 | API | FR1.1, FR1.2, FR2.1, FR3.1, FR4.1, FR5.1, FR8.1 |
| `client-routes` (new) | 7 | API | FR1.3, FR1.4, FR2.2, FR2.3, FR3.2, FR8.1, NFR2, NFR3 |
| `staff-routes` (new) | 7 | API | FR1.1, FR1.2, FR3.3, FR7.2, FR8.2, FR8.3, NFR2 |
| `api-config` (new) | 6 | API | FR7.1, FR7.2, FR7.3 |
| `views` (existing) | 4 | Frontend | FR6.2, FR7.1, NFR6 |
| `console-views` (new) | 8 | Frontend | FR3.1, FR3.2, FR3.4, FR4.2–FR4.4, FR5.1, FR5.2, FR6.1, FR6.3, NFR6 |

Notable cases: a failing migration step rolls back and records nothing; a version-1
database keeps every row through migration 2; a publish interrupted by a database trigger
leaves no partial revision and keeps the draft; the sixth sign-in attempt is refused even
with the right password; a POST without a CSRF token is refused and writes nothing; another
company's revision id renders the console 404 with none of its data; a rotated API key
answers 401 while the new one answers 200; a draft value never reaches `/api/v1/config`.

## Tests not executed, and known gaps

- **NFR5 (latency under 1,000 companies, `/api/v1/config` under 200 ms at the median)** is
  not asserted here: the approved unit-test instructions put it in Build and Test. The
  traceability row is `Deferred` with that reason. Every statement the console runs uses an
  index or a primary key (users by email, tokens and keys by hash, revisions by
  client + number, events by client + created_at), so no query scans the `clients` table.
- **Secure cookies** remain `secureCookies: false` in `server.js`, as before this
  increment. TLS termination is out of scope; when the deployment sets it, every cookie
  helper already accepts the flag.
- **`data/clients.db` was not migrated during this stage** (see run notes); the FR9.2 test
  covers the equivalent upgrade path on a disposable database.
- No test was written and skipped, and no test was disabled.
