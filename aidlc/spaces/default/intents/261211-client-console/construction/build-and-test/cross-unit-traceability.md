# Cross-Unit Traceability — Atlantis-Nexus Client Console

Stage-level gate for a zero-Unit express workflow: "unit" here means the single
code-generation iteration that built the whole increment.

**Verdict: PASS, with one finding to carry to the approval gate.**

- **37 of 38 requirement IDs** are covered by the tool's check: each is built by a named
  source file and, for behaviour, protected by a test.
- **NFR5** is reported `uncovered` by the tool because its Code Generation row is a
  deliberate `Deferred` (a latency target cannot be asserted by a unit test). It is **met
  by measurement in this stage**: console pages 1.8–3.1 ms median and `/api/v1/config`
  1.5 ms median at 1,000 client companies, against targets of 1,000 ms and 200 ms. Evidence:
  `test-results.md` § NFR5.
- Nothing is recorded as handed off to another Unit: there is only one implementation
  iteration and `handed_off` is empty.

## Per-ID coverage (from `aidlc engine sensor-traceability --stage build-and-test`)

| ID | Built in | ID | Built in |
|---|---|---|---|
| FR1.1 | `src/repositories/accounts.js` | FR5.1 | `src/views/console/preview.js` |
| FR1.2 | `src/routes/auth.js` | FR5.2 | `src/views/console/preview.js` |
| FR1.3 | `src/domain/throttle.js` | FR6.1 | `src/repositories/configuration.js` |
| FR1.4 | `src/routes/client.js` | FR6.2 | `src/repositories/configuration.js` |
| FR2.1 | `src/domain/session.js` | FR6.3 | `src/views/console/revisions.js` |
| FR2.2 | `src/repositories/configuration.js` | FR6.4 | `src/repositories/configuration.js` |
| FR2.3 | `src/app.js` | FR7.1 | `src/routes/api.js` |
| FR3.1 | `src/repositories/entitlements.js` | FR7.2 | `src/repositories/accounts.js` |
| FR3.2 | `src/repositories/entitlements.js` | FR7.3 | `src/routes/api.js` |
| FR3.3 | `src/routes/accounts.js` | FR8.1 | `src/routes/staff.js` |
| FR3.4 | `src/views/console/history.js` | FR8.2 | `src/routes/accounts.js` |
| FR4.1 | `src/domain/parameters.js` | FR8.3 | `src/repositories/accounts.js` |
| FR4.2 | `src/domain/parameters.js` | FR9.1 | `src/migrations/index.js` |
| FR4.3 | `src/domain/parameters.js` | FR9.2 | `src/migrations/index.js` |
| FR4.4 | `src/views/console/configuration.js` | FR9.3 | `src/repositories/configuration.js` |
| NFR1 | `src/domain/tokens.js` | NFR5 | `src/repositories/configuration.js` (Deferred) |
| NFR2 | `src/domain/csrf.js` | NFR6 | `src/views/console/layout.js` |
| NFR3 | `src/domain/throttle.js` | NFR7 | `package.json` |
| NFR4 | `package.json` | NFR8 | `test/index.js` |

## Tool output

`aidlc engine sensor-traceability --stage build-and-test` → `pass: false`,
`uncovered: ["NFR5"]`, `handed_off: []`, 38 rows, 37 covered.

## Uncovered elements and their disposition

| ID | Why the tool reports it uncovered | Disposition |
|---|---|---|
| NFR5 | Its Code Generation row is `Deferred`, because a latency target is measured, not unit-asserted | **Met here.** Measured at 1,000 companies; evidence in `test-results.md` § NFR5. The Code Generation record is left as it was written, so the deferral stays visible rather than being retouched after the fact |

## Test evidence per requirement group

| Group | Tests |
|---|---|
| FR1 accounts and sign-in | `test/accounts-repository.test.js`, `test/auth-domain.test.js`, `test/client-routes.test.js`, `test/staff-routes.test.js` |
| FR2 tenant isolation | `test/auth-domain.test.js` (cross-kind sessions), `test/client-routes.test.js` (404 for another company) |
| FR3 products and entitlements | `test/accounts-repository.test.js`, `test/client-routes.test.js`, `test/staff-routes.test.js`, `test/console-views.test.js` |
| FR4 typed parameters | `test/parameters.test.js`, `test/console-views.test.js` |
| FR5 preview | `test/console-views.test.js` |
| FR6 draft, publish, revisions | `test/configuration-repository.test.js`, `test/console-views.test.js`, `test/client-routes.test.js` |
| FR7 published API | `test/api-config.test.js` |
| FR8 staff side without regression | `test/staff-routes.test.js` plus the 28 pre-existing tests |
| FR9 migrations and atomicity | `test/migrations.test.js`, `test/accounts-repository.test.js`, `test/configuration-repository.test.js` |
| NFR1–NFR8 | `test/auth-domain.test.js` (1, 2, 3), `package.json` (4, 7), measurement (5), `test/console-views.test.js` (6), full suite (8) |
