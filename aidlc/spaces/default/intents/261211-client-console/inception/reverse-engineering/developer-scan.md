# Developer Code Scan — AN-Clients-Test (full rescan)

## Developer Code Scan Results

### Scan Coverage

- **Analyzed deeply**:
  - `./` (repository root inventory: `ls -a`, `.gitignore`, `.gitattributes`, `git log` / `git status` / `git ls-files`)
  - `package.json`
  - `README.md`
  - `.env.example`
  - `pi-aidlc-init.sh` (all 158 lines)
  - `src/app.js` (263 lines)
  - `src/server.js` (82 lines)
  - `src/db/index.js` (106 lines)
  - `src/repositories/clients.js` (202 lines)
  - `src/domain/` — `validation.js` (62 lines), `session.js` (155 lines)
  - `src/views/` — `layout.js`, `login.js`, `list.js`, `form.js`, `detail.js`, `notFound.js`
  - `test/` — `index.js`, `helpers.js`, `db.test.js`, `clients-repository.test.js`, `validation.test.js`, `session.test.js`, `routes.test.js`, `views.test.js`
- **Skimmed only**:
  - `src/public/styles.css` (304 lines) — read the first 40 lines and listed every selector and the `:root` custom-property block; not read line by line. No `@media` rule and no framework/bundler exists in it.
  - `package-lock.json` — read only the resolved versions of `express`, `better-sqlite3` and `bcryptjs` and the `lockfileVersion`; the transitive tree was not enumerated.
- **Left out** (unopened, not the project's code):
  - `.aidlc/` (AI-DLC engine install)
  - `aidlc/` (AI-DLC workspace: memory, intent records, codekb)
  - `.opencode/` (opencode projection)
  - `.pi/` (pi harness surfaces and generated personas)
  - `node_modules/`
  - `data/` (the local SQLite file and its WAL/SHM companions)
  - `.git/`
  - the AI-DLC-marked sections of `AGENTS.md`, `.gitignore`, `.gitattributes`, `opencode.json`
  - `.env` — left unopened on purpose: it holds live secrets (`SESSION_SECRET`, `ADMIN_PASSWORD_HASH`). `.env.example` documents the same five variables and was read instead.

Nothing else was skipped for build-output, IDE-cache or NuGet reasons: no `dist/`, `build/`, `target/`, `coverage/`, `.vs/`, `.idea/`, `__pycache__/` or `.next/` exists in this repository. No test, build or program of the project was executed; only files were read, plus `node --version` / `npm --version` metadata and git plumbing (`git log`, `git status`, `git ls-files`).

### Packages Found

- `an-clients-test` — private npm package, CommonJS, one deployable app — JavaScript (Node.js 22) — the client administration panel; entry `src/server.js`, test command `node --test test/`
- `ai-dlc-on-pi bootstrap` — not a package, a single Bash program — Bash 5 with an embedded Python 3 program — `pi-aidlc-init.sh`, the installer that materialises AI-DLC on the pi harness into a target folder

There is one `package.json` and no workspaces, no monorepo, no second manifest, and no `pyproject.toml`/`requirements.txt`/`Makefile`/`Dockerfile`.

### Build System

- **Type**: npm (scripts only). No bundler, transpiler, compiler or code generator in the run path, and no build step at all.
- **Config Files**: `package.json` (scripts `start`, `test`; `engines.node >= 20`), `package-lock.json` (lockfileVersion 3), `.env.example` (the five runtime variables), `.gitignore` (AI-DLC's managed block only — it does NOT ignore `node_modules/` or `data/`).
- **Build Dependencies**: none declared. `devDependencies` does not exist; the test runner is Node's built in `node:test`, so nothing is installed for testing. Runtime dependencies are `express`, `better-sqlite3`, `bcryptjs`; `better-sqlite3` is the only one needing a native prebuild at `npm install` time.

### APIs Discovered

- HTTP (server-rendered HTML, no JSON API) — `src/app.js` — **11 route handlers** in 3 groups:
  - unauthenticated: `GET /login`, `POST /login`, `POST /logout` (`src/app.js:58,66,82`)
  - authenticated panel: `GET /`, `GET /clients/new`, `POST /clients`, `GET /clients/:id`, `GET /clients/:id/edit`, `POST /clients/:id`, `GET /clients/:id/delete`, `POST /clients/:id/delete` (`src/app.js:89,105,111,142,148,161,204,210`)
  - fallbacks: catch-all 404 handler (`:250`) and a 4-argument error handler rendering a 500 page (`:255`)
- Static file surface: `/public` mounted from `src/public` with `maxAge: '1h'` (`src/app.js:244`).
- CLI — `pi-aidlc-init.sh` — 3 invocations plus `-h`/`--help` (see `api-documentation.md`).
- No GraphQL, gRPC, message-queue or webhook surface. No exported JSON contract; the only programmatic API is the CommonJS export surface of `src/app.js` (`createApp`), `src/db/index.js` (`openDatabase`, `seedServices`, `SERVICES`, `DEFAULT_DB_PATH`), `src/repositories/clients.js` (9 exports), `src/domain/session.js` (10 exports), `src/domain/validation.js` (3 exports), `src/views/*` (one page-builder per file), `src/server.js` (`readConfig`, `start`, `DEFAULT_PORT`).

### Frameworks & Libraries

- `express` — 4.22.3 resolved (declared `^4.21.2`) — HTTP routing, `express.urlencoded({extended:false})` body parsing, `express.static`
- `better-sqlite3` — 13.2.0 resolved (declared `^13.2.0`) — synchronous SQLite driver, the only data store
- `bcryptjs` — 2.4.3 resolved (declared `^2.4.3`) — pure-JS bcrypt for the shared-password hash
- `node:test` + `node:assert/strict` — built in, no dependency — the entire test framework
- `node:http` via `app.listen` — the server runtime; no reverse proxy, no TLS termination in code
- No template engine (views are plain template literals), no CSS framework, no bundler, no ORM, no migration tool, no linter package
- Harness side: AI-DLC engine installed in `.aidlc/` and the pi shim in `.pi/` — infrastructure, not this repository's code

### Test Coverage

- **Test Directories**: `test/` — 6 `*.test.js` suites plus `test/helpers.js` (temp-dir and fixture factories) and `test/index.js` (the entry shim that `require`s every suite)
- **Test Frameworks**: Node's built-in runner (`node:test`, `node:assert/strict`), invoked as `npm test` → `node --test test/`
- **Suite sizes (test cases counted, not executed)**: `db.test.js` 4, `clients-repository.test.js` 5, `validation.test.js` 4, `session.test.js` 4, `routes.test.js` 7, `views.test.js` 4 — **28 tests total**
- **How they run**: `test/index.js` exists because on Node 22 `node --test test/` resolves the directory as a module path, so the directory needs an entry file; every new suite must be registered there by hand (`test/index.js:15-20`). `routes.test.js` starts the real app on an ephemeral port (`listen(0)`) and drives it with `fetch` using `redirect: 'manual'`; it signs the session cookie directly with `signSession` instead of posting credentials. Every suite opens its own SQLite file under `test/.tmp/` and removes it afterwards, so `./data/clients.db` is never touched.
- **Coverage Config**: absent — no `c8`/`nyc` config, no coverage threshold, no coverage script. Nothing asserts which lines the 28 tests reach.

### Code Quality Indicators

- **Linting**: no linter is configured or installed — no `.eslintrc*`, `eslint.config.*`, `.prettierrc*`, `.editorconfig`, `.shellcheckrc`, and no `lint` script in `package.json`. One suppressed-warning directive exists anyway, `// eslint-disable-next-line no-unused-vars` at `src/app.js:254`, so a suppression is in the tree for a linter that never runs.
- **CI/CD**: none. No `.github/` (no workflows), no `.gitlab-ci.yml`, `Jenkinsfile` or `Makefile`; `ls -a` at the root shows no CI folder at all.
- **Documentation**: `README.md` (121 lines) is accurate and unusually good for a local panel — purpose, requirements, the five environment variables with defaults, how to generate the bcrypt hash, run and test commands, where the data lives, the service catalogue's maintenance model, layout map, and an explicit "this increment is single-user and local" limitations list. `pi-aidlc-init.sh:1-21` documents its own contract, and both programs use `/** … */` JSDoc-style block comments with `@param`/`@returns` on every exported function. Inline comments cite the intent's requirement IDs (`FR1`–`FR9`, `NFR1`–`NFR6`) throughout `src/`.
- **Naming and consistency**: consistent layering vocabulary (`routes` → `repository` → `db`, `domain/` for rules), camelCase mapping at the repository boundary (`mapClientRow`, `src/repositories/clients.js:22`) so views never see snake_case columns, one escaping helper used everywhere (`escapeHtml`, `src/views/layout.js:28`).
- **Version control state**: the repository has **no commits at all** — `git log` reports "your current branch 'main' does not have any commits yet" and `git status` lists the entire tree as untracked, including `node_modules/` and `data/`. `head_commit` is therefore `unknown`.
- **Toolchain observed**: `node v22.23.4`, `npm 10.9.9` on the scanning machine; nothing in the repository pins a Node version beyond `engines.node >= 20`.

### Technical Debt Signals

1. `node_modules/` and `data/` are not ignored — `.gitignore` holds only AI-DLC's managed block (`# BEGIN AI-DLC:gitignore` … `# END`), and `git status` shows both as untracked-and-addable. A first `git add -A` would commit the dependency tree and the live SQLite file, which also holds the WAL.
2. `.env` exists, is untracked and is not ignored either — `SESSION_SECRET` and `ADMIN_PASSWORD_HASH` are one `git add` away from history.
3. No migration path: the schema is one `CREATE TABLE IF NOT EXISTS` block executed on open (`src/db/index.js:36-71`, applied at `:99`). Adding a column or table in the next increment has no version table, no ordered migration files, no upgrade step.
4. Client write and service-link write are not one transaction — `POST /clients` does `createClient` then `setClientServices` as two calls (`src/app.js:120-121`), and the same split exists on update (`:180-181`). Only `setClientServices` is transactional internally (`src/repositories/clients.js:181`), so a failure between them leaves a client with no interests.
5. Synchronous bcrypt in the request path: `bcrypt.compareSync` (`src/domain/session.js:31`) blocks the single-threaded event loop for the duration of the hash, and `POST /login` has no throttle, delay or lockout (`src/app.js:66-80`). Every other request stalls during a login attempt.
6. No CSRF token anywhere; the only defence is `SameSite=Lax` on the session cookie (`src/domain/session.js:105`). All state changes are plain form POSTs.
7. Security headers absent apart from `app.disable('x-powered-by')` (`src/app.js:242`): no CSP, no `X-Frame-Options`/frame-ancestors, no HSTS, no `Referrer-Policy`. `secureCookies` is hard-coded `false` (`src/server.js:58`) with no environment switch and no `trust proxy`, so the cookie is never marked `Secure` even behind TLS.
8. No input length limits: `validateClient` checks only presence and email shape (`src/domain/validation.js:39-52`), and the `notes` column is unbounded `TEXT`, while the only body cap is Express's default 100 kB.
9. `parseInt` id parsing accepts a numeric prefix — `parseId` (`src/app.js:33`) turns `/clients/12abc` into client 12.
10. Unpaginated list: `listClients` selects every row and then issues one `IN (?,?,…)` query with one placeholder per client (`src/repositories/clients.js:46-58, 96-99`) — a single page render degrades with table size and eventually hits SQLite's bound-parameter ceiling.
11. Manual test registration: a new suite silently never runs unless its `require` is added to `test/index.js` (`test/index.js:15-20`); nothing verifies the suite list.
12. `allowScripts` pins `better-sqlite3@11.10.0` while the dependency is `^13.2.0` and the lock resolves `13.2.0` (`package.json:19-21`) — a stale entry for a version the tree no longer contains.
13. Layering inversion: `src/domain/validation.js:11` imports `STATUSES` from `src/repositories/clients.js`, so the domain layer depends on the data layer.
14. No structured logging or request tracing: the error handler and the startup lines use `console` (`src/app.js:256`, `src/server.js:70-73`), and nothing records request ids, durations or the acting user.
15. Session shape is fixed: one shared account, 8-hour absolute TTL, no renewal, no revocation list, no logout-everywhere — `requireAuth` only checks signature and expiry (`src/domain/session.js:132-142`). `req.session.user` is the only identity downstream code can read.
16. `pi-aidlc-init.sh` carries its own long-standing debt: line-range `--help` (`sed -n '2,22p'`, `:27`), a stale `tools/` usage path (`:5`), a step-1 skip that contradicts the "refresh after `aidlc update`" promise (`:51-53` vs `:17-18`), an unpruned `.pi/agents/` (`:96-104`) and no version check for `aidlc`/`python3` (`:39-41`).
17. No TODO/FIXME/HACK marker exists anywhere in `src/` or `test/`; the single suppression comment is item at `src/app.js:254`.

## Handoff Summary

- **Intent-relevant finding**: the surface the next increment will extend is a complete, layered Express 4 + better-sqlite3 panel with exactly 11 route handlers in one file (`src/app.js`), one repository module for all SQL (`src/repositories/clients.js`), one schema block executed idempotently on open (`src/db/index.js:36-71`), one signed-cookie session with no user table (`src/domain/session.js`), a template-literal view layer whose only escaping path is `escapeHtml` in `src/views/layout.js:28`, and 28 `node:test` cases across 6 suites that run through the `test/index.js` shim. Any new screen or table has to be added to those five files in their existing order (route → repository → schema → view → escaping → suite registration) because there is no router module split, no migration mechanism and no automatic test discovery.
- **Risks / follow-up**:
  - No commit exists in the repository (`head_commit: unknown`), so no test baseline can be pinned to a revision and no change is diffable yet.
  - Schema evolution has no migration mechanism at all — the next increment's data change needs one invented, not extended.
  - Client-plus-services writes are not atomic (`src/app.js:120-121`, `:180-181`); an increment that adds another child table will multiply that window.
  - `node_modules/` and `data/` are unignored and `.env` is unignored: committing before `.gitignore` is fixed would leak the live database and the session secret.
  - Every state-changing route is a form POST with no CSRF token; `SameSite=Lax` is the whole defence, and `secureCookies` is hard-coded `false`.
  - `bcrypt.compareSync` on the request path plus no login throttle means the single-process panel can be stalled by sign-in traffic.
  - The list view selects and renders every client with no pagination; growth in the client table degrades it directly.
  - Tests are only reachable through the hand-maintained `test/index.js` list, so a new suite can be silently skipped.
  - `pi-aidlc-init.sh` is harness tooling and stays outside the panel's delivery scope; its documented refresh promise and help mechanism remain inaccurate.
