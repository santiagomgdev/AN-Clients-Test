# Technology Stack — AN-Clients-Test

## Languages

| Language | Where | Extent |
|---|---|---|
| JavaScript (CommonJS, ES2022, Node.js) | `src/` (12 files) and `test/` (8 files) | 1 299 lines of application code + 695 lines of tests. `'use strict'` at the top of every file; no TypeScript, no JSX, no transpiler |
| CSS (plain) | `src/public/styles.css` | 304 lines, 41 class selectors, `:root` custom properties; no preprocessor, no framework |
| HTML | Emitted from template literals in `src/views/` | No `.html` template files and no template engine |
| SQL (SQLite dialect) | `src/db/index.js` (DDL) and `src/repositories/clients.js` (DML) | Three tables, two indexes, prepared statements only |
| Bash 5 | `pi-aidlc-init.sh` | 158 lines: argument parsing, install orchestration, documentation writes |
| Python 3 | `pi-aidlc-init.sh:70-107` | 38-line embedded converter (`pathlib`, `re`, `sys` — standard library only) |
| Spanish prose | User-facing strings in `src/` and `README.md`/`.env.example` | Interface language; code identifiers and comments are English |

## Runtimes and Toolchain

Versions observed on the scanning machine; the repository pins almost nothing.

| Tool | Version | Role | Pinned by |
|---|---|---|---|
| Node.js | v22.23.4 observed | The only runtime for the panel | `package.json` `engines.node >= 20` — no `.nvmrc`, no `.tool-versions` |
| npm | 10.9.9 observed | Install and script runner | `package-lock.json` (lockfileVersion 3) |
| SQLite | embedded in `better-sqlite3` 13.2.0 | Database engine | implied by the driver version |
| Bash | 5.x observed | `pi-aidlc-init.sh` interpreter | `#!/usr/bin/env bash` — no floor asserted |
| Python | 3.x observed | Embedded persona converter only | not asserted; `command -v python3` is the only check |
| git | 2.x observed | `git init` in the installer | not asserted |

**Node 22 specifics the code depends on**: `--env-file-if-exists` in the `start` script
(`package.json:8`) and the `node --test <dir>` resolution behaviour that forces
`test/index.js` to exist. Both are reasons `engines.node >= 20` is a minimum rather than a
description.

## Frameworks

### Application

| Framework | Declared | Resolved | Use |
|---|---|---|---|
| Express | `^4.21.2` | 4.22.3 | Routing (11 handlers), `express.urlencoded({extended:false})`, `express.static` with `maxAge: '1h'` |
| better-sqlite3 | `^13.2.0` | 13.2.0 | Synchronous SQLite driver, prepared statements, `db.transaction`, pragmas |
| bcryptjs | `^2.4.3` | 2.4.3 | Pure-JS bcrypt (`compareSync`) for the single shared password hash |

**No** template engine (EJS/Pug/Handlebars), **no** ORM/query builder (Sequelize/Knex/
Prisma), **no** session middleware (`express-session`), **no** auth library (Passport),
**no** validation library (Joi/Zod/express-validator), **no** security middleware (helmet,
csurf), **no** logger (morgan/pino), **no** CSS framework and **no** bundler.

### Test

| Framework | Declared | Use |
|---|---|---|
| `node:test` | built in | `test()`, `test.afterEach()` — the whole suite |
| `node:assert/strict` | built in | assertions |
| `node:events` (`once`) | built in | waiting for `server.on('listening')` in `test/routes.test.js` |
| `fetch` (global) | built in (Node 18+) | real HTTP assertions with `redirect: 'manual'` |

There is no test-framework dependency at all, and **no** `devDependencies` block: the test
command runs with the runtime dependencies only.

## Libraries

Only the three runtime packages above. Total installed tree: `express` plus its own
transitive dependencies, `better-sqlite3` (native binding), `bcryptjs`. Nothing else is
declared (`dependencies.md` records the tree and its risks).

## Configuration Surface

| Variable | Purpose | Default in code |
|---|---|---|
| `PORT` | HTTP listen port | 3000 (`src/server.js:15, 47`) |
| `SESSION_SECRET` | HMAC key for the session cookie | random 32 bytes per process + warning (`:30-37`) |
| `ADMIN_USER` | Shared staff account name | `admin` (`:49`) |
| `ADMIN_PASSWORD_HASH` | bcrypt hash of the shared password | empty ⇒ sign-in refuses everything + warning (`:39-45`) |
| `DB_PATH` | SQLite file path | `<repo>/data/clients.db` (`src/db/index.js:15`) |

`.env.example` documents all five in Spanish. `npm start` loads `.env` through
`node --env-file-if-exists=.env`; nothing else in the code reads a `.env` file. There is no
config file in any other format, and no secret is committed in code.

## Build System

- **Type**: npm scripts only. **No build step exists**: `npm start` is
  `node --env-file-if-exists=.env src/server.js`, and `npm test` is `node --test test/`.
- **Config files**: `package.json`, `package-lock.json`, `.env.example`.
- **Native compilation**: `better-sqlite3` needs a prebuilt binary or a toolchain at
  `npm install` time. `package.json` carries an `allowScripts` entry naming
  `better-sqlite3@11.10.0`, a version the tree no longer contains (declared `^13.2.0`,
  resolved 13.2.0) — see `code-quality-assessment.md`.

## Version Management

- The only version pins are the three caret ranges in `package.json` and the exact
  resolutions in `package-lock.json`.
- No `.nvmrc`, `.node-version`, `.tool-versions`, `.python-version`, `Dockerfile` or CI
  matrix constrains the runtime.
- `pi-aidlc-init.sh` requires `aidlc` and `python3` on `PATH` but asserts no versions.
- The repository has **no commit at all**, so no release is tagged and no version of this
  code exists to reference.

## Harness Scaffolding Present in the Workspace (not this project's technology choices)

The AI-DLC engine install (`.aidlc/`), the opencode projection (`.opencode/`,
`opencode.json`), the pi harness surfaces and generated personas (`.pi/`), and the AI-DLC
workspace (`aidlc/`) are installations, not choices of this repository. They are not
documented as part of its stack.

## Focused Scan Update — Client Password Setup (2026-12-14)

No new third-party dependency was introduced by the password-setup/CSRF area verified in this run:

- **`src/domain/csrf.js`** uses Node's built-in `node:crypto` only (`createHmac('sha256', secret)`, `timingSafeEqual`) — no `csurf` or other CSRF library.
- **`src/repositories/accounts.js`** uses `bcryptjs` (`hashSync` with cost 10 for owner passwords) and `../domain/tokens` (SHA-256 hashing of one-time tokens via `node:crypto`).
- **`src/routes/auth.js`** uses `express.Router()` (Express 4.22.3); no throttling library (`src/domain/throttle.js` is project code).
- **`src/views/console/setPassword.js`** is a template-literal view using `escapeHtml` from `src/views/layout.js` and defaults from `src/domain/parameters.js`; no new framework.
- **`src/app.js`** still uses `express`, `node:path` and the project modules; middleware chain now includes `requireCsrf` and `createLoginThrottle` from project code.
- **Tests** (`test/auth-domain.test.js`, `test/client-routes.test.js`) still use Node built-ins (`node:test`, `node:assert/strict`, global `fetch`, `node:events`) plus `bcryptjs` in `test/http-helpers.js`; no new test dependency.

The declared dependency graph and resolved versions recorded above remain the whole third-party surface for the focused area.

## Cross-References

- Declared/transitive dependency detail and risk: `dependencies.md`
- Which component uses which library: `component-inventory.md`
- Test runner layout and counts: `code-quality-assessment.md`
