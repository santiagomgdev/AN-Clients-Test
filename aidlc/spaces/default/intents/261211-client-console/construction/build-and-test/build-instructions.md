# Build Instructions — Atlantis-Nexus Client Console

## Prerequisites

- **Node.js ≥ 20** (`package.json` → `engines.node`); verified here on Node v22.23.4.
- `npm` (install only; there is no build tool).
- No C toolchain needed: `better-sqlite3` installs from a prebuilt binary.

## Dependency installation

```
npm install
```

Verified: `up to date in 315ms`, 0 vulnerabilities. This increment adds **no dependency**
(`express`, `better-sqlite3`, `bcryptjs` already cover it; hashing and token generation
use `node:crypto`). NFR4 holds: there is no build step in the run path.

## Environment setup

`.env` is read when present, and the application starts without it (NFR7):

```
npm start      # → node --env-file-if-exists=.env src/server.js
```

| Variable | Purpose | Note |
|---|---|---|
| `PORT` | HTTP port | defaults to 3000 |
| `SESSION_SECRET` | HMAC secret signing both session cookies and CSRF tokens | a temporary one is generated at startup if unset, and sessions do not survive a restart |
| `ADMIN_USER` | the shared staff account | defaults to `admin` |
| `ADMIN_PASSWORD_HASH` | bcrypt hash of the staff password | staff sign-in refuses everything until it is set |
| `DB_PATH` | SQLite file path | defaults to `./data/clients.db` |

No new variable is required by this increment: the six parameter defaults live in code,
and API keys are per company, stored as hashes in the database.

## Build commands

Nothing to compile, bundle or transpile. NFR4 is met by construction — no `build` script,
no bundler, no transpiler, no code generator.

## Database migration

`src/db/index.js` runs `applyMigrations` on open: ordered steps recorded in
`schema_migrations`, one transaction per step.

- **A fresh database** gets migration 1 (the previous schema and the twelve-service seed)
  and migration 2 (the console tables).
- **An existing database from the previous release** is upgraded in place: migration 1 is
  recognised as already applied, migration 2 adds the new tables and `clients.is_client`.
  **Copy `./data/clients.db` before the first start** if you want a rollback point; the
  migration is transactional, but the file itself is your backup.
- Re-opening an up-to-date database applies nothing.

## Verification steps

```
node --test test/
```

86 tests across 15 suites. The same command is `npm test`. Every suite is registered in
`test/index.js`; a suite that is not registered never runs.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `createApp requiere SESSION_SECRET` / no session survives a restart | `SESSION_SECRET` unset | set it in `.env` or the environment |
| A POST answers 403 and nothing changes | the CSRF token is missing or stale for that session | reload the form page so it carries a fresh token |
| `AUTH_INVALID`/401 on `/api/v1/config` | wrong key, or the key was rotated | regenerate the key in the staff panel; the full value is shown once |
| Client sign-in refused with the same message as a wrong password | five failures for that email inside ten minutes (NFR3) | wait for the window to pass |
| `SQLITE_CANTOPEN` | `DB_PATH` folder does not exist | create it, or use the default `./data/clients.db` |
| Staff page shows "Cliente no encontrado" for a company that exists | the console route was opened with the staff cookie | both surfaces have separate cookies on purpose (FR2.3) |
