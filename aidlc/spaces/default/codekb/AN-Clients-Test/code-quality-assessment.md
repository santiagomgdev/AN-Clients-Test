# Code Quality Assessment — AN-Clients-Test

## Overall Verdict

The panel is **well-structured for its size and unusually well documented**, and it has a
real test suite — but it has no quality *gate* of any kind. Reading it gives a favourable
impression: four clean layers, injected dependencies, parameterised SQL only, one escaping
helper, Spanish copy separated from code, requirement-tagged comments, 28 tests. What is
missing is everything that keeps those properties from eroding on the next change: no
linter, no CI, no coverage measurement, no migration mechanism, no commit to diff against,
and no `.gitignore` protection for `node_modules/`, `data/` or `.env`.

The installer (`pi-aidlc-init.sh`) is small, readable and fail-fast, with the same absence of
structural support around it.

## Test Coverage

| Aspect | Finding |
|---|---|
| Test directories | `test/` — 6 suites + `helpers.js` + `index.js` (695 lines) |
| Test frameworks | Node built-ins only: `node:test`, `node:assert/strict`, `node:events`, global `fetch` — **no test dependency at all** |
| Cases | **28** total: `db` 4, `clients-repository` 5, `validation` 4, `session` 4, `routes` 7, `views` 4 |
| How they run | `npm test` → `node --test test/`; because Node 22 resolves the directory as a module path, `test/index.js` must `require` each suite by hand (`test/index.js:15-20`) |
| Isolation | every suite opens its own SQLite file under `test/.tmp/` (`test/helpers.js:10-24`) and closes/removes it in `test.afterEach`; the real `./data/clients.db` is never touched |
| HTTP level | `test/routes.test.js:22-36` starts the real app with `listen(0)` and drives it with `fetch(..., {redirect: 'manual'})`; authentication is bypassed by signing a cookie directly with `signSession` (`:38-40`) rather than posting credentials |
| Coverage config | **absent** — no `c8`/`nyc`, no `--experimental-test-coverage`, no threshold, no report |
| Suite registration | manual and unverified: a new `*.test.js` that is not `require`d in `test/index.js` never runs and nothing detects it |

What the suite genuinely covers: schema creation and idempotent seeding, the `name` CHECK,
the cascade delete, CRUD, both filters, duplicate-email rejection (including case-insensitive
collision), interest-set replacement and ordering, all validation branches, bcrypt
accept/refuse, cookie sign/verify/tamper/expiry, the `requireAuth` redirect, seven HTTP
flows end-to-end, and one XSS assertion plus the Spanish labels and page containers.

What it does not cover: the 500 error handler, the `Secure` cookie branch, the `409` on edit,
the `parseId` edge cases, the WAL/`-shm` behaviour, `readConfig`'s defaults and warnings,
`formatDate`'s invalid-input fallback, and any browser-level behaviour (there is no client
JavaScript to test, but no visual or accessibility check either).

## Linting and Formatting

| Aspect | Finding |
|---|---|
| Linter | **none configured and none installed** — no `.eslintrc*`, `eslint.config.*`, no ESLint dependency, no `lint` script |
| Suppressions | one exists anyway: `// eslint-disable-next-line no-unused-vars` at `src/app.js:254`, a suppression for a linter that never runs |
| Formatter | none — no `.prettierrc*`, no `.editorconfig`; formatting is nevertheless consistent by hand (2-space indent, single quotes, trailing commas, ~95-column wraps) |
| Shell linting | no `.shellcheckrc`; `shellcheck` was not run by this scan |
| Style actually practised | `'use strict'` in every module; `/** … */` docblocks with `@param`/`@returns` on every exported function; camelCase identifiers; Spanish only in user-facing strings; no `var`, no unhandled promise, no `eval` |

## CI/CD

- **No pipeline exists**: no `.github/` directory at all (no workflows), no `.gitlab-ci.yml`,
  `Jenkinsfile`, `Makefile` or Azure pipeline file.
- **No git history exists either**: `git log` reports *"your current branch 'main' does not
  have any commits yet"* and `git status` lists the entire tree (including `node_modules/`
  and `data/`) as untracked. There is no revision to attach a build to, no baseline for a
  Brownfield test-baseline comparison, and no release artifact.
- Consequence: nothing runs the 28 tests automatically, so a regression is found only when a
  developer remembers to run `npm test`.

## Documentation Quality

| Aspect | Finding |
|---|---|
| README | **present and accurate** (121 lines): purpose and the "own application, no Nexus calls" boundary; requirements (Node 20+); install; the five environment variables in a table with defaults; the bcrypt hash generation command; how to export the variables; run; test (including how the runner works); where the data lives and what backup means; how the service catalogue is maintained; the layout map; an explicit single-user limitations list |
| Code comments | strong: every module opens with a docblock naming its responsibility and the requirement ids it serves (`FR1`–`FR9`, `NFR1`–`NFR6`); non-obvious decisions are explained (why `requireAuth` sits after `loginRoutes`, why `mapClientRow` exists, why ids outside the catalogue are dropped) |
| API documentation | none as a file — the HTTP contract lives in the code and in the tests; `README.md` gives the operational contract only |
| Operational guidance | `.env.example` (Spanish) documents each variable with a generation command for the secret and the hash |
| Agent-facing documentation | `AGENTS.md` exists, but its content is AI-DLC's own workspace guide plus the pi section the installer writes — not panel documentation |
| Accuracy gaps | the README's claim that the service catalogue's "existing client selections are preserved" holds for additions and reorderings; a **rename** in `SERVICES` produces a new row and orphans the old selection (`src/db/index.js:73-89` upserts by name). The installer's usage line still says `tools/pi-aidlc-init.sh` although the file is at the root (`pi-aidlc-init.sh:5`) |

## Code Quality Ratings (panel)

| Dimension | Rating | Evidence |
|---|---|---|
| Naming clarity | **Good** | `openDatabase`, `listClients`, `setClientServices`, `requireAuth`, `escapeHtml`, `parseId`, `flashFrom` are self-describing; `data-testid` values name the element they sit on |
| Function size | **Good** | helpers are 3–16 lines; the two largest functions are route handlers (`POST /clients/:id` at ~42 lines and `POST /clients` at ~30) and they are flat — no nesting deeper than two levels |
| Error handling | **Fair** | validation is explicit and per-field; `DuplicateEmailError` is translated precisely; a 500 page never leaks a stack trace. But async/unexpected errors all land in one `console.error` handler, database failures other than the unique-constraint case are not distinguished, and `parseCookies`' `decodeURIComponent` can throw on a malformed cookie (it is not wrapped) |
| Test presence | **Fair** | one suite per layer, all six reachable paths covered end-to-end; no coverage measurement, no negative tests for the error handler, and suite discovery is manual |
| Duplication | **Fair** | the create/edit routes repeat the validate → catch-duplicate → re-render shape (`src/app.js:111-202`); the flash/redirect idiom repeats three times; the two cookie serialisers (`src/domain/session.js:98-121`) differ only in value and `Max-Age` |
| Dead code | **Good** | no unused exports reachable only through tests except `formatDate`'s error branch; no commented-out blocks, no `TODO`/`FIXME`/`HACK` markers anywhere in `src/` or `test/` |

## Technical Debt Signals

| # | Signal | Location | Impact |
|---|---|---|---|
| 1 | **No migration mechanism** — one `CREATE TABLE IF NOT EXISTS` block applied on every open | `src/db/index.js:36-71, 99` | the first schema change in the next increment has no upgrade path for an existing `clients.db` |
| 2 | **Non-atomic write** — client row and interest set are two separate calls/transactions | `src/app.js:123-124` (create), `:185-186` (update) | a failure between them leaves a client with missing or stale interests |
| 3 | **`node_modules/` and `data/` are not ignored** | `.gitignore` holds only AI-DLC's managed block; `git status` shows both as untracked | the first `git add -A` commits the dependency tree and the live SQLite file with its WAL |
| 4 | **`.env` is not ignored** | same `.gitignore`; the file exists in the working tree | `SESSION_SECRET` and `ADMIN_PASSWORD_HASH` are one commit away from history |
| 5 | **Synchronous bcrypt on the request thread, no throttle** | `src/domain/session.js:31`; `POST /login` at `src/app.js:66-80` | every request stalls for a hash duration during a sign-in attempt, and passwords can be guessed without delay or lockout |
| 6 | **No CSRF protection** — all state changes are plain form POSTs, defended only by `SameSite=Lax` | `src/domain/session.js:105`; `src/app.js:111, 161, 210` | any same-site or sub-domain origin can drive state changes |
| 7 | **No security headers, no `Secure` cookie switch** | `src/app.js:242` (only `x-powered-by` is addressed); `src/server.js:52` hard-codes `secureCookies: false` | no CSP/frame-ancestors/HSTS/Referrer-Policy; the session cookie would travel over plain HTTP behind a TLS terminator |
| 8 | **No input length limits** | `src/domain/validation.js:39-60`; `notes TEXT` unbounded in `src/db/index.js:51` | only Express's default 100 kB body cap constrains growth of a client record |
| 9 | **Unpaginated list with per-id placeholder expansion** | `src/repositories/clients.js:96-99` and `:46-58` | one page render degrades linearly with the client table and eventually hits SQLite's bound-parameter ceiling |
| 10 | **Manual test registry** | `test/index.js:15-20` | a new suite silently never runs |
| 11 | **Layering inversion** | `src/domain/validation.js:11` imports `STATUSES` from the repository | the domain layer cannot be reused or tested without the data layer |
| 12 | **`parseInt` id parsing accepts a numeric prefix** | `src/app.js:33-35` | `/clients/12abc` acts on client 12 |
| 13 | **`decodeURIComponent` unguarded in cookie parsing** | `src/domain/session.js:92` | a malformed `Cookie` header can raise inside the auth path and reach the 500 handler |
| 14 | **Stale `allowScripts` key** | `package.json:19-21` names `better-sqlite3@11.10.0`; installed is 13.2.0 | install-script approval no longer matches the installed package |
| 15 | **Suppressed lint directive with no linter** | `src/app.js:254` | signals a lint discipline that does not exist; the 4-argument handler is undocumented in any config |
| 16 | **No structured logging or request tracing** | `src/app.js:256`, `src/server.js:62-63` | no request id, duration, or acting user is recorded; production diagnosis would rely on raw stdout |
| 17 | **Session shape is fixed and unrevocable** | `src/domain/session.js:14-15, 132-144` | one shared account, 8-hour absolute TTL, no renewal, no revocation list, no "sign out everywhere" |
| 18 | **No responsive breakpoints** | `src/public/styles.css` — 41 class selectors, zero `@media` rules | the panel is desktop-only by construction |
| 19 | **Installer: line-range help, stale usage path, refresh promise not honoured, unpruned personas, no version checks** | `pi-aidlc-init.sh:27`, `:5`, `:51-53` vs `:17-18`, `:96-104`, `:39-41` | help text drifts with the header; re-running after `aidlc update` does not refresh the engine tree; renamed personas leave stale pi subagents |
| 20 | **No repository baseline** | `git log` has no commits | no rollback point and no diffable history for any later increment |

Absent by inspection: no `TODO`/`FIXME`/`HACK` marker, no hard-coded credential, hostname or
magic number in `src/`, `test/` or `package.json` (the only literal URL is the documented
release page in the installer's error message), and no commented-out code block.

## Recommendations for Later Stages

Observations only — no decision is taken here.

- Give the repository a baseline commit **after** adding `node_modules/`, `data/` and `.env`
  to `.gitignore`, so the next increment has a tree to diff and a test baseline to compare.
- Decide the schema-evolution approach before touching `src/db/index.js`; there is nothing to
  extend today.
- Consider making the create/edit write a single transaction before adding another child
  table.
- Add the quality gate this project currently lacks: a `lint` script with an actual linter,
  a CI workflow running `npm test`, and a coverage floor if the Testing Posture asks for one.
- Replace the `test/index.js` registry with discovery (a glob or `--test` over the directory)
  so suites cannot be silently skipped.
- Keep `pi-aidlc-init.sh` out of the panel's delivery scope: it is harness tooling, not
  product code.

## Focused Scan Update — Client Password Setup Quality (2026-12-14)

The focused run re-verified the password-setup flow, CSRF layer, auth routes and two test suites. Prior ratings and debt rows above are preserved for the rest of the application; the following updates and new signals apply to the current code shape.

### Focused test results (read-only; tests were not executed)

| File | Lines | Cases | Focus |
|---|---|---|---|
| `test/auth-domain.test.js` | 161 | 7 | `tokens` hashing/matching, API-key prefix, CSRF `csrfTokenFor`/`verifyCsrfToken`, `requireCsrf` safe pass / tokenless reject / token accept, login throttle window, staff vs client session separation, client payload claims |
| `test/client-routes.test.js` | 196 | 7 | client sign-in + staff-route isolation, cross-company 404, entitlement activate/deactivate, CSRF 403 refusal writes nothing, sixth-attempt throttle 429, sign-out cookie clear, staff sign-in regression |

- **Notable coverage gap (masks the bug)**: neither suite fetches the rendered `/consola/clave/:token` page and asserts its HTML contains `_csrf`. `test/staff-routes.test.js` does exercise the POST, but only through `test/http-helpers.js`, whose `post()` helper unconditionally appends `_csrf` bound to `sessionValue ?? ''` (`test/http-helpers.js:109-123`). The rendered form in `src/views/console/setPassword.js` has no hidden field, so a real browser gets 403 while the test passes.
- **No coverage config or CI** remains true; the two suites are registered via the manual `test/index.js` pattern (not inspected in this focused run).

### Focused code-quality ratings

| Dimension | Rating | Evidence |
|---|---|---|
| Naming clarity | **Good** | `requireCsrf`, `tokenForRequest`, `bindingValue`, `findPasswordToken`, `consumePasswordToken`, `setPasswordPage` are self-describing |
| Function size | **Good** | focused functions are 3–20 lines; the longest handler is `POST /consola/clave/:token` at ~35 lines, flat with early returns |
| Error handling | **Good** | distinct Spanish messages and status codes (`400` short/mismatch, `410` invalid/used link, `403` CSRF, `429` throttle); `consumePasswordToken` wraps read+update in a transaction; `setPassword` validates length and uses typed validation errors in the repository |
| Test presence | **Fair** | CSRF helper and unit behaviour are tested, but the HTTP test harness injects `_csrf` and no test asserts the set-password form carries the hidden field — the exact failure shipped |
| Duplication | **Good** | `csrfToken(req)` is defined once per router (`src/routes/auth.js:37`); `setPasswordPage` is called from seven branches but each call is one line |
| Dead code | **Good** | no TODOs/FIXMEs in the focused files; all exports used between modules or tests |

### Focused technical debt signals (additions to the table above)

| # | Signal | Location | Impact |
|---|---|---|---|
| 21 | **Set-password form omits required CSRF hidden field** — `setPasswordPage` accepts no `csrfToken` and renders no `_csrf` input, while `requireCsrf` is mounted globally and rejects tokenless `POST`s with 403 | `src/views/console/setPassword.js:28-51`; `src/routes/auth.js:116-159`; `src/app.js:40-47`; `src/domain/csrf.js:69-90` | **Confirmed root cause of the active bug**: a browser can never define the client account password; `POST /consola/clave/:token` always answers 403 before the handler runs |
| 22 | **HTTP test helper always injects `_csrf`**, hiding forms that omit the token | `test/http-helpers.js:109-123`; `test/staff-routes.test.js:41-57` | regression tests pass while the real rendered form cannot submit; a page-level assertion is needed |
| 23 | **Prior debt #6 (No CSRF protection) is superseded** for most forms | `src/domain/csrf.js`; `_csrf` inputs verified in `src/views/login.js:20`, `src/views/console/signIn.js:34`, `src/views/account.js:61,125,179,212`, `src/views/form.js:92`, `src/views/detail.js:100`, console views | CSRF now exists and is enforced globally; the remaining gap is the single missing field in `setPasswordPage` |
| 24 | **Prior line references in prose above point to the older `src/app.js`** (263 lines) | `src/app.js` is now 70 lines and delegates to `src/routes/*` | readers must consult the focused update in `code-structure.md` / `api-documentation.md` for the current route layout |

### Focused recommendations

- Pass a token into `setPasswordPage` (`csrfToken(req)` from `src/routes/auth.js:37`) and render `<input type="hidden" name="_csrf" value="${escapeHtml(csrfToken)}" />` in the form; include it on every re-render branch (200, 400, 410).
- Add a regression test that fetches `GET /consola/clave/:token`, parses the rendered form, asserts the `_csrf` hidden input exists, and submits only the fields present in the HTML — not a helper-injected token.
- Consider making `test/http-helpers.js` support an opt-out so missing-CSRF regressions can be caught by the HTTP suite.

## Cross-References

- What this assessment rests on (coverage, skips): `reverse-engineering-timestamp.md`
- Dependency-level risks: `dependencies.md`
- Architecture that produces signals 2, 3, 8, 9, 11: `architecture.md`
