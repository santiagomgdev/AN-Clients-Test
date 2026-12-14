# Build and Test Summary — Atlantis-Nexus Client Console

## Overall status

**Build: success. Tests: success. Ready for the deployment stages of this plan.**
86 of 86 tests pass in ~4.4 s, the existing 28 among them, and every performance target
was measured rather than assumed. One finding is carried to the gate: NFR5 is reported
uncovered by the traceability tool because its Code Generation row is a deliberate
`Deferred`, and it is met by measurement here.

## Prerequisites

Node.js ≥ 20, `npm install`, and the five existing environment variables (`.env` is read
when present). A real database upgrades in place on first start through
`src/migrations/index.js` — copy `./data/clients.db` first if you want a rollback point.
Full detail: `build-instructions.md`.

## Test type inventory

| Type | Generated here | Note |
|---|---|---|
| Unit (migrations, repositories, domain, views) | yes | 58 new tests written during Code Generation |
| Integration (HTTP routes: staff, client, API) | yes | 20 of them run against a real SQLite file over real HTTP |
| Requirement-level performance check (NFR5) | yes, measured once | 1,000 companies; scratch script, removed after use |
| Integration / performance / security instruction files | not generated | Minimal strategy adds none; express scope adds none |
| E2E in a real browser | not run | no browser-level claim is made in this stage |

## Coverage expectations

No project-wide line-coverage floor applies to this scope. Requirement coverage is 37 of 38
IDs by the tool plus NFR5 by measurement (see `cross-unit-traceability.md`). The Testing
Contract's Minimal obligations — one verifiable test per requirement group and a
happy-path floor per layer — are met by the 86 tests across 15 suites.

## Target Verification Matrix

| Target ID | Source | Expected | Actual | Evidence | Owning Stage | Verdict |
|---|---|---|---|---|---|---|
| NFR1 | `requirements.md` NFR1 | bcrypt passwords; SHA-256 hashed API keys compared in constant time; `HttpOnly`/`SameSite` cookies, `Secure` when configured | All present; full key rendered once, only its hash stored | `src/domain/tokens.js:29,51`; `src/domain/session.js:110,145-167`; `test/auth-domain.test.js` | build-and-test | Met |
| NFR2 | `requirements.md` NFR2 | CSRF token on every state-changing form; missing or invalid → 403, nothing written | `requireCsrf` mounted before the API and page routers; tokenless POST refused with no write | `src/app.js:41`; `test/client-routes.test.js` | build-and-test | Met |
| NFR3 | `requirements.md` NFR3 | 5 failures per email in 10 minutes, same message either way | Bound enforced, keyed by email, identical message | `src/routes/auth.js:89,97`; `test/auth-domain.test.js`; `test/client-routes.test.js` | build-and-test | Met |
| NFR4 | `requirements.md` NFR4 | `npm install && npm start`; no build step | No build script, no bundler, no new dependency | `package.json`; `build-instructions.md` | build-and-test | Met |
| NFR5 | `requirements.md` NFR5 | Console page < 1 s and `/api/v1/config` < 200 ms median at 1,000 companies | Console pages 1.8–3.1 ms median; API 1.5 ms median; staff list 14.8 ms | `test-results.md` § NFR5 | build-and-test | Met |
| NFR6 | `requirements.md` NFR6 | Every user-facing string in Spanish | No English label in any console view; Spanish labels asserted | `src/views/console/*.js`; `test/console-views.test.js` | build-and-test | Met |
| NFR7 | `requirements.md` NFR7 | `.env` loaded at startup, no manual export, no secret in the repo | `start` uses `--env-file-if-exists=.env`; boots with the file absent | `package.json:9`; `build-instructions.md` | build-and-test | Met |
| NFR8 | `requirements.md` NFR8 | The 28 existing tests stay green; new tests per requirement group | 86 pass, the 28 included; two assertions updated because the requirements changed what they assert | `test-results.md` | build-and-test | Met |
| TC-MIN-1 | Testing Contract `obligations.strategy_volume` | One verifiable test per requirement group, happy-path floor per layer | 86 tests across 15 suites | `test-results.md` | build-and-test | Met |
| TC-MIN-2 | Testing Contract `obligations.scope_floor` | Existing suite stays green, no extra new-test floor | No pre-existing failures; 86 of 86 pass | `test-results.md` | build-and-test | Met |
| TC-CI | Testing Contract / memory: run the selected tests in CI before merge | CI execution before merge | Not applicable: this plan runs no CI Pipeline (`3.7 ci-pipeline` is `[S]`) | `aidlc-state.md` Stages to Skip | — (no CI in this plan) | N/A |

No `Pending` verdicts remain. Every applicable target is `Met`; the one CI target is `N/A`
for the reason Step 1 names.

## Readiness assessment

- **Build-ready**: yes — nothing to build; install is clean.
- **Test-ready**: yes — one command, `node --test test/`, 86 tests, 4.4 s.
- **Deployment-ready**: yes for the local target this increment was approved for. The
  deployment stages later in this plan own packaging and any real environment.

## Known limitations and outstanding items

- **NFR5 is uncovered by the traceability tool** (Code Generation recorded it `Deferred`).
  It is met by measurement here; the deferral record was deliberately left untouched.
- **The person's `./data/clients.db` has not been migrated.** The first real start applies
  migration 2. Copy the file first for a rollback point.
- **No baseline commit exists**, so there is still no rollback point in version control;
  `.gitignore` remains the person's file and does not yet ignore `node_modules/`, `data/`
  or `.env`.
- **`secureCookies` is honoured but still configured off** (`src/server.js`); the cookie
  gains `Secure` only when the deployment sets it. Correct for `localhost`, wrong for any
  real host — enable it before exposing the console.
- **No `@media` rules**: the console and staff pages are usable on a desktop, not designed
  for phones.
- **The API has one surface** (`/api/v1/config`). Whether a Nexus application needs more
  (per-product settings) is an open question in the requirements.
