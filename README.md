# Client Administration Panel — Atlantis-Nexus prospects

A small, self-contained panel for recording and managing **prospective clients** of
the Atlantis-Nexus platform: who they are, how to reach them, which Nexus services
interest them and where each one stands in the commercial pipeline.

The interface is in Spanish. It is its own application: it calls no Nexus
microservice, shares no database and shares no authentication with the platform.

- Node.js + Express, server-rendered pages, plain CSS — no bundler, no transpiler,
  no build step.
- One local SQLite file, created automatically on first run.
- One shared staff account, with the password kept only as a bcrypt hash and a
  signed session cookie.

## Requirements

- Node.js 20 or newer (developed on Node 22).

## Install

```bash
npm install
```

## Configuration

The panel reads six environment variables. `.env.example` documents them; copy
it and fill in your own values.

| Variable | Purpose | Default |
|---|---|---|
| `PORT` | HTTP port the panel listens on | `3000` |
| `SESSION_SECRET` | Secret used to sign the session cookie | generated per process when unset (sessions then do not survive a restart) |
| `ADMIN_USER` | Shared staff account name | `admin` |
| `ADMIN_PASSWORD_HASH` | bcrypt hash of the shared password | empty — sign-in refuses every password until it is set |
| `DB_PATH` | Path of the SQLite file | `./data/clients.db` |
| `SECURE_COOKIES` | Adds the `Secure` attribute to the session cookies (`true`/`1`/`yes`/`on`) | `false` — keep it off on `http://localhost`, turn it on behind https |

### Create the password hash

The plain password is never stored in the repository. Generate the hash with the
`bcryptjs` already installed and put it in `ADMIN_PASSWORD_HASH`:

```bash
node -e "console.log(require('bcryptjs').hashSync('la-clave-elegida', 10))"
```

### Export the variables

Either export them in your shell before starting, or use Node's own env-file
support (nothing else reads `.env`):

```bash
export PORT=3000
export SESSION_SECRET="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")"
export ADMIN_USER=admin
export ADMIN_PASSWORD_HASH='$2a$10$...'
export DB_PATH=./data/clients.db
```

## Run

```bash
npm start
```

Then open <http://localhost:3000> and sign in with the configured account.

`npm start` runs `node src/server.js` directly from source: there is no build step
in the run path. On first run the directory of `DB_PATH` and the SQLite file are
created, the schema is applied and the twelve Atlantis-Nexus services are seeded.

## Test

```bash
npm test
```

This is the same command as `node --test test/`, using Node's built-in test runner
(no test framework dependency). The suites live in `test/` and cover the database,
the repository, the domain rules, the HTTP routes and the rendered views. Every
test opens its own temporary SQLite file and removes it afterwards; no test touches
`./data/clients.db`.

## Where the data lives

One SQLite file, at `DB_PATH` (default `./data/clients.db`). The database uses WAL
mode, so the file may be accompanied by `-wal` and `-shm` companions while the panel
runs. **Backing the panel up is copying that file while the panel is stopped.**

## The service catalogue

The twelve services seeded at first run — `Auditoria`, `Captacion`, `Cartera`,
`Documentos`, `Financiero`, `GestionCobro`, `Libranzas`, `Messaging`,
`Notificaciones`, `Parametricas`, `Vinculacion`, `IdentityService` — are maintained
in code, in the `SERVICES` list of `src/db/index.js`, not from a panel screen.
Adding or renaming a service is an edit to that list plus a restart; existing client
selections are preserved.

## Project layout

```
src/
  app.js            Express app: routes, boundary validation, sign-in
  server.js         process entry point: configuration, database, listen
  db/index.js       SQLite schema, pragmas and the seeded service catalogue
  repositories/     parameterised data access for clients and services
  domain/           form validation and the signed-cookie session
  views/            server-rendered Spanish pages (layout, login, list, form, detail, notFound)
  public/           stylesheet
test/               node:test suites and shared fixtures
```

## Notes

- This increment is single-user and local: no roles, no per-user accounts, no
  password reset, no client self-service, no email sending.
- Deleting a client removes its service interests with it, after an explicit
  confirmation step.
- Every stored value is escaped before it reaches the HTML, and every page is
  behind the authentication middleware.
