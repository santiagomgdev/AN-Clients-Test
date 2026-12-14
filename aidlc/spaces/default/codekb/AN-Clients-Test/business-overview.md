# Business Overview — AN-Clients-Test

## Snapshot

- **Repository**: `AN-Clients-Test` (project root, unrecorded repo; no remote, no commit — `git log` reports "your current branch 'main' does not have any commits yet")
- **Own code surface**: two hand-written deliverables plus their root files
  1. **The client administration panel** — a Node.js + Express + SQLite application with a Spanish server-rendered interface (`package.json`, `src/`, `test/`, `README.md`, `.env.example`) — **1 299 lines of application JavaScript in 12 files, plus 695 lines of tests in 8 files (28 test cases in 6 suites)**
  2. **`pi-aidlc-init.sh`** (158 lines, Bash) — an idempotent installer that puts AI-DLC-on-pi into a target folder
- **Scan depth**: Minimal, full rescan over `./` (prior store, 2026-12-11). A focused scan on 2026-12-14 verified the client password-setup area and merged the findings below while preserving the prior prose.

## What This Repository Is

`AN-Clients-Test` is the working repository of the **Atlantis-Nexus client
administration panel**: a small, self-contained internal tool for recording and
managing prospective clients of the Atlantis-Nexus platform — who they are, how to
reach them, which Nexus services interest them, and where each one stands in the
commercial pipeline.

The panel is its own application (`README.md:9-11`): it calls no Nexus microservice,
shares no database and shares no authentication with the platform. Its interface is
in Spanish and is rendered on the server.

### The panel's business functionality (as built)

| # | Capability | Where it is implemented |
|---|---|---|
| 1 | Single shared staff sign-in, bcrypt-checked password, signed session cookie, sign-out | `src/domain/session.js`, routes `src/app.js:58-88` |
| 2 | Client list with a free-text search over name/company/email and a pipeline-status filter | `src/repositories/clients.js:72-99`, view `src/views/list.js` |
| 3 | Create a client from a form, with field-level Spanish validation messages | `src/app.js:105-140`, `src/domain/validation.js`, `src/views/form.js` |
| 4 | Edit one client without touching any other record | `src/app.js:148-202` |
| 5 | Delete a client only after an explicit confirmation page, cascading its service interests | `src/app.js:204-217`, `src/views/detail.js:67-85` |
| 6 | Four pipeline statuses — `lead` (Prospecto), `contacted` (Contactado), `won` (Ganado), `lost` (Perdido) | `src/views/layout.js:12-17`, DB `CHECK` at `src/db/index.js:47-48` |
| 7 | Service-interest catalogue of twelve Atlantis-Nexus services, maintained in code, selected per client by checkbox | `src/db/index.js:21-34` (`SERVICES`), `src/repositories/clients.js:176-196` |
| 8 | Unknown or deleted client ids get a rendered "Cliente no encontrado" page with HTTP 404 | `src/app.js:221-231`, `src/views/notFound.js` |
| 9 | Single local SQLite file, created and seeded on first run, WAL mode | `src/db/index.js:91-106` |

### The bootstrap functionality

`pi-aidlc-init.sh` installs AI-DLC onto the **pi** harness into a target folder in
four ordered steps: run `aidlc config --harness opencode --yes` (AI-DLC ships no
native pi projection), copy pi's three host surface files from a template `.pi/`,
regenerate `.pi/agents/*.md` from the engine's own `.aidlc/agents/*.md`, and append a
"pi host surfaces" section to `AGENTS.md` outside AI-DLC's managed block. Business
value: it turns "install AI-DLC on pi correctly, in the right order, with the right
file boundaries" into one command that can be re-run after `aidlc update`.

## Business Domain

- **Primary domain — prospect pipeline management for a lending/fintech platform.**
  Atlantis-Nexus sells a family of twelve services (audit, origination, portfolio,
  documents, financial, collections, payroll loans, messaging, notifications, product
  parameters, onboarding, identity). The panel's vocabulary is that catalogue plus the
  commercial funnel state of a prospect.
- **Secondary domain — developer tooling / harness enablement.** `pi-aidlc-init.sh`
  bridges the AI-DLC framework distribution (`opencode` projection) and the pi agent
  harness. Its vocabulary is install plumbing: target folder, engine tree, pi surfaces,
  personas, managed block.
- **Language convention**: the panel's user-facing prose is **Spanish** (`lang="es"`,
  Spanish labels, Spanish validation and flash messages); code identifiers and comments
  are English. This split is consistent across `src/` and the tests.

## Key Constraints Stated in the Code and README

- **Single user, local, no roles** — one shared staff account from configuration, no
  users table, no per-user accounts, no password reset, no client self-service, no email
  sending (`README.md:113-116`, `src/domain/session.js:1-8`).
- **No build step** — plain Node, plain CSS, server-rendered template literals; no
  bundler, no transpiler, no template engine (`README.md:12-14`, `src/views/layout.js:1-7`).
- **One file, one process, one database** (`src/db/index.js:1-8`).
- **Everything escaped, everything authenticated** — every stored value passes through
  `escapeHtml` (`src/views/layout.js:28-36`) and every panel route sits behind
  `requireAuth` (`src/app.js:247`).

## Intended Audience

- The Atlantis-Nexus commercial team, using the panel's Spanish interface to keep the
  prospect list current.
- A developer maintaining it: the README documents the five environment variables, the
  bcrypt hash generation command, the run and test commands, and where the data lives.
- A developer bootstrapping another folder with AI-DLC-on-pi, using `pi-aidlc-init.sh`.

## Relation to the Active Intent (`client-console`)

The active intent extends **the panel**, and the panel is now the repository's dominant
surface. Concretely, everything a new increment needs to hook into already exists and is
named in this knowledge base:

- the HTTP route table and its middleware order (`api-documentation.md`, `src/app.js:239-262`),
- the schema, its seeded catalogue and the fact that **there is no migration mechanism**
  (`code-structure.md`, `src/db/index.js:36-71`),
- the signed-cookie session that is the only notion of identity (`src/domain/session.js`),
- the escaping helper and the template-literal view convention (`src/views/layout.js:28`),
- and the test layout, which requires a hand-written `require` in `test/index.js` for any
  new suite to run at all.

`pi-aidlc-init.sh` is unrelated to the intent: it is harness tooling, and no panel code
reads or depends on it.

## Focused Scan Update — Client Password Setup (2026-12-14)

The active intent is the `bugfix` **`client-password-setup`**: "There's a bug that doesn't let me define a password for the client account." This focused scan verified the one-time password-setup journey in the client console:

- **Business journey**: staff creates a client company account and issues a single-use password link (shown once); the responsible person opens `/consola/clave/:token`, chooses a password of at least 10 characters twice, the token is consumed, and the password is stored as a bcrypt hash; the person is redirected to the client sign-in (`/consola/entrar?aviso=clave`) and can then sign in to the client console.
- **Observed defect**: the public set-password page (`src/views/console/setPassword.js`) renders the form without the `_csrf` hidden field, while the application mounts CSRF verification for every unsafe request before any router (`src/app.js:40-47`). A real browser submission therefore gets HTTP 403 `forbiddenPage` and the password is never stored — the business capability "client can define a password" is broken end to end.
- **Scope note**: the repository has grown beyond the 2026-12-11 snapshot (the HTTP layer now delegates to routers under `src/routes/`, the console and its repositories exist). The prior prose above is preserved as written for the parts of the application outside this focused scan; only the password-setup flow, the CSRF mechanism, the auth routes and their tests were re-verified in this run (see `reverse-engineering-timestamp.md` for exact scope).

## Key Functionality (by owning artifact)

| Information | Owning artifact |
|---|---|
| Layering, runtime topology, request lifecycle, interaction diagrams | `architecture.md` |
| File classification, module internals, dependency adjacency, code patterns | `code-structure.md` |
| The HTTP routes, their inputs, status codes and the CLI contract | `api-documentation.md` |
| The components, their responsibilities and dependencies | `component-inventory.md` |
| Languages, runtimes, frameworks and resolved versions | `technology-stack.md` |
| Declared and transitive dependency inventory, risk surface | `dependencies.md` |
| Test layout and counts, lint/CI absence, debt signals | `code-quality-assessment.md` |
| What the focused run covered deeply, shallowly and not at all | `reverse-engineering-timestamp.md` |
