# Code Summary — Client Administration Panel

Stage-level implementation of the whole panel (zero-Unit express workflow). Built from
`code-generation-plan.md` and the approved unit-test instructions, with the
`test-after` / Minimal Testing Contract: each layer was implemented, then its tests were
written and run.

## What was built

A standalone Spanish-language panel for Atlantis-Nexus prospects: one shared staff
sign-in, a client list with text search and status filter, create / edit / delete with a
confirmation step, per-client Nexus service interests drawn from a twelve-entry seeded
catalogue, and one local SQLite file. No Nexus microservice is called.

Run path: `npm install && npm start` → `node src/server.js`. No bundler, transpiler or
code-generation step (NFR1, NFR4).

## Files created

| File | Purpose |
|---|---|
| `package.json` | name `an-clients-test`, `start`, `test`, three runtime dependencies |
| `.env.example` | the five documented environment variables |
| `src/server.js` | entry point: configuration from the environment, opens the database, listens on `PORT` |
| `src/app.js` | `createApp({ db, config })`, all routes, boundary validation, sign-in routes, 404 and error handlers |
| `src/db/index.js` | SQLite open/schema/pragmas, the `SERVICES` source list, idempotent seeding |
| `src/repositories/clients.js` | `listClients`, `getClient`, `createClient`, `updateClient`, `deleteClient`, `setClientServices`, `listServices`, `DuplicateEmailError` |
| `src/domain/validation.js` | `validateClient` — field-level Spanish errors, status normalisation |
| `src/domain/session.js` | `verifyPassword`, `signSession`, `readSession`, `requireAuth`, cookie serialisation |
| `src/views/layout.js` | HTML shell, `escapeHtml`, `formatDate`, status labels |
| `src/views/login.js` | sign-in page |
| `src/views/list.js` | client list, filters, empty state |
| `src/views/form.js` | create and edit form with service checkboxes |
| `src/views/detail.js` | detail page and the delete confirmation page |
| `src/views/notFound.js` | "not found" page and the internal error page |
| `src/public/styles.css` | one short plain-CSS stylesheet |
| `test/helpers.js` | `makeTempDir`, `removeTempDir`, `makeClient` fixtures |
| `test/index.js` | test entry point that loads every suite (see the deviation note) |
| `test/db.test.js` | database layer: schema, seeds, constraints, cascade |
| `test/clients-repository.test.js` | repository round-trip, filters, duplicate email, service set |
| `test/validation.test.js` | form validation rules |
| `test/session.test.js` | password check, signed cookie, tampering/expiry, `requireAuth` |
| `test/routes.test.js` | HTTP behaviour on an ephemeral port |
| `test/views.test.js` | escaping, Spanish labels, service empty state, page containers |
| `README.md` | what the panel is, configuration, hash creation, run/test commands, data location |

Runtime-created, never committed: the `data/` directory and the SQLite file (plus its
WAL companions), at `DB_PATH`.

## Decisions taken

- **`better-sqlite3` over a database server** — synchronous, embedded, one file; a single
  process with no external service (NFR1, FR9.1). WAL mode and `foreign_keys = ON` are set
  on open so deletes cascade and the list stays responsive to 1,000 rows (NFR2).
- **`bcryptjs` for the password** — hash comparison against `ADMIN_PASSWORD_HASH`, nothing
  plain in the repository (FR1.2, NFR3); no user table and no registration flow.
- **Signed cookie session instead of a session store** — an HMAC-SHA256 over the payload
  with an absolute expiry, `HttpOnly` + `SameSite=Lax`, secret from configuration (NFR3).
  A tampered, foreign-signed or expired value is refused.
- **Case-insensitive email uniqueness** — the unique index is declared `COLLATE NOCASE`
  so `A@B.COM` cannot be created beside `a@b.com` (FR3.3); the violation surfaces as
  `DuplicateEmailError` and the route turns it into a Spanish message.
- **Catalogue in code** — `SERVICES` in `src/db/index.js` is the single source; seeding
  upserts on `services.name` and refreshes `sort_order`, so a restart neither duplicates
  nor reorders, and a service added to the list is selectable after a restart with every
  existing client selection intact (FR7.2, FR7.3).
- **Views as template strings** — no template engine, no build step (NFR4); every
  interpolated value passes through the single `escapeHtml` helper in `views/layout.js`.
- **Two-step delete** — `GET /clients/:id/delete` renders the confirmation, only
  `POST /clients/:id/delete` removes the record (FR5.1).
- **Authentication fence** — `/login`, `POST /login`, `POST /logout` and `/public/*` are
  the only routes registered before `requireAuth`; every panel route sits behind it
  (FR1.1). No route bypasses it.
- **`data-testid` on every interactive element and page container**, using semantic names
  (`login-form`, `client-form-name-input`, `client-delete-confirm-button`, …).

## Tests written and executed

Command (run from the workspace root, exactly as recorded in
`unit-test-instructions.md`):

```
node --test test/
```

Final result of that command: **28 tests, 28 pass, 0 fail** across six files
(`db` 4, `clients-repository` 5, `validation` 4, `session` 4, `routes` 7, `views` 4).
`npm test` runs the same command.

Failing runs encountered while building, each fixed before continuing:

1. `db.test.js` — the schema assertion counted SQLite's internal `sqlite_sequence`
   table; the query now excludes `sqlite_%` names.
2. `views.test.js` — the `storedClient` fixture applied `services: []` after its
   overrides, so the "with services" case rendered the empty state; the spread order was
   corrected.

No test is written but unexecuted: every suite above ran in the final green run.

## Deviations from the plan, and why

- **Views were implemented before the route tests.** Plan Step 9 (routes) was followed by
  Step 11 (views) and then Step 10 (route tests), because route tests render real pages;
  the layer order "implement, then test that layer" holds for both layers.
- **`test/index.js` was added.** On this Node release (`v22.23.4`) `node --test test/`
  resolves its argument as a module path, so a bare directory only works when that
  directory exposes an entry file. `test/index.js` is that entry — it `require`s each
  suite — so the command recorded in `unit-test-instructions.md` runs the whole set.
  Without it the recorded command fails with `MODULE_NOT_FOUND`.
- **`test/helpers.js`** is named by the unit-test instructions (fixtures), not by the plan.

## Traceability

`traceability.json` for this stage was written with
`aidlc engine sensor-traceability --stage code-generation --write-upstream` and then
filled in: all 25 upstream IDs (FR1.1–FR9.2, NFR1–NFR6) are `OK`, each pointing at the
file that implements or tests it. The validating run of
`aidlc engine sensor-traceability --stage code-generation` returned
`{"pass":true,"gaps":[],"orphans":[],"invalid_targets":[],"findings_count":0}`.
