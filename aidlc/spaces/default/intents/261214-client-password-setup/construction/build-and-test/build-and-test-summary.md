# Build and Test Summary — Client Password Setup Fix

## Overall status

**Build: success. Tests: success.** 93 of 93 tests pass (~5.2 s) — the 86 existing plus 7
for this defect — and the traceability check covers 12 of 12 requirement IDs with nothing
uncovered.

## Prerequisites

Node.js ≥ 20, `npm install`, the same five environment variables as before. No new
dependency, no build step, no migration. Full detail: `build-instructions.md`.

## Test type inventory

| Type | Generated here | Note |
|---|---|---|
| Unit (repository, domain) | existing | unchanged |
| Integration (HTTP routes) | existing + 7 new | `test/password-setup.test.js` drives the real rendered form over real HTTP |
| Targeted regression for the defect | yes | the bugfix scope floor — this is it |
| Integration / performance / security instruction files | not generated | Minimal strategy adds none |

## Coverage expectations

No line-coverage floor applies to this scope. Requirement coverage is 12 of 12 IDs.
Bugfix floor: the targeted regression exists (7 tests) and the existing suite stays green.

## Target Verification Matrix

| Target ID | Source | Expected | Actual | Evidence | Owning Stage | Verdict |
|---|---|---|---|---|---|---|
| FR1.1 | `requirements.md` FR1.1 | The set-password form renders a `_csrf` hidden field with a non-empty value | Rendered HTML carries `name="_csrf"` alongside `password` and `passwordConfirm` | `src/views/console/setPassword.js`, `src/routes/auth.js`; test #87 | build-and-test | Met |
| FR1.2 | FR1.2 | Posting the rendered form stores a bcrypt hash, consumes the token, redirects to `/consola/entrar?aviso=clave` | 302 to that URL; `password_hash` verifies against the password; `used_at` set | test #88 | build-and-test | Met |
| FR1.3 | FR1.3 | A consumed token is refused with 410 and the hash is unchanged | 410 invalid-link page; stored hash unchanged | test #89 | build-and-test | Met |
| FR1.4 | FR1.4 | Both 400 re-renders keep a valid token so the corrected post succeeds | Short password → 400 with the named message and a working token; mismatch → 400 and the same | tests #90, #91 | build-and-test | Met |
| FR1.5 | FR1.5 | Expired/used link → 410, invalid-link message, no form | 410 page renders the message and no `<form>` and no `_csrf` | test #92 | build-and-test | Met |
| FR2.1 | FR2.1 | A test asserts the rendered page carries `_csrf` | test #87 asserts it on the HTML | `test/password-setup.test.js` | build-and-test | Met |
| FR2.2 | FR2.2 | The regression drives the real rendered form with no helper-injected token | Suite reads the token from the page HTML and posts with plain `fetch`; does not use `test/http-helpers.js` for this path | `test/password-setup.test.js` | build-and-test | Met |
| FR2.3 | FR2.3 | Error re-render covered end to end | test #90 posts invalid then corrected using the re-rendered page's token | test #90 | build-and-test | Met |
| FR2.4 | FR2.4 | The existing suite stays green; the new suite actually runs | 93 pass, and the new suite appears as `ok 87`…`ok 93` in the run output (`test/index.js` registers it) | `test-results.md` | build-and-test | Met |
| NFR1 | NFR1 | CSRF stays enforced: no token or wrong token → 403, nothing written | test #93 asserts 403 and no write; `requireCsrf` and `src/domain/csrf.js` are unchanged | test #93 | build-and-test | Met |
| NFR2 | NFR2 | No new dependency, no build step, `node --test test/` | `package.json` unchanged; install reports up to date; the command runs 93 tests | `package.json`, `test-results.md` | build-and-test | Met |
| NFR3 | NFR3 | The token is derived from the same binding value the middleware verifies | Token comes from `csrf.tokenForRequest(req, config.sessionSecret)` on every path; test #88 proves the posted form passes `requireCsrf` | `src/routes/auth.js`, test #88 | build-and-test | Met |
| TC-BUGFIX | Testing Contract `obligations.scope_floor` (bugfix) | A targeted regression for the defect; the existing suite remains green | 7 targeted tests; 86 existing still pass | `test-results.md` | build-and-test | Met |
| TC-CI | Testing Contract / memory: run the selected tests in CI before merge | CI execution before merge | Not applicable: this plan runs no CI Pipeline (`3.7 ci-pipeline` is `[S]` in the bugfix scope) | `aidlc-state.md` Stages to Skip | — (no CI in this plan) | N/A |

No `Pending` verdicts remain; every applicable target is `Met`, and the CI target is `N/A`
for the reason Step 1 names.

## Readiness assessment

- **Build-ready**: yes — nothing to build; install clean.
- **Test-ready**: yes — one command, 93 tests, ~5.2 s.
- **Ready to use the fix**: yes. Staff issue a one-time link, the owner opens it, types the
  password twice and lands on the console sign-in page with the notice; the manual check is
  in `build-instructions.md`.

## Known limitations and outstanding items

- **The requirements-stage finding R-03 was left as a documentation note** (`requirements.md`
  NFR3 wording overstates a per-session token for the anonymous page); no code change was
  needed and the requirements file was not edited by Code Generation.
- **The code-generation review finding R-01 (Minor)** — `traceability.json`'s NFR2 target
  names `test/password-setup.test.js` rather than `package.json` — was accepted as risk at
  the gate; the matrix above records the accurate evidence.
- **The person's real `data/clients.db` was not touched.** The fix adds no migration; the
  first real start of the console increment's code still applies migration 2.
- Still open from the previous increment and outside this fix: no git commit / `.gitignore`
  gaps, `secureCookies` off, no `@media` rules.
