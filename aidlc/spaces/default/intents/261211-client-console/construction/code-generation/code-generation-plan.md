# Code Generation Plan — Atlantis-Nexus Client Console

Stage-level implementation (zero-Unit express workflow: no Units Generation, so this plan
covers the whole increment in one iteration). It extends the existing Express + SQLite
application in place; nothing is rebuilt from scratch.

Requirements: `inception/requirements-analysis/requirements.md` (FR1–FR9, NFR1–NFR8).
Testing Contract: `test-after`, Minimal strategy — implement each testable layer, then
write and run that layer's tests. Existing suite: 28 tests in 6 suites, which must stay
green (NFR8).

## Summary

- Builds: A second role in the same app — client companies with their own sign-in, product entitlements, six typed configuration parameters with a theme preview, publish/rollback revisions, and a read-only `/api/v1/config` endpoint — on top of a real migration mechanism.
- Touches: `src/db/` (migrations), `src/repositories/` (accounts, entitlements, configuration), `src/domain/` (parameters, tokens, csrf, throttle, session), `src/routes/` (app.js split), `src/views/console/`, `test/`, `package.json` (start script only)
- Tests: about 40 new tests across 9 suites, one per requirement group plus a happy-path floor per layer, with the existing 28 kept green

## Data-model elements this plan names

Every element below is asked for by a requirement; keys, timestamps and indexes are part
of the element they belong to.

| Element | Asked for by |
|---|---|
| `schema_migrations.version` (integer PK), `.name`, `.applied_at` | FR9.1 ordered migration ledger |
| `clients.is_client` (integer 0/1, default 0) | FR8.3 marking a prospect as a client company without duplicating it |
| `users.id`, `.client_id` (FK → clients, cascade), `.email` (unique, case-insensitive), `.password_hash` (nullable until set), `.password_set_at`, `.created_at` | FR1.1, FR1.2, FR1.3 (one owner per company, FR C5) |
| `password_setup_tokens.user_id` (FK), `.token_hash` (unique), `.created_at`, `.expires_at`, `.used_at` | FR1.2 one-time single-use link, 48 h |
| `api_keys.client_id` (FK), `.key_hash` (unique), `.prefix`, `.created_at`, `.revoked_at` | FR7.2 generate / show once / rotate / revoke |
| `entitlements.client_id` (FK), `.service_id` (FK), `.active` (0/1), `.updated_at`, `.updated_by` (PK: client_id + service_id) | FR3.2 immediate activation state, FR3.3 revoke |
| `entitlement_events.id`, `.client_id`, `.service_id`, `.action` (`activate`/`deactivate`/`revoke`), `.actor_type` (`client`/`staff`), `.actor_label`, `.created_at` | FR3.2, FR3.3, FR3.4 history |
| `config_overrides.client_id` (FK), `.param_key`, `.value`, `.updated_at`, `.updated_by` (PK: client_id + param_key) | FR4.3, FR4.4 client override and reset |
| `config_drafts.client_id` (FK), `.param_key`, `.value`, `.updated_at` (PK: client_id + param_key) | FR6.1 one open draft per company |
| `config_revisions.id`, `.client_id` (FK), `.number` (unique per client), `.created_at`, `.created_by` | FR6.2 numbered immutable revision with author |
| `config_revision_values.revision_id` (FK → config_revisions, cascade), `.param_key`, `.value` (PK: revision_id + param_key) | FR6.2, FR6.3, FR6.4 revision contents and rollback |

No element outside this table is added. Anything the build turns out to need is added to
this plan first, as its own step, with its requirement, and only then to the code.

## Steps

- [x] **Step 1 — Project structure and configuration skeleton.**
  Create the folders `src/migrations`, `src/routes`, `src/views/console`; add no new
  dependency (`better-sqlite3`, `express`, `bcryptjs` cover everything; hashing and token
  generation use `node:crypto`). Keep every existing file where it is. The person's root
  files (`.env`, `.env.example`, `README.md`, `.gitignore`, `AGENTS.md`, `opencode.json`)
  are left untouched; run documentation for this increment goes into `code-summary.md`.

- [x] **Step 2 — Verify the test runner and record the exact command.** Confirm
  `node --test test/` still runs the existing 28 tests through `test/index.js`, and record
  in `unit-test-instructions.md` that every new suite must be registered there and that
  the command Build and Test runs is unchanged: `node --test test/`.

- [x] **Step 3 — Data model / database behavior — migrations (FR9.1).**
  `src/migrations/index.js`: an ordered list of `{ version, name, up(db) }` steps plus
  `applyMigrations(db)` that creates `schema_migrations` if absent, applies every step
  whose version is not yet recorded **inside a transaction**, and records it. Replace the
  ad-hoc `CREATE TABLE` block in `src/db/index.js` with migration 1 holding exactly the
  current schema and seed, so an existing database migrates without data loss (FR9.2).

- [x] **Step 4 — Data model / database behavior — the new tables.**
  Migration 2 adds `clients.is_client`, `users`, `password_setup_tokens`, `api_keys`,
  `entitlements`, `entitlement_events`, `config_overrides`, `config_drafts`,
  `config_revisions`, `config_revision_values` with the columns, keys, foreign keys
  (`ON DELETE CASCADE` from `clients`) and the indexes the queries need (users by email,
  tokens by hash, api_keys by hash, revisions by client + number).

- [x] **Step 5 — Data model / database behavior — tests.**
  `test/migrations.test.js`: a fresh file ends at the latest version with all tables and
  the twelve services; a second open applies nothing; a database created by the previous
  release (migration 1 only, with clients and interests) keeps every row through
  migration 2 (FR9.2); a failing step rolls back and records nothing.

- [x] **Step 6 — Repository / data access — implement.**
  `src/repositories/accounts.js` (`createClientAccount`, `findUserByEmail`, `setPassword`,
  `issuePasswordToken`, `consumePasswordToken`, `rotateApiKey`, `findClientByApiKey`,
  `markClientCompany`), `src/repositories/entitlements.js` (`listProducts`,
  `setEntitlement` — row plus history event in one transaction, `revokeEntitlement`,
  `listEvents`), `src/repositories/configuration.js` (`getOverride`, `setOverride`,
  `clearOverride`, `getDraft`, `setDraft`, `publish` — revision plus values in one
  transaction, `listRevisions`, `getRevision`, `rollback` — republish as a new revision).
  All multi-row writes are single transactions (FR9.3); all statements are parameterised.

- [x] **Step 7 — Repository / data access — tests.**
  `test/accounts-repository.test.js`: creating a company with its owner is atomic
  (FR1.1, FR9.3); a duplicate owner email is refused; a one-time token is consumed once and
  expires (FR1.2); an API key is found by its hash and not after rotation (FR7.2).
  `test/configuration-repository.test.js`: draft does not change published values
  (FR6.1); publishing twice makes revisions 1 and 2 and a third publish with no change
  makes none (FR6.2); rollback creates the next revision with the old values and leaves
  history intact (FR6.4); a failing publish leaves no partial revision (FR9.3).

- [x] **Step 8 — Business logic — parameters (FR4).**
  `src/domain/parameters.js`: the six definitions from the requirements table as data —
  key, label, type, default, validation — plus `validateParameter(key, raw)` returning a
  Spanish field error or the typed value, `defaults()`, and `resolveEffective(overrides,
  draft)` returning `{ value, source }` per key, implemented as an **ordered list of
  layers** (platform default, then client override) so a plan layer can be inserted later
  (C2).

- [x] **Step 9 — Business logic — accounts, tokens, CSRF, throttling.**
  `src/domain/tokens.js`: `generateOneTimeToken` / `hashToken` (SHA-256, constant-time
  compare) for the password link and API keys, with `prefixOf` for the shown-once view
  (FR1.2, FR7.2, NFR1). `src/domain/csrf.js`: signed per-session token plus a verifying
  middleware that rejects a state-changing request without it (NFR2). `src/domain/
  throttle.js`: per-email failure counter with a 10-minute window and a 5-attempt bound
  (FR1.3, NFR3). Extend `src/domain/session.js` with a second session kind so staff and
  client cookies are separate and neither satisfies the other's middleware (FR2.3).

- [x] **Step 10 — Business logic — tests.**
  `test/parameters.test.js` (each of the six rules accepts and rejects; defaults; source
  resolution for overridden and unoverridden keys — FR4.2, FR4.3, FR4.4);
  `test/auth-domain.test.js` (token single-use and expiry, hash comparison, CSRF accept
  and reject, throttle bound, cross-kind session rejection — FR1.2, FR1.3, FR2.3, NFR1,
  NFR2, NFR3).

- [x] **Step 11 — API / endpoint — implement, and split the monolith.**
  Split `src/app.js` into `src/routes/staff.js` (the eleven existing routes, behaviour
  unchanged — FR8.1), `src/routes/client.js` (console home, products, configuration,
  preview, revisions, revision detail, entitlement history, sign-out), `src/routes/auth.js`
  (staff and client sign-in, one-time password form) and `src/routes/api.js`
  (`GET /api/v1/config`). `src/app.js` becomes the composition: body parsing, static
  files, CSRF middleware on state-changing routes, then each router behind its own
  authentication middleware. Every client route resolves `client_id` from the session and
  never from input (FR2.1); another company's id renders the existing "not found" page
  (FR2.2). The API endpoint authenticates by header API key, returns the published values
  plus revision number and company name, never drafts (FR7.1, FR7.3), and answers 401
  with no data otherwise.

- [x] **Step 12 — API / endpoint — tests.**
  `test/client-routes.test.js`: client sign-in reaches the console and never a staff route
  (FR1.3, FR2.3); another company's revision id returns 404 with no data (FR2.2); activate
  and deactivate change state immediately and write one event each (FR3.2); a POST without
  a CSRF token is refused and writes nothing (NFR2); the sixth bad sign-in is refused
  (FR1.3). `test/api-config.test.js`: valid key returns six values plus revision (FR7.1);
  missing or wrong key → 401 (FR7.1); a rotated key → 401 (FR7.2); a draft value is absent
  from the response (FR7.3). `test/staff-routes.test.js`: staff create an account and see
  the one-time link (FR1.1, FR1.2); staff revoke an entitlement (FR3.3); staff mark a
  prospect as a client company and the row is reused (FR8.3).

- [x] **Step 13 — Frontend behavior — implement (FR5, NFR6).**
  `src/views/console/`: `home.js`, `products.js` (twelve products, active state,
  activate/deactivate forms), `configuration.js` (one field per parameter with its type,
  the effective value, its source, a reset action and Spanish field errors), `preview.js`
  (the console shell rendered with the draft title and colours), `revisions.js` (list with
  number, date, author, changed parameters), `revision.js`, `history.js` (entitlement
  events), and `setPassword.js`. All strings in Spanish, every interpolated value through
  the existing `escapeHtml`, every interactive element with a `data-testid`, and the
  console layout taking its title and colours from the effective configuration.

- [x] **Step 14 — Frontend behavior — tests.**
  `test/console-views.test.js`: the configuration page shows source per parameter
  (FR4.3); a reset action renders for an overridden key only (FR4.4); the preview uses
  draft colours while the published values stay unchanged (FR5.1, FR5.2); the revision
  list renders newest first with changed parameters (FR6.3); a title containing `<script>`
  is escaped (NFR6, XSS).

- [x] **Step 15 — Environment/build configuration (NFR7).**
  Change only the `start` script in `package.json` to
  `node --env-file-if-exists=.env src/server.js`, so the app reads `.env` when present and
  still starts without it; `src/server.js` gains no new required variable (the six
  parameters' defaults stay in code, API keys are per company, not per deployment).

- [x] **Step 16 — Documentation and traceability.**
  `traceability.json` for this stage written by `aidlc engine sensor-traceability`, every
  row `OK` pointing at the file that implements or tests it; `code-summary.md` recording
  files created and changed, the decisions taken (layered parameter resolver, transactional
  migrations, hashed API keys, split routers), the run notes that could not go into the
  person's `README.md`, the tests written, and any test not executed here with its reason.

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
