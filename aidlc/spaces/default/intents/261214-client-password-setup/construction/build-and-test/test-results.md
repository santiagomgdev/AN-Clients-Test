# Test Results — Client Password Setup Fix

Run of Build and Test (stage 4 of 6, bugfix scope, Minimal strategy). Zero-Unit
stage-level implementation: `construction/code-generation/unit-test-instructions.md` holds
the only run command.

## Build status

**Success.** No build step (NFR2). `npm install` reports `up to date`, 0 vulnerabilities,
no dependency added.

## Test execution

| Command | Source | Exit code | Result |
|---|---|---|---|
| `npm install --no-audit --no-fund` | `build-instructions.md` | 0 | up to date |
| `node --test test/` | `construction/code-generation/unit-test-instructions.md` | 0 | **93 tests, 93 pass, 0 fail, 0 skipped** |

Baseline before the fix: 86 tests, 86 pass. Now 93: the 86 unchanged plus 7 new.

The new suite is registered in `test/index.js` and appears in the run's own output —
`ok 87` … `ok 93`, each named for the requirement it protects:

| # | Test | Requirement |
|---|---|---|
| 87 | renders the `_csrf` hidden field alongside the password inputs | FR1.1, FR2.1 |
| 88 | stores the password posted from the rendered form and marks the link used | FR1.2, FR2.2 |
| 89 | keeps the link single-use and leaves the stored hash unchanged | FR1.3 |
| 90 | a short password re-renders a 400 with a valid token that still stores the corrected password | FR1.4, FR2.3 |
| 91 | a mismatched confirmation re-renders a 400 with the named message and a reusable token | FR1.4 |
| 92 | an expired link answers 410 with the invalid-link message and no form | FR1.5 |
| 93 | a password POST with no token and with a wrong token still answers 403 and writes nothing | NFR1 |

Test 88 and 90 read the CSRF token **out of the rendered HTML** and post it with plain
`fetch`; they do not go through `test/http-helpers.js`, whose unconditional `_csrf`
append is what hid this defect. That is the structural guarantee that the same bug cannot
reappear unnoticed.

No integration, performance, security, contract, E2E or accessibility instruction file was
generated: the Minimal strategy adds none and the bugfix scope adds none beyond the
targeted regression above.

## Coverage

No project-wide line-coverage floor applies to this scope; none is configured and none is
run. Requirement coverage: 12 of 12 IDs (see `cross-unit-traceability.md`).

## Deferred or unexecuted checks

None deferred, none unexecuted.

Browser behavior: no browser engine was used. The flow was verified in Node over real HTTP
(the route tests plus the new suite); no browser-level claim is made.

## Loop-Back Log

None. The failure-escalation ladder did not fire.
