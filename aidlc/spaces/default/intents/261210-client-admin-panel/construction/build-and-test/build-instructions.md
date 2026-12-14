# Build Instructions — Client Administration Panel

## Prerequisites

- **Node.js ≥ 20** (`package.json` → `engines.node`); verified here on Node v22.23.4.
- `npm` (used only to install dependencies; there is no build tool).
- A C toolchain is **not** required on this machine: `better-sqlite3` installed from a
  prebuilt binary.

## Dependency installation

```
npm install
```

Three runtime dependencies, no devDependencies, no build step (NFR1, NFR4):
`express` ^4.21.2, `better-sqlite3` ^11.10.0, `bcryptjs` ^2.4.3.
Verified output: `up to date in 325ms`, 0 vulnerabilities.

## Environment setup

Copy `.env.example` and export the five variables (or pass them inline):

| Variable | Purpose | Note |
|---|---|---|
| `PORT` | HTTP port | defaults to 3000 |
| `SESSION_SECRET` | HMAC secret that signs the session cookie | any long random string; no committed default |
| `ADMIN_USER` | the shared staff account name | FR1.2 |
| `ADMIN_PASSWORD_HASH` | bcrypt hash of the shared password | generate it with the command in `README.md`; never store the plain password |
| `DB_PATH` | SQLite file path | defaults to `./data/clients.db`, created on first run (FR9.1) |

## Build commands

There is nothing to compile, bundle or transpile: the run path is source → `node`.
NFR4 is met by construction — `package.json` has no `build` script and no bundler,
transpiler or code generator is installed.

## Verification steps

```
node --test test/
```

- Verifies the source loads and the whole suite passes (28 tests).
- The same command is the project's `npm test`.

## Run

```
npm start
```

`src/server.js` opens the database, creates and seeds the schema when absent, and
listens on `PORT`. Serving the panel needs no database server, cache, broker or
message queue (NFR1) — the SQLite engine is embedded in the process.

## Troubleshooting common build issues

| Symptom | Cause | Fix |
|---|---|---|
| `MODULE_NOT_FOUND` naming `test/` | Node resolves a bare directory argument as a module path | the repository ships `test/index.js` for this reason; run `node --test test/` as written |
| `createApp requiere SESSION_SECRET` | `SESSION_SECRET` unset | export it before `npm start` |
| `better-sqlite3` fails to install | no prebuilt binary for the platform | install a C toolchain and `npm rebuild better-sqlite3` |
| Sign-in always rejected | `ADMIN_PASSWORD_HASH` holds the plain password instead of a bcrypt hash | regenerate it with the `README.md` command |
| `SQLITE_CANTOPEN` | `DB_PATH` points into a folder that does not exist | create the folder or use the default `./data/clients.db` |
