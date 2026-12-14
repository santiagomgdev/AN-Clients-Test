# Test Results — Client Administration Panel

Run of Build and Test (stage 4 of 7, express scope, Minimal strategy). Zero-Unit
stage-level implementation, so the stage-level test instructions at
`construction/code-generation/unit-test-instructions.md` are the only run commands.

## Build status

**Success.** No build step exists (NFR4): `npm install` reports `up to date`, and the
application is source-run (`node src/server.js`). Verified on Node v22.23.4,
`better-sqlite3` from a prebuilt binary.

## Test execution

| Command | Source | Exit code | Result |
|---|---|---|---|
| `npm install --no-audit --no-fund` | `build-instructions.md` | 0 | up to date, 0 vulnerabilities |
| `node --test test/` | `construction/code-generation/unit-test-instructions.md` | 0 | **28 tests, 28 pass, 0 fail, 0 skipped** |

Suite breakdown (single run, no command duplicated): database 4, repository 5,
validation 4, session 4, routes 7, views 4.

No integration, performance, security, contract, E2E or accessibility instruction file
was generated: the Minimal strategy adds none, and the express scope floor adds none.
The one performance figure below was measured with a throwaway in-project script for the
NFR2 target, not a project test file.

## Coverage

No project-wide line-coverage floor applies to this scope (express adds none beyond the
selected strategy), so no coverage command is configured or run and no threshold exists
for a later stage to satisfy. Requirement-level coverage is recorded in
`cross-unit-traceability.md` (25 of 25 IDs built and traced).

## NFR2 performance measurement (target: client list under 1 s at 1,000 clients)

| Measurement | Value |
|---|---|
| Records stored | 1,000 |
| Rows rendered in the response | 1,000 (`data-testid="client-row-*"`), 347,891 bytes |
| Response status | 200 |
| Run times (5 requests, HTTP round trip incl. server-side render) | 58.3, 16.5, 13.8, 14.3, 13.5 ms |
| Median | 14.3 ms |
| Worst | 58.3 ms |
| Target | < 1,000 ms |

The first request includes the statement-cache warm-up; even that run is 17× inside the
target. The measuring script was a scratch file under `test/.tmp/` and has been removed;
it is not part of the project.

## Failure details

None. Every executed command exited 0 and every applicable target is `Met`.

## Deferred or unexecuted checks

None were deferred. No check in this plan requires a deployed environment: the panel runs
locally as a single process, and the deployment stages later in this plan own anything
that needs a real deployment.

Browser behavior: no check in this stage required a real browser engine. The panel's pages
are server-rendered HTML and were verified in Node over real HTTP (`test/routes.test.js`
plus the NFR2 measurement); no browser-level claim is made here.

## Loop-Back Log

None. The failure-escalation ladder did not fire.
