# Requirements — Client Password Setup Fix

**Intent**: `client-password-setup`
**Scope**: bugfix · **Depth**: Minimal · **Test strategy**: Minimal

## Intent Analysis

The person cannot set the password of a client account, so no client can ever sign in to
the console. The flow is the one-time link staff hand over (FR1.2 of the console
increment): staff create the account, the panel shows the link, the owner opens it and
types a password.

**Confirmed root cause** (reverse engineering, focused scan):

- `src/views/console/setPassword.js:28-51` — `setPasswordPage()` takes no `csrfToken`, and
  its form (`:37-47`) renders only `password`, `passwordConfirm` and the submit button. It
  is the only POST form in the application without a `_csrf` hidden field.
- `src/app.js:40-47` mounts `requireCsrf` in front of every router;
  `src/domain/csrf.js:69-90` requires `req.body._csrf` (or the `x-csrf-token` header) to
  match the HMAC bound to the caller's session cookie value.
- A missing token sends the request to `onReject` → HTTP **403**, so
  `POST /consola/clave/:token` (`src/routes/auth.js:125-159`) never runs and no password
  is stored.

Everything else on the path was verified sound: the field names match (`password`,
`passwordConfirm`), the token lookup requires an unused token inside its 48-hour window
(`src/repositories/accounts.js:217-239`), consumption is transactional and single-use
(`:246-278`), `setPassword` stores a bcrypt hash at cost 10, and the staff-side link the
panel displays matches the route (`src/routes/staff.js:69-72`).

**Why the test suite did not catch it**: `test/http-helpers.js:109-123` appends `_csrf` to
every POST it sends, so `test/staff-routes.test.js:41-57` posts a token the real rendered
form never contained. No test asserts that the set-password page HTML carries a token.

## Functional Requirements

### FR1 — Define the password from the one-time link

- **FR1.1** `GET /consola/clave/:token` renders the set-password form **including a
  `_csrf` hidden field** whose value is the token bound to the requesting session, so that
  the form it rendered is accepted when submitted.
  - Given a fresh, unexpired one-time link, when the page is opened, then the rendered HTML
    contains `name="_csrf"` with a non-empty value, alongside `password` and
    `passwordConfirm`.
- **FR1.2** Submitting that form with a password of at least 10 characters and a matching
  confirmation stores the bcrypt hash, consumes the token, and redirects to
  `/consola/entrar?aviso=clave`.
  - Given the token and password read from the rendered page, when the form is posted,
    then the response is a 302 to `/consola/entrar?aviso=clave`, `users.password_hash` is a
    bcrypt hash that verifies against the submitted password, and the token is marked used.
- **FR1.3** The link stays single-use.
  - Given a token already consumed, when the same post is sent again, then the response is
    the invalid-link page with status 410 and the stored hash is unchanged.
- **FR1.4** Every error re-render keeps a valid token in the form, so the corrected
  submission succeeds.
  - Given a password shorter than 10 characters, when the form is submitted, then the
    response is 400 with the error message **and** the re-rendered form still carries a
    valid `_csrf` field.
  - Given a password and confirmation that differ, when the form is submitted, then the
    response is 400 and the re-rendered form still carries a valid `_csrf` field.
  - Given either error page, when the corrected values are posted with the token from that
    page, then the password is stored (FR1.2 holds).
- **FR1.5** An expired or already-used link shows the invalid-link page with status 410 and
  no form.
  - Given a token older than 48 hours, when it is opened, then no password form is rendered.

### FR2 — Regression coverage

- **FR2.1** A test asserts the rendered set-password page carries the `_csrf` hidden field
  — the assertion that was missing and would have caught this defect.
- **FR2.2** A test drives the flow through the **real rendered form**: it reads the token
  out of the page HTML and posts exactly the fields the form renders, with no test helper
  adding a token on its behalf.
  - Given the helper in `test/http-helpers.js` that appends `_csrf` to every post, this
    test must not use it for the password path; a post built from the page HTML alone
    must succeed.
- **FR2.3** A test covers the error re-render path end to end: post an invalid password,
  read the token from the returned page, post the corrected password, and assert the
  password is stored.
- **FR2.4** The existing suite stays green (the bugfix floor): the whole `node --test test/`
  run passes, including the staff and client route suites.

## Non-Functional Requirements

- **NFR1** CSRF protection is not weakened: `requireCsrf` stays in front of every router,
  and a state-changing request with no token or a wrong token still answers 403 and writes
  nothing (FR2/NFR2 of the console increment stays true).
- **NFR2** No new dependency, no build step: the fix is source plus tests, run with
  `node --test test/` (NFR4 of the console increment).
- **NFR3** The token embedded in the page is bound to the same session-cookie value the
  middleware verifies against, so it is unforgeable and cannot be replayed from another
  session (NFR1/NFR2 of the console increment).

## Constraints

- **C1** Change only the set-password view and the route handlers that render it, plus
  tests; the CSRF module keeps its present contract (`tokenForRequest` / `requireCsrf`).
- **C2** The password policy is unchanged: at least 10 characters, bcrypt at cost 10.
- **C3** The public set-password page has no session of its own; the token must be bound to
  the anonymous binding value the middleware uses, or the POST will fail exactly as it does
  today.
- **C4** No email is sent (the link is still shown to staff).

## Assumptions

- **A1** The person was using the link exactly as the panel displays it; the failure is the
  403 the middleware returns, not a stale or mistyped link (the scan found the token logic
  sound, and the defect is reproducible from the rendered form alone).
- **A2** No other public POST form lacks the hidden field: every other form in the codebase
  renders `_csrf` (checked during the focus scan).

## Out of Scope

- Any other password or account flow: reset by email, password change while signed in,
  multi-user accounts.
- Reworking the CSRF design (for example double-submit cookies) — the present binding is
  kept.
- Widening the fix to other views unless the same missing-token defect is found while
  implementing it.

## Open Questions

None.

## Sources

- Initial description: `[desc]` "theres a bug that doesnt let me define a password for the client account".
- `[codekb]` `aidlc/spaces/default/codekb/AN-Clients-Test/` — focused scan: `src/views/console/setPassword.js`, `src/routes/auth.js`, `src/domain/csrf.js`, `src/repositories/accounts.js`, `src/app.js`, `test/http-helpers.js`.
- `[codekb]` `architecture.md` password-setup sequence diagram and the recorded debt signal for the missing `_csrf`.
