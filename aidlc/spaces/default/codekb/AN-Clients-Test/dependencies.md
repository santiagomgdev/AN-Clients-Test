# Dependencies — AN-Clients-Test

## Manifest Status

| Manifest | Present | Content |
|---|---|---|
| `package.json` | yes | 3 runtime `dependencies`, **no `devDependencies`**, 2 scripts, `engines.node >= 20`, an `allowScripts` entry |
| `package-lock.json` | yes | `lockfileVersion: 3`, the full resolved tree |
| `pyproject.toml` / `requirements.txt` | no | the embedded Python program uses only the standard library |
| `Makefile`, `Dockerfile`, `docker-compose.yml` | no | nothing is built or containerised |
| `cdk.json`, `serverless.yml`, `template.yaml` | no | no infrastructure as code |

## Declared Runtime Dependencies

| Package | Declared | Resolved in lock | Why it is there |
|---|---|---|---|
| `express` | `^4.21.2` | 4.22.3 | HTTP server, routing, form body parsing, static mounting |
| `better-sqlite3` | `^13.2.0` | 13.2.0 | SQLite driver — native binding, loaded at startup |
| `bcryptjs` | `^2.4.3` | 2.4.3 | bcrypt hash comparison for the single shared password |

These three are the entire declared graph; everything below them is transitive and appears
only in `package-lock.json`.

## Build-Time Dependencies

**None declared.** There is no compiler for the project's own code, no bundler, no
transpiler, no code generator and no postinstall hook authored here. The one build-time
event is the `better-sqlite3` native addon: `npm install` must fetch a prebuilt binary or
compile one, which is what the `allowScripts` entry in `package.json:19-21` is for. That
entry names `better-sqlite3@11.10.0` while the installed version is 13.2.0 — a stale key
(see `code-quality-assessment.md`).

## Test Dependencies

**None.** The suite runs on Node built-ins only:

| Facility | Source | Used by |
|---|---|---|
| Test runner and hooks | `node:test` (`test()`, `test.afterEach()`) | all six suites |
| Assertions | `node:assert/strict` | all six suites |
| Server-listening wait | `node:events` (`once`) | `test/routes.test.js` |
| Real HTTP client | global `fetch` | `test/routes.test.js` |
| Hashing in fixtures | `bcryptjs` (already a runtime dependency) | `test/session.test.js`, `test/routes.test.js` |

Because there is no test dependency, `npm test` works after a production-only install — and
also means no coverage tool is available at all.

## Runtime Dependencies of `pi-aidlc-init.sh`

### Checked before use

| Dependency | Check | Failure |
|---|---|---|
| `aidlc` CLI | `command -v aidlc` | `die "aidlc is not on PATH…"`, exit 1 |
| `python3` | `command -v python3` | `die "python3 is needed…"`, exit 1 |

### Used but not pre-checked

| Dependency | Used at | Note |
|---|---|---|
| `git` | `pi-aidlc-init.sh:53` | a missing `git` fails through `set -e` with git's own error |
| `sed` | `:27` (help range), `:28` (strip `# `) | written to work with GNU and BSD sed |
| `grep` | `:114` (`grep -q '^## pi host surfaces'`) | POSIX `-q` |
| `cp`, `mkdir` | `:64-67` | `mkdir -p` recursive |
| `env`, `command` | `:36, 39, 43, 47` | `env -u` strips `AIDLC_PROJECT_DIR` / `CLAUDE_PROJECT_DIR` |
| `printf`, `cat` | status and documentation output | quoted heredocs |
| `basename`, `dirname` | usage line, `HERE` resolution | `BASH_SOURCE[0]`-based |

### Input artifacts consumed

| Artifact | Location | Contract |
|---|---|---|
| pi template surfaces | `$TEMPLATE/{settings.json,prompts/aidlc.md,extensions/aidlc.ts}` | the extension and prompt are existence-checked; `settings.json` is copied unvalidated |
| AI-DLC agent definitions | `$TARGET/.aidlc/agents/*.md` | YAML frontmatter with `name:` and `description:`, body copied verbatim |
| Engine-install sentinel | `$TARGET/.aidlc/tools/data/harness.json` | its presence means "already installed" |

## Internal (Cross-Component) Dependencies

Panel:

| From | To | Kind |
|---|---|---|
| `src/server.js` | `src/db/index.js`, `src/app.js` | composition: builds both, hands one to the other |
| `src/app.js` | `src/repositories/clients.js`, `src/domain/validation.js`, `src/domain/session.js`, all six view modules | direct `require` |
| `src/domain/validation.js` | `src/repositories/clients.js` | **layering inversion**: imports `STATUSES` from the data layer (`:11`) |
| page view modules | `src/views/layout.js` | shared shell, `escapeHtml`, `formatDate`, status maps |
| `src/repositories/clients.js` | the injected `db` | no module imports at all — the cleanest boundary in the tree |
| `test/index.js` | all six suites | manual registry; a new suite is invisible until added |
| every suite | `src/*` and `test/helpers.js` | fixtures built from the shapes the repository accepts |

Installer:

| From | To | Kind |
|---|---|---|
| `pi-aidlc-init.sh` | the four step components | sequential calls inside one file |
| `Persona Converter` | `Engine Tree Initializer` | hard ordering: reads `.aidlc/agents/*.md`, so step 3 must follow step 1 |
| `AGENTS.md Host-Section Writer` | `Engine Tree Initializer` | ordering: `aidlc config` creates `AGENTS.md`, the writer appends |
| `pi Surface Installer` | the template `.pi/` folder | data dependency (`--from`, default the parent repository) |

No circular dependency exists anywhere in `src/` or `test/`.

## External Services and Out-of-Workspace Dependencies

- **None.** The panel makes no outbound network call: no Nexus microservice, no email, no
  SMS, no payment, no cloud storage, no telemetry, no analytics. The README states this
  explicitly (`README.md:9-11`).
- The only network listener is the panel's own `app.listen(config.port)`.
- `pi-aidlc-init.sh` prints a release URL in one error message
  (`https://github.com/awslabs/aidlc-workflows/releases`) but never fetches anything.
- The Atlantis-Nexus platform the panel is *about* is not a dependency of this repository:
  nothing in `src/` imports or calls it.
- Runtime data dependency of a different kind: the **local SQLite file** at `DB_PATH`
  (default `./data/clients.db`) with its `-wal` and `-shm` companions. It is created and
  seeded by the application itself, and it is **not** ignored by `.gitignore`.

## Dependency Risk Summary

| Risk | Evidence | Consequence |
|---|---|---|
| Native addon in the install path | `better-sqlite3` 13.2.0 | `npm install` needs a prebuild or a C++ toolchain; a Node major upgrade can break the ABI until the package catches up |
| Stale `allowScripts` key | `package.json:19-21` pins `11.10.0`, resolved is 13.2.0 | install-script approval may not apply to the version actually installed |
| Unpinned runtime floor | `engines.node >= 20`; code relies on Node 22 behaviour (`--env-file-if-exists`, `node --test <dir>` resolving to `test/index.js`) | the declared minimum is lower than the practical one |
| Pure-JS bcrypt | `bcryptjs` 2.4.3, `compareSync` called on the request thread (`src/domain/session.js:31`) | slower than native `bcrypt` and it blocks the event loop for the duration |
| Express 4 majors behind | `^4.21.2` (5.x exists upstream) | upgrade work deferred, and Express 4's default body limit and error semantics are baked into the route code |
| No dependency scanning | no CI, no `audit` script, no lockfile-review step | a future advisory in `express`/`better-sqlite3` would go unnoticed |
| Unpinned `aidlc`/`python3` for the installer | `pi-aidlc-init.sh:39-41` | a release that changes the agent frontmatter shape silently reduces the generated persona set |
| Silent parse skips | `pi-aidlc-init.sh:88-99` | a persona-format change upstream is invisible |

## Focused Scan Update — Client Password Setup Dependencies (2026-12-14)

The focused run re-verified these internal edges in the password-setup area:

| From | To | Kind |
|---|---|---|
| `src/app.js` | `src/domain/csrf.js` (`requireCsrf`) | direct `require` — global middleware mounted at `:40-47` |
| `src/app.js` | `src/domain/throttle.js` (`createLoginThrottle`) | default parameter injection at `:31` |
| `src/app.js` | `src/routes/auth.js` (`authRoutes`, `LOGIN_ERROR`), and `client`/`accounts`/`staff`/`api` routers + `src/views/notFound.js` | direct `require` and router mounts (`:51-55`) |
| `src/routes/auth.js` | `src/repositories/accounts.js` | account lookup, password hash lookup, one-time token find/consume, `setPassword` |
| `src/routes/auth.js` | `src/domain/session.js` | staff session read/sign/verify, client session sign/read, cookie serialisation, password verification |
| `src/routes/auth.js` | `src/domain/csrf.js` (`tokenForRequest`) | embeds CSRF token in pages; `setPasswordPage` call omits it |
| `src/routes/auth.js` | `src/domain/throttle.js` (`BLOCKED_MESSAGE`) | client sign-in throttle messaging |
| `src/routes/auth.js` | `src/views/login.js`, `src/views/console/signIn.js`, `src/views/console/setPassword.js` | page rendering |
| `src/views/console/setPassword.js` | `src/views/layout.js` (`escapeHtml`), `src/domain/parameters.js` (`defaults`), `src/views/console/layout.js` (`consoleLayout`) | direct `require`; pure rendering |
| `src/domain/csrf.js` | `node:crypto`; `src/domain/session.js` (`parseCookies`, cookie name constants) | HMAC/timingSafeEqual and cookie parsing |
| `src/repositories/accounts.js` | `bcryptjs` (`hashSync`); `src/domain/tokens.js` (`generateOneTimeToken`, `generateApiKey`, `hashToken`, `prefixOf`) | password hashing and token hashing |
| `test/auth-domain.test.js` | `src/domain/tokens.js`, `src/domain/csrf.js`, `src/domain/throttle.js`, `src/domain/session.js` | unit-level domain tests |
| `test/client-routes.test.js` | `src/repositories/accounts.js`, `src/repositories/entitlements.js`, `src/repositories/configuration.js`, `src/domain/session.js`, `src/domain/throttle.js`, `test/http-helpers.js`, `test/helpers.js` | HTTP-level route tests |

No new third-party package is imported by the focused files: the third-party set remains `express`, `better-sqlite3` (via injected `db`), and `bcryptjs`; everything else is Node built-ins (`node:crypto`, `node:path`) or project modules.

Dependency-level note specific to the bug: `test/http-helpers.js` (`post()`) imports `csrfTokenFor` from `src/domain/csrf.js` and unconditionally appends `_csrf` bound to `sessionValue ?? ''` (`test/http-helpers.js:109-123`), so the HTTP test harness supplies the token the real `setPasswordPage` form fails to render.

## Cross-References

- Versions and runtime roles: `technology-stack.md`
- Component responsibilities: `component-inventory.md`
- Debt items and their impact: `code-quality-assessment.md`
