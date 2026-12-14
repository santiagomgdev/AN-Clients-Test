# AI-DLC in this project — implementation record

## Setup — step by step on another machine

### Step 1 — Prerequisites

```bash
node -v          # Node.js 20 or newer (verified on 22.23.4)
npm -v
```

### Step 2 — Get the project

```bash
git clone <repository-url> AN-Clients-Test
cd AN-Clients-Test
```

(No remote is configured in this workspace yet — copy the folder or push it first.)

### Step 3 — Install dependencies

```bash
npm install
```

### Step 4 — Create the environment file

```bash
cp .env.example .env
```

### Step 5 — Fill the five variables in `.env`

```bash
PORT=3000
SESSION_SECRET=<paste the output of Step 6>
ADMIN_USER=admin
ADMIN_PASSWORD_HASH='<paste the output of Step 7>'
DB_PATH=./data/clients.db
SECURE_COOKIES=false
```

### Step 6 — Generate `SESSION_SECRET`

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

### Step 7 — Generate `ADMIN_PASSWORD_HASH` for the staff account

```bash
node -e "console.log(require('bcryptjs').hashSync('mi-clave', 10))"
```

The hash contains `$` characters, so keep it in single quotes inside `.env`, and never
commit `.env`.

### Step 8 — Run the server

```bash
npm start
```

The first start creates `data/clients.db` (or the path in `DB_PATH`) and applies the
migrations by itself. `.env` is read automatically when present.

### Step 9 — Verify the installation

```bash
node --test test/        # expect 97 pass / 0 fail
```

Open <http://localhost:3000> — the staff sign-in page appears.

### Step 10 — First sign-in and the first client account

```text
1. http://localhost:3000                → staff sign-in (ADMIN_USER + the password of Step 7)
2. Create a client company              → name, contact email, owner email
3. Open the company's detail page       → copy the one-time password link
4. Open that link in the browser        → type the password twice (10+ characters), submit
5. http://localhost:3000/consola/entrar → sign in as the client owner
6. Console: products • configuration • preview • revisions • history
```

### Step 11 — The published configuration API

```bash
# staff panel → client detail → generate API key (shown once)
curl -H "x-api-key: <the key>" http://localhost:3000/api/v1/config
```

### Step 12 — Things to know on the new machine

- **Restart the server after changing any source file.** Node loads modules at startup; a
  running `npm start` keeps serving the old code until it is restarted. Stop it with
  `Ctrl+C` and run `npm start` again, then reload the page in the browser.
- **Backup = copy one file**: `data/clients.db` (plus `-wal` / `-shm` while the server runs).
  No database server is involved.
- **Before the first start over an existing database**, copy `data/clients.db` if you want a
  rollback point; migrations apply in place and transactionally.
- **Enabling a real host**: set `SECURE_COOKIES=true` in `.env` before exposing the console
  beyond `localhost`; leave it `false` on plain `http://localhost`, where a `Secure` cookie
  would not be sent back and sign-in would fail.
- **The Nexus service catalogue lives in code**: `SERVICES` in `src/db/index.js` — adding or
  renaming a service is an edit there plus a restart.
- **`.env`, `data/`, `node_modules/` and `test/.tmp/` are ignored** in `.gitignore` (the
  project block sits below AI-DLC's managed block, so `aidlc config` does not overwrite it).

### Step 13 — Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| "Solicitud rechazada — La solicitud no incluye un token de seguridad válido" on the password form | the page was rendered by a server started before the fix (or the page is stale from that process) | `Ctrl+C` in the `npm start` terminal, `npm start` again, **reload** the link page (Ctrl+R) and submit |
| The one-time link shows "El enlace no es válido" | the link expired (48 h) or was already used | staff issue a new link from the client's detail page |
| Password form answers 403 | CSRF token missing from the page (stale page, or the cookie changed since it was rendered) | reload the page and submit again |
| Staff sign-in refuses everything | `ADMIN_PASSWORD_HASH` empty or not a bcrypt hash (plain password pasted) | regenerate it with Step 7 and put it in `.env` in single quotes |
| Sign-in answers but the session never sticks behind https | cookies are not marked `Secure` | set `SECURE_COOKIES=true` in `.env` |
| Sessions die on every restart | `SESSION_SECRET` unset (a temporary one is generated at startup) | set it with Step 6 |
| `SQLITE_CANTOPEN` | the folder of `DB_PATH` does not exist | create it, or use `./data/clients.db` |
| Client signs in but sees "Cliente no encontrado" | a staff URL opened with the client cookie (the two surfaces have separate cookies on purpose) | use `/consola` for clients and `/` for staff |

---

## AI-DLC workflows — commands you typed

### Workflow 1 — client-admin-panel (express, 7 stages)

```bash
aidlc engine orchestrate next i need to build a simple administration panel for potential clients of the whole Atlantis-Nexus application, keep it as simple as posible
```

### Workflow 2 — client-console (express, 7 stages)

```bash
aidlc engine orchestrate next --new-intent --scope express 'Build a client-facing self-service console for Atlantis-Nexus clients, kept simple, extending the existing Express + SQLite app in this repo (it currently has one shared staff login and a prospect address book). Two roles in one app: staff keep the existing panel, clients get their own accounts (email + password, bcrypt) and see only their own data. Client side, in order of importance: (1) configuration core - a short set of typed, validated parameters (app title, primary color, accent color, items per page, default currency, one boolean toggle) with a live theme preview and a reset to default; changes are a draft that gets published as a numbered revision, with a revision list, rollback, and an effective-value view showing whether each value comes from platform default, plan default or client override; (2) my products - the Nexus service catalogue with activate and deactivate per offering, producing the entitlements the client actually has; (3) config change history with who and when. Spanish interface, same local SQLite, no payments, no SSO, no email invites (staff create client accounts), no multi-language, and nothing client-editable that the platform cannot validate. Also make the app load a .env file at startup so credentials do not have to be exported by hand.'
```

### Workflow 3 — client-password-setup (bugfix, 6 stages)

```bash
aidlc engine orchestrate next --scope bugfix theres a bug that doesnt let me define a password for the client account
```

### Project commands

```bash
npm install
npm start
npm test
node --test test/
```
