# Code Generation Plan — Client Administration Panel

Stage-level implementation (zero-Unit express workflow: no Units Generation, so this
plan covers the whole panel in one iteration).

Requirements: `inception/requirements-analysis/requirements.md` (FR1–FR9, NFR1–NFR6).
Testing Contract: `test-after`, Minimal strategy — implement each testable layer, then
write and run that layer's tests.

## Summary

- Builds: A standalone client-administration panel — shared staff login, client list with search and status filter, create/edit/delete, per-client Nexus service interests, in Spanish, on Express + SQLite.
- Touches: `package.json`, `src/` (app, db, repositories, domain, views, server), `test/`, `README.md`, `.env.example`
- Tests: about 16 node:test tests across 5 files — one per requirement group, plus a happy-path floor per layer

## Data-model elements this plan names

| Element | Asked for by |
|---|---|
| `clients.id` (integer PK) | Technical key the record needs (FR6.1) |
| `clients.name` (text, required) | FR6.1 |
| `clients.company` (text, optional) | FR6.1 |
| `clients.email` (text, required, unique) | FR6.1, FR3.3 |
| `clients.phone` (text, optional) | FR6.1 |
| `clients.status` (text, `lead`/`contacted`/`won`/`lost`, default `lead`) | FR6.2 |
| `clients.notes` (text, optional) | FR6.3 |
| `clients.created_at`, `clients.updated_at` (text, ISO) | Technical columns the record needs to order and audit itself (FR2.1) |
| `services.id` (integer PK), `services.name` (text, unique), `services.sort_order` (integer) | FR7.2 seeded catalogue |
| `client_services.client_id`, `client_services.service_id` (composite PK, both FK) | FR7.1 many-to-many interest |

No element outside this table is added: anything the build turns out to need goes into
this plan first, as its own step, before it goes into the code.

## Steps

- [x] **Step 1 — Project structure and production configuration skeleton.**
  `package.json` (name `an-clients-test`, `private`, `start`: `node src/server.js`,
  `test`: `node --test test/`; dependencies `express`, `better-sqlite3`, `bcryptjs`,
  no devDependencies, no build step), `.env.example` (`PORT`, `SESSION_SECRET`,
  `ADMIN_USER`, `ADMIN_PASSWORD_HASH`, `DB_PATH`), folder skeleton `src/db`,
  `src/repositories`, `src/domain`, `src/routes`, `src/views`, `src/public`, `test`.
  The repository's existing root files (`.gitignore`, `.gitattributes`, `AGENTS.md`,
  `opencode.json`, `.aidlc/`, `.pi/`, `.opencode/`, `aidlc/`) are left untouched.

- [x] **Step 2 — Verify the test runner and record the exact command.**
  Bootstrapping note: the repository has no runner today, so this step creates the
  configuration the contract's runner step requires — the runner is Node's built-in
  `node:test`, which needs no dependency and no build step. Verify `node --test test/`
  runs (it reports "0 tests" before any test file exists) and record that exact command
  in `unit-test-instructions.md` as the one Build and Test will run.

- [x] **Step 3 — Data model / database behavior — implement.**
  `src/db/index.js`: open the SQLite file at `DB_PATH` (default `./data/clients.db`,
  created on first run), enable `journal_mode = WAL` and `foreign_keys = ON`, and create
  the schema when absent: `services`, `clients`, `client_services` with the columns,
  constraints and indexes in the table above; the unique index on `clients.email` and
  the index on `clients.status` are part of it. Seed the twelve services
  (`Auditoria`, `Captacion`, `Cartera`, `Documentos`, `Financiero`, `GestionCobro`,
  `Libranzas`, `Messaging`, `Notificaciones`, `Parametricas`, `Vinculacion`,
  `IdentityService`) idempotently, keyed by `services.name` (FR7.2, FR9.1).

- [x] **Step 4 — Data model / database behavior — tests.**
  `test/db.test.js` against a temporary database path: schema and twelve seeded
  services on first run; a second run neither duplicates nor reorders them; a client row
  without a name is rejected by the constraint; deleting a client removes its
  `client_services` rows.

- [x] **Step 5 — Repository / data access — implement.**
  `src/repositories/clients.js` (one module, one export per function):
  `listClients({ search, status })`, `getClient(id)`, `createClient(data)`,
  `updateClient(id, data)`, `deleteClient(id)`, `setClientServices(id, serviceIds)`,
  `listServices()`. Parameterised statements only; `search` matches name, company or
  email case-insensitively; the unique-email violation surfaces as a typed error the
  route can turn into the FR3.3 message.

- [x] **Step 6 — Repository / data access — tests.**
  `test/clients-repository.test.js`: create/read/update/delete round-trip; the list
  filters by search term and by status (FR2.2); a duplicate email is refused and leaves
  the existing row unchanged (FR3.3); `setClientServices` replaces the interest set and
  `getClient` returns the selected services ordered by `sort_order` (FR7.1).

- [x] **Step 7 — Business logic — implement.**
  `src/domain/validation.js`: `validateClient(input)` returning field-level errors for a
  missing name, a missing email and a malformed email, and normalising `status` to one
  of the four values with `lead` as the default (FR3.2, FR6.2);
  `src/domain/session.js`: `verifyPassword(plain, hash)` through `bcryptjs`,
  `signSession(payload, secret)` / `readSession(value, secret)` as an HMAC-signed cookie
  with an expiry, and `requireAuth` as the express middleware that redirects an
  unauthenticated request to `/login` (FR1.1, FR1.2, NFR3).

- [x] **Step 8 — Business logic — tests.**
  `test/validation.test.js` and `test/session.test.js`: each validation rule accepts and
  rejects its case; a wrong password is refused and the configured hash is accepted
  (FR1.2); a tampered or expired session cookie is refused (NFR3); `requireAuth`
  redirects an anonymous request.

- [x] **Step 9 — API / endpoint — implement.**
  `src/app.js` exporting `createApp({ db, config })` and `src/server.js` listening on
  `PORT`: `express.urlencoded` body parsing, the session cookie middleware, and the
  routes — `GET /login`, `POST /login`, `POST /logout`, `GET /` (list, with `q` and
  `status` query filters), `GET /clients/new`, `POST /clients`, `GET /clients/:id`,
  `GET /clients/:id/edit`, `POST /clients/:id`, `POST /clients/:id/delete`,
  `GET /clients/:id/delete` (confirmation), plus `GET /public/styles.css`. Every handler
  has error handling at the boundary, including a 404 view for an unknown or deleted
  client id (FR8.1) and the duplicate-email message (FR3.3).

- [x] **Step 10 — API / endpoint — tests.**
  `test/routes.test.js` against `createApp` on an ephemeral port with a temporary
  database: an anonymous request to `/` redirects to `/login` (FR1.1); a correct login
  sets a session and a wrong one does not (FR1.2); the list renders stored clients and
  the empty state (FR2.1); create, edit and delete each change the stored data and the
  rendered list (FR3.1, FR4.1, FR5.1); delete only removes after the confirmation POST
  (FR5.1); an unknown id returns the 404 view (FR8.1).

- [x] **Step 11 — Frontend behavior — implement.**
  `src/views/` server-rendered Spanish pages with no template engine and no build step:
  `layout.js` (shared HTML shell, navigation, flash message), `login.js`, `list.js`
  (table of clients, search and status filter form, empty state), `form.js` (create and
  edit, field-level errors, status select, service checkboxes), `detail.js`, `notFound.js`,
  and `src/public/styles.css` (one short stylesheet, plain CSS). All user-facing strings
  are Spanish (NFR6); every value interpolated into HTML goes through one `escapeHtml`
  helper; interactive elements carry `data-testid` attributes.

- [x] **Step 12 — Frontend behavior — tests.**
  `test/views.test.js`: the list view escapes a name containing `<script>`; the form
  view renders the Spanish labels and the four status options with `lead` preselected;
  the detail view says explicitly when a client has no services (FR7.1); every rendered
  page carries its `data-testid` container.

- [x] **Step 13 — Environment/build configuration.**
  `.env.example` documents all five variables (done in Step 1, verified here against the
  code that reads them); `npm start` serves the panel on `PORT` with `DB_PATH` created on
  first run; no bundler, transpiler or code-generation step exists in the run path
  (NFR1, NFR4).

- [x] **Step 14 — Documentation and traceability.**
  `README.md` (new file): what the panel is, the five environment variables, how to
  create the password hash, `npm install`, `npm start`, `npm test`, and where the SQLite
  file lives (FR9.2). `traceability.json` for this stage written by
  `aidlc engine sensor-traceability`, every row `OK` pointing at the file that implements
  or tests it. `code-summary.md` recording the files created, the decisions taken
  (`better-sqlite3` over a server database, `bcryptjs` for the NFR3 hash, signed cookie
  session instead of a session store), the tests written, and any test not executed here
  with its reason.

## Testing Contract

```json
{
  "version": 1,
  "methodology": "test-after",
  "source": "org",
  "ordering": "implement each applicable testable layer, then write and run that layer's tests.",
  "scope": "express",
  "test_strategy": "minimal",
  "project_type": "brownfield",
  "applicable_notes": [
    {
      "layer": "org",
      "text": "We treat tests as a first-class deliverable in every Bolt. The specific\nmethodology (TDD, BDD, ATDD, or classic test-after) is affirmed at\npractices-discovery and recorded in `team.md` under this heading with explicit\n`Methodology` and `Ordering` fields; Code Generation resolves those fields\nindependently from coverage, tooling, and scope notes.\n\nWhen no posture has been affirmed, our default per scope is:\n- **Methodology**: test-after\n- **Ordering**: implement each applicable testable layer, then write and run\n  that layer's tests.\n- `mvp`, `enterprise`, `feature`, `infra` add an 80% line-coverage\n  floor and CI execution before merge.\n- `bugfix`, `security-patch` add a targeted regression for the specific\n  bug/vulnerability and require the existing suite to remain green.\n- `express` uses the Minimal strategy: requirement-driven unit tests (one per\n  requirement, with a happy-path floor per component); existing tests remain\n  green.\n- `poc`, `refactor`, `workshop`, `classic` add no extra new-test floor and require the\n  existing suite to remain green.\n\nThe active `Test Strategy` still applies in every scope and determines test\nvolume/types. Scope floors are additive; they never reduce or replace the\nselected strategy.\n\nBuild and Test verifies defined coverage floors and affirmed quality targets;\nthey may not be weakened to make a step pass.\n\nAffirm a stricter posture in `team.md` if the team commits to one."
    }
  ],
  "obligations": {
    "strategy": "minimal",
    "strategy_volume": [
      "One verifiable test per requirement at the narrowest effective level.",
      "At least one happy-path unit test per component.",
      "Unit tests are the default; a bugfix/security scope floor may require an integration or E2E regression when that is the narrowest level that reproduces the defect."
    ],
    "scope_floor": [
      "Keep the existing test suite green.",
      "This scope adds no extra new-test floor beyond the selected test strategy."
    ],
    "combination_rule": "Apply every selected-strategy obligation and every scope-floor obligation; neither replaces the other, and a targeted scope regression may add the narrowest necessary test type beyond the strategy default."
  },
  "plan_profile": {
    "methodology": "test-after",
    "runner_step": "Verify the existing test runner/configuration and record the exact unit-scoped command.",
    "runner_ready_before_first_test": true,
    "testable_layers": [
      "Data model / database behavior",
      "Repository / data access",
      "Business logic",
      "API / endpoint",
      "Frontend behavior"
    ],
    "steps": [
      "Project structure and production configuration skeleton.",
      "Verify the existing test runner/configuration and record the exact unit-scoped command.",
      "Data model / database behavior - implement.",
      "Data model / database behavior - write and run its tests after implementation.",
      "Repository / data access - implement.",
      "Repository / data access - write and run its tests after implementation.",
      "Business logic - implement.",
      "Business logic - write and run its tests after implementation.",
      "API / endpoint - implement.",
      "API / endpoint - write and run its tests after implementation.",
      "Frontend behavior - implement.",
      "Frontend behavior - write and run its tests after implementation.",
      "Environment/build configuration.",
      "Documentation and traceability."
    ]
  },
  "input_sha256": "sha256:cff7d75ead70300a3346098ff62caa3129571437ff17d6c28091c2ae9e854e86",
  "contract_sha256": "sha256:8dc162b647d4a0393008077356256bc796702bc876b60dcef87cbd9e02362c9f"
}
```
