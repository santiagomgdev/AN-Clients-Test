# Code Generation Plan — Client Password Setup Fix

Stage-level implementation (zero-Unit bugfix workflow): one iteration, one fix, its
regression tests, the stage files.

Requirements: `inception/requirements-analysis/requirements.md` (FR1.1–FR1.5, FR2.1–FR2.4,
NFR1–NFR3). Testing Contract: `test-after`, Minimal strategy, bugfix scope floor — a
targeted regression for the specific defect, existing suite stays green (NFR2.4).

## Summary

- Builds: The missing CSRF token on the one-time password form, so a client owner can actually set their password; plus the regression tests that drive the real rendered form.
- Touches: `src/views/console/setPassword.js`, `src/routes/auth.js`, `test/password-setup.test.js` (new), `test/index.js`
- Tests: about 6 new tests in one new suite, registered in `test/index.js`; the existing 86 stay green

## Root cause being fixed

`setPasswordPage()` in `src/views/console/setPassword.js` accepts no CSRF token and its
form renders no `_csrf` field; `requireCsrf` (`src/app.js:40-47`, `src/domain/csrf.js`) runs
in front of every router, so `POST /consola/clave/:token` is refused with 403 and the
password is never stored. Everything else on the path (field names, token lookup/expiry,
single-use consumption, bcrypt storage, staff-side link) was verified sound by the focus
scan and is not changed.

No data-model element is added, changed or removed by this plan.

## Steps

- [x] **Step 1 — Render the CSRF token in the set-password form (FR1.1).**
  `src/views/console/setPassword.js`: `setPasswordPage({ token, email, error, csrfToken })`
  gains a `csrfToken` parameter and renders
  `<input type="hidden" name="_csrf" value="${escapeHtml(csrfToken)}" data-testid="set-password-csrf-input" />`
  as the first field of its form, following the same pattern every other form in
  `src/views/` already uses.

- [x] **Step 2 — Pass the token on every render path (FR1.1, FR1.4).**
  `src/routes/auth.js`: the `GET /consola/clave/:token` handler passes
  `csrfToken: csrf.tokenForRequest(req, config.sessionSecret)` to `setPasswordPage`, and so
  does every `POST` re-render — the two 400 validation re-renders (short password,
  mismatched confirmation) and the three 410 invalid-link re-renders. `tokenForRequest`
  returns the token bound to the request's own binding value, which is exactly the value
  `requireCsrf` verifies against, so the token in the page is accepted when the form is
  submitted from the same browser session. `requireCsrf` and `src/domain/csrf.js` are not
  modified (constraint C1, NFR1).

- [x] **Step 3 — The invalid-link page renders no form (FR1.5).**
  `src/views/console/setPassword.js`: when the page is rendered for an invalid, expired or
  already-used link, render only the message and the heading, with no `<form>`, no password
  inputs and no token field. The route keeps returning status 410 with the same Spanish
  message (`INVALID_LINK`). A `setPasswordPage` option (for example `formEnabled = true`,
  false on the invalid-link renders) carries this, so the error re-renders of Step 2 keep
  the form.

- [x] **Step 4 — Regression suite: drive the real rendered form (FR2.1, FR2.2, FR2.3).**
  New file `test/password-setup.test.js`, **registered in `test/index.js`** (constraint from
  the review: `node --test test/` resolves to that entry file, so an unregistered suite
  never runs). It builds on the existing `test/http-helpers.js` helpers but reads the CSRF
  token **out of the rendered page HTML** rather than letting a helper inject one — the
  gap that let this defect through. Tests:
  1. `GET /consola/clave/:token` renders `name="_csrf"` with a non-empty value alongside
     `password` and `passwordConfirm` (FR2.1).
  2. Posting exactly the fields the page rendered (token read from the HTML) with a valid
     10+ character password and matching confirmation returns 302 to
     `/consola/entrar?aviso=clave`, stores a bcrypt hash that verifies against that
     password, and marks the token used (FR1.2, FR2.2).
  3. Posting the same consumed token again returns 410 with the invalid-link page and the
     stored hash is unchanged (FR1.3).
  4. A short password returns 400 with `La contraseña debe tener al menos 10 caracteres.`
     in `data-testid="set-password-error"` **and** the re-rendered form still carries a
     valid `_csrf`; posting the corrected password with that token stores the password
     (FR1.4, FR2.3).
  5. A mismatched confirmation returns 400 with `Las contraseñas no coinciden.` and the
     same reusable token (FR1.4, R-04 wording).
  6. An expired token (inserted with a past `expires_at`) returns 410, renders the
     `INVALID_LINK` message and renders **no** `<form>` and no `_csrf` field (FR1.5).
  7. A password POST with no token and with a wrong token both still answer 403 and write
     nothing (NFR1: CSRF is not weakened).

- [x] **Step 5 — Run the whole suite and tick the plan (FR2.4).**
  Run `node --test test/`: the new suite must appear in the output (confirming it is
  registered) and every existing test must stay green. Tick each step's checkbox in this
  plan as it completes — that checkbox is the only change this stage makes to this file.

- [x] **Step 6 — Write the stage files.**
  `traceability.json` by `aidlc engine sensor-traceability --stage code-generation --output-path <this stage dir>/traceability.json --write-upstream`, each row `OK` pointing at the file
  that implements or tests it; `code-summary.md` recording the files changed, the root
  cause, the fix, which review findings from the requirements stage were implemented
  (R-01 FR1.5 no form, R-02 suite registration, R-04 named messages) and which were left as
  documentation notes (R-03 NFR3 wording), the tests added, and the final test counts.

## Testing Contract

```json
{
  "version": 1,
  "methodology": "test-after",
  "source": "org",
  "ordering": "implement each applicable testable layer, then write and run that layer's tests.",
  "scope": "bugfix",
  "test_strategy": "minimal",
  "project_type": "brownfield",
  "applicable_notes": [
    {
      "layer": "org",
      "text": "We treat tests as a first-class deliverable in every Bolt. The specific\nmethodology (TDD, BDD, ATDD, or classic test-after) is affirmed at\npractices-discovery and recorded in `team.md` under this heading with explicit\n`Methodology` and `Ordering` fields; Code Generation resolves those fields\nindependently from coverage, tooling, and scope notes.\n\nWhen no posture has been affirmed, our default per scope is:\n- **Methodology**: test-after\n- **Ordering**: implement each applicable testable layer, then write and run\n  that layer's tests.\n- `mvp`, `enterprise`, `feature`, `infra` add an 80% line-coverage\n  floor and CI execution before merge.\n- `bugfix`, `security-patch` add a targeted regression for the specific\n  bug/vulnerability and require the existing suite to remain green.\n- `express` uses the Minimal strategy: requirement-driven unit tests (one per\n  requirement, with a happy-path floor per component); existing tests remain\n  green.\n- `poc`, `refactor`, `workshop`, `classic` add no extra new-test floor and require the\n  existing suite to remain green.\n\nThe active `Test Strategy` still applies in every scope and determines test\nvolume/types. Scope floors are additive; they never reduce or replace the\nselected strategy.\n\nBuild and Test verifies defined coverage floors and affirmed quality targets;\nthey may not be weakened to make a step pass.\n\nAffirm a stricter posture in `team.md` if the team commits to one."
    }
  ],
  "obligations": {
    "strategy": "minimal",
    "strategy_volume": [
      "One verifiable test per requirement at the narrowest effective level.",
      "At least one happy-path unit test per component.",
      "Unit tests are the default; a bugfix/security scope floor may require an integration or E2E regression when that is the narrowest level that reproduces the defect."
    ],
    "scope_floor": [
      "Include a targeted regression for the bug or vulnerability.",
      "Keep the existing test suite green."
    ],
    "combination_rule": "Apply every selected-strategy obligation and every scope-floor obligation; neither replaces the other, and a targeted scope regression may add the narrowest necessary test type beyond the strategy default."
  },
  "plan_profile": {
    "methodology": "test-after",
    "runner_step": "Verify the existing test runner/configuration and record the exact unit-scoped command.",
    "runner_ready_before_first_test": true,
    "testable_layers": [
      "Data model / database behavior",
      "Repository / data access",
      "Business logic",
      "API / endpoint",
      "Frontend behavior"
    ],
    "steps": [
      "Project structure and production configuration skeleton.",
      "Verify the existing test runner/configuration and record the exact unit-scoped command.",
      "Data model / database behavior - implement.",
      "Data model / database behavior - write and run its tests after implementation.",
      "Repository / data access - implement.",
      "Repository / data access - write and run its tests after implementation.",
      "Business logic - implement.",
      "Business logic - write and run its tests after implementation.",
      "API / endpoint - implement.",
      "API / endpoint - write and run its tests after implementation.",
      "Frontend behavior - implement.",
      "Frontend behavior - write and run its tests after implementation.",
      "Environment/build configuration.",
      "Documentation and traceability."
    ]
  },
  "input_sha256": "sha256:1a2acef8d1bf61e7b2941866d3aff9e24b4426a1a0fca2de857e95e676753b6a",
  "contract_sha256": "sha256:8f12f074fd574e7586cf3515ac7ab8995a5e02dbd3d9a466e5849fab3dd56743"
}
```
