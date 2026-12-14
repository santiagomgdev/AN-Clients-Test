# Build Instructions — Client Password Setup Fix

## Inputs this increment was built from

- `code-generation-plan.md` — the approved 6-step plan for this fix (at
  `aidlc/spaces/default/intents/261214-client-password-setup/construction/code-generation/code-generation-plan.md`).
- `unit-test-instructions.md` — the run command and the regression-suite rules, including
  why the new suite must be registered in `test/index.js`
  (`aidlc/spaces/default/intents/261214-client-password-setup/construction/code-generation/unit-test-instructions.md`).
- `code-summary.md` — what the build changed, the root cause and how the requirements-stage
  review findings were handled
  (`aidlc/spaces/default/intents/261214-client-password-setup/construction/code-generation/code-summary.md`).

## Prerequisites

- **Node.js ≥ 20** (`package.json` → `engines.node`); verified on Node v22.23.4.
- `npm` for the install only; there is no build tool and no new dependency (NFR2).

## Dependency installation

```
npm install
```

Verified: `up to date in 318ms`, 0 vulnerabilities, no dependency added.

## Environment setup

Unchanged from the previous increment: `.env` is read when present and the application
starts without it (`package.json` → `start: node --env-file-if-exists=.env src/server.js`).
The five variables (`PORT`, `SESSION_SECRET`, `ADMIN_USER`, `ADMIN_PASSWORD_HASH`,
`DB_PATH`) are the same; the fix adds none.

## Build commands

Nothing to compile, bundle or transpile (NFR2).

## Verification steps

```
node --test test/
```

93 tests (86 existing + 7 new). The new suite `test/password-setup.test.js` appears in the
command's own output as `ok 87` … `ok 93` — confirming it is registered in `test/index.js`,
which `node --test test/` resolves to. An unregistered suite would silently not run.

## Database

No migration is added by this fix; the schema and `data/clients.db` are untouched. If the
database has not been opened since the console increment, the first start still applies
migration 2 as before.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| A password form POST answers 403 | the page was rendered before this fix, or the token was stripped | reload the one-time link so the page carries `_csrf`; the form now renders it |
| The one-time link shows the invalid-link message (410) | the link expired (48 h) or was already used | staff issue a new link from the client's detail page |
| Sign-in refused after setting a password | password shorter than 10 characters was rejected at the form | use at least 10 characters; the message says so |

## Manual check of the fixed flow

1. `npm start`, sign in to the staff panel, create a client company or open an existing one.
2. Copy the one-time link the detail page shows and open it in the browser.
3. Type a password of 10+ characters twice and submit.
4. Expected: the page lands on the console sign-in page with the notice "Tu contraseña
   quedó guardada. Ya puedes entrar.", and signing in with that password opens the console.
