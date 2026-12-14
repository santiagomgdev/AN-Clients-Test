# Test Results — Atlantis-Nexus Client Console

Run of Build and Test (stage 4 of 7, express scope, Minimal strategy). Zero-Unit
stage-level implementation, so `construction/code-generation/unit-test-instructions.md`
holds the only run commands.

## Build status

**Success.** No build step exists (NFR4). `npm install` reports `up to date`, 0
vulnerabilities, no dependency added. Verified on Node v22.23.4.

The database migration was exercised only against disposable databases: the FR9.2
preservation test builds a **migration-1-only** database with clients, services and
interests, then reopens it through the current code and asserts every row survives. The
person's real `./data/clients.db` was **not** touched; it upgrades on its first real start.

## Test execution

| Command | Source | Exit code | Result |
|---|---|---|---|
| `npm install --no-audit --no-fund` | `build-instructions.md` | 0 | up to date, 0 vulnerabilities |
| `node --test test/` | `construction/code-generation/unit-test-instructions.md` | 0 | **86 tests, 86 pass, 0 fail, 0 skipped** |

Per-suite counts: db 4, migrations 4, clients-repository 5, accounts-repository 6,
configuration-repository 6, validation 4, parameters 7, session 4, auth-domain 7, routes 7,
client-routes 7, staff-routes 7, api-config 6, views 4, console-views 8.

28 of those are the pre-existing tests (NFR8 regression floor); 58 are new.

No integration, performance, security, contract, E2E or accessibility instruction file was
generated: the Minimal strategy adds none and the express scope floor adds none.

## NFR5 performance measurement (targets: console page < 1 s, `/api/v1/config` < 200 ms median)

Measured with a throwaway in-project script against a database holding **1,000 client
companies**, each with its owner, five requests per page after a warm-up request. The
script has been removed; it is not part of the project.

| Page | Status | Median | Worst | Target | Verdict |
|---|---|---|---|---|---|
| Console home `/consola` | 200 | 3.1 ms | 42.1 ms | < 1,000 ms | Met |
| Configuration `/consola/configuracion` | 200 | 3.1 ms | 7.4 ms | < 1,000 ms | Met |
| Revisions `/consola/revisiones` | 200 | 1.8 ms | 2.7 ms | < 1,000 ms | Met |
| `GET /api/v1/config` | 200 | 1.5 ms | 1.7 ms | < 200 ms | Met |
| Staff list `/` (1,000 rows, 445 KB) | 200 | 14.8 ms | 15.8 ms | < 1,000 ms | Met |

## Security evidence gathered by inspection

| Check | Evidence |
|---|---|
| NFR1 — cookie flags | `src/domain/session.js:145-167`: `HttpOnly` and `SameSite=Lax` on both kinds, `Secure` added when configured; a temporary secret is generated when `SESSION_SECRET` is unset |
| NFR1 — hashing and constant-time compare | `src/domain/tokens.js:29` SHA-256 for tokens and API keys, `:51` `crypto.timingSafeEqual`; `src/domain/session.js:110` constant-time signature compare |
| NFR2 — CSRF | `src/app.js:41` `requireCsrf(...)` is mounted before the API and page routers, so no state-changing route runs without a valid token |
| NFR3 — throttling | `src/routes/auth.js:89` blocks, `:97` registers a failure; keyed by email with a ten-minute window |
| NFR7 — `.env` | `package.json:9` `node --env-file-if-exists=.env src/server.js`; verified that Node continues when the file is absent |

## Changed test assertions (disclosed, not weakened)

Two pre-existing tests changed because this increment's requirements change what they
assert:

- `test/db.test.js` — the expected table list now includes the nine console tables plus
  `schema_migrations` (FR1–FR7, FR9.1).
- `test/routes.test.js` — its `post()` helper now sends a session-bound CSRF token, because
  NFR2 makes a tokenless POST a 403 by requirement. No behaviour assertion was relaxed; all
  28 original behaviours still pass.

## Coverage

No project-wide line-coverage floor applies to the express scope, so none is configured and
no coverage command runs. Requirement coverage: 38 IDs, 37 covered, **NFR5 uncovered by the
tool and met by measurement** (see the note in `cross-unit-traceability.md`).

## Deferred or unexecuted checks

None were deferred. No check in this plan needs a deployed environment; the panel runs
locally as a single process and the deployment stages later in this plan own anything that
does.

Browser behavior: no check required a real browser engine. Pages were verified in Node over
real HTTP (`test/client-routes.test.js`, `test/staff-routes.test.js`, `test/api-config.test.js`
and the measurement above); no browser-level claim is made here.

## Loop-Back Log

None. The failure-escalation ladder did not fire.
