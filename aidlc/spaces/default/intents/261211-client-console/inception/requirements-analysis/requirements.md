# Requirements — Atlantis-Nexus Client Console

**Intent**: `client-console`
**Scope**: express · **Depth**: Minimal · **Test strategy**: Minimal

## Intent Analysis

The person wants the panel to become **client-facing**: instead of staff maintaining an address book of prospects, clients of the Atlantis-Nexus platform sign in, acquire the platform's products, and configure how the platform looks and behaves for them — the theme, the title, page size, default currency, a feature toggle.

Three decisions keep it simple:

- **One application, two roles.** The existing staff panel (prospect CRUD, shared staff login) stays; clients get their own accounts and their own area. A separate client app is rejected: two apps would duplicate the session, the views and the data access for no gain at this size.
- **Configuration is typed and validated, never free-form.** Six fixed parameters, each with a type, a default and a validation rule. A generic key/value editor was considered and rejected: without validation a typo becomes a silent no-op, and the consumer of the value has to guess its type.
- **Two configuration layers in v1**: platform default → client override. A plan layer was considered and deferred: plans do not exist yet, so the middle layer would be unconfigurable scope. The resolver is written as an ordered list of layers so plans can be added later without a rewrite.

The console is the source of truth for a client's configuration and entitlements. Its published configuration is served to other Atlantis-Nexus applications through a read-only JSON endpoint authenticated with a per-client API key, so the values are usable by the real platform rather than decorative.

## Context inherited from the existing application

The current application (scanned in `aidlc/spaces/default/codekb/AN-Clients-Test/`) already provides: a layered monolith with injected `db`/`config`, Spanish server-rendered views with one `escapeHtml` helper, an HMAC-signed session cookie, bcrypt password verification, one SQLite file with a schema created by a single `CREATE TABLE IF NOT EXISTS` block, and 28 `node:test` tests in 6 suites. This increment extends it and must not regress it.

The scan also recorded what this increment must fix rather than repeat: **no migration mechanism**, client + interests written in two non-atomic calls, no CSRF protection, no login throttling, `secureCookies` hard-coded to `false`, one 263-line route file, and test suites that only run when listed in `test/index.js`.

## Functional Requirements

### FR1 — Client accounts and sign-in

- **FR1.1** Staff create a client company account from the staff panel: a company name, a contact email and the owner's email.
  - Given staff complete the account form with a unique owner email, when they submit it, then the company exists in a pending-password state and appears in the staff list marked as a client company.
  - Given an owner email already used by another company, when staff submit, then the account is refused with a message naming the field.
- **FR1.2** The owner sets their own password through a single-use one-time link that staff see on screen after creating the account; nothing is emailed.
  - Given a fresh account, when staff open its detail page, then a one-time link is displayed and marked as unexpired.
  - Given the owner opens the link and sets a password of at least 10 characters, when they submit, then the password is stored as a bcrypt hash and the link is consumed.
  - Given the link has already been used or is older than 48 hours, when it is opened, then it is refused and staff can issue a new one.
- **FR1.3** A client signs in with their email and password and reaches only their own company's area.
  - Given correct credentials, when the client signs in, then they land on their console home and no staff route is reachable.
  - Given 5 failed attempts for the same email within 10 minutes, when a sixth attempt arrives, then it is refused with a "too many attempts" message even if the password is correct.
- **FR1.4** A client can sign out, and the session ends.
  - Given an active client session, when they sign out, then any later console URL redirects to the client sign-in page.

### FR2 — Tenant isolation

- **FR2.1** Every client request resolves the company from the session alone; no company id is ever read from the request.
  - Given a signed-in client, when they request a console page, then the data returned belongs to their company and to no other.
- **FR2.2** A client requesting a resource belonging to another company receives the same "not found" response as a resource that does not exist.
  - Given client A is signed in, when they request client B's revision id directly, then the response is 404 with no data from B.
- **FR2.3** Staff routes and client routes are separate surfaces: a client session never satisfies a staff route, and a staff session never satisfies a client route.
  - Given a client session cookie, when a staff panel URL is requested, then it redirects to the staff sign-in page.

### FR3 — Product catalogue and entitlements

- **FR3.1** A client sees the twelve Atlantis-Nexus products with their names and whether each is active for their company.
  - Given a company with two active products, when the products page opens, then all twelve are listed and exactly those two show as active.
- **FR3.2** Activating or deactivating a product takes effect immediately and is recorded with the acting user and the time.
  - Given a product that is inactive, when the client activates it, then the page reloads with it active and an activation event is stored.
  - Given a product that is active, when the client deactivates it, then it becomes inactive and a deactivation event is stored.
- **FR3.3** Staff can revoke any entitlement, and see every company's current entitlements.
  - Given a client activated a product, when staff revoke it, then the client's products page no longer shows it as active and a revocation event records the staff action.
- **FR3.4** The entitlement history of a company is visible in the console: what changed, by whom, and when.
  - Given three entitlement events, when the history page opens, then all three are listed newest first with actor and timestamp.

### FR4 — Typed configuration parameters

- **FR4.1** The console defines exactly six typed parameters, each with a platform default:

  | Key | Type | Rule | Default |
  |---|---|---|---|
  | `app_title` | text | 1–60 characters, no control characters | `Atlantis-Nexus` |
  | `primary_color` | color | `#RRGGBB` | `#1F6FEB` |
  | `accent_color` | color | `#RRGGBB` | `#F59E0B` |
  | `items_per_page` | integer | 5–100 inclusive | `20` |
  | `default_currency` | enum | one of `COP`, `USD`, `EUR`, `MXN` | `COP` |
  | `show_advanced_options` | boolean | `true` / `false` | `false` |

- **FR4.2** Every submitted value is validated server-side against its rule, and a rejected value stores nothing.
  - Given `items_per_page` of `4`, when the form is submitted, then the value is rejected with a message naming the parameter and the allowed range.
  - Given `primary_color` of `blue`, when the form is submitted, then it is rejected the same way.
  - Given a valid value, when the form is saved, then the draft holds it.
- **FR4.3** A parameter with no client override resolves to the platform default, and the console shows both the effective value and its source.
  - Given a company that overrode only `primary_color`, when the configuration page opens, then that parameter shows source "client" and the other five show source "platform default".
- **FR4.4** A single parameter can be reset to its platform default, removing the override.
  - Given an overridden parameter, when the client resets it, then the override is removed and the effective value returns to the platform default.

### FR5 — Theme preview

- **FR5.1** The client can preview the draft before publishing: the console's own shell rendered with the draft title, primary color and accent color.
  - Given a draft with a red primary color, when the preview opens, then the rendered page uses red for its primary elements and shows the draft title.
- **FR5.2** The preview never changes the published configuration.
  - Given an open preview, when the published configuration is read, then it still returns the last published values.

### FR6 — Draft, publish and revisions

- **FR6.1** Configuration edits accumulate in one open draft per company, separate from the published values.
  - Given a published value of `20` for `items_per_page`, when the client saves `50` as a draft, then the effective value shown for consumers is still `20` and the draft holds `50`.
- **FR6.2** Publishing creates an immutable, numbered revision holding every effective value at that moment, the author and the timestamp.
  - Given the first publish, when it completes, then a revision numbered 1 exists with all six values and the acting user.
  - Given a second publish, then revision 2 is created and revision 1 is unchanged.
  - Given no changes since the last publish, when the client publishes, then no new revision is created and the console says so.
- **FR6.3** The revision list shows number, timestamp, author and which parameters changed, newest first.
  - Given revisions 1 through 3, when the list opens, then three entries appear newest first and each names its changed parameters.
- **FR6.4** Rollback republishes a chosen revision's values as a new revision; history is never rewritten.
  - Given revisions 1–3, when the client rolls back to revision 1, then revision 4 is created with revision 1's values and revisions 1–3 remain visible.

### FR7 — Published configuration API

- **FR7.1** `GET /api/v1/config` returns the calling company's published configuration as JSON, authenticated by a per-client API key.
  - Given a valid key, when the endpoint is called, then it returns the six values plus the revision number and the company name, and no draft value.
  - Given a missing or wrong key, when it is called, then it responds 401 and returns no company data.
  - Given a key for company A, when it is used, then only company A's configuration is ever returned.
- **FR7.2** API keys are generated per company by staff, shown once in full, stored only as a hash, and can be rotated or revoked.
  - Given staff generate a key, then the full value is shown once and the stored record holds only a hash and a short prefix.
  - Given a key is rotated, when the previous key is used, then the endpoint answers 401.
- **FR7.3** The endpoint never serves draft values.
  - Given a draft that differs from the published values, when the endpoint is called, then the published values are returned.

### FR8 — Staff side, extended without regression

- **FR8.1** The existing staff capabilities continue to work unchanged: shared staff sign-in, prospect list with search and status filter, create, edit, delete with confirmation, "not found" page.
  - Given the existing suite, when it runs after this increment, then all of its tests still pass.
- **FR8.2** The staff panel gains: creating a client company account, the one-time password link, API key generation and rotation, entitlement list per company and revoke.
  - Given a company created from a prospect, when staff open the prospect's detail page, then the account actions are available there.
- **FR8.3** Staff can mark an existing prospect as a client company without re-entering its data.
  - Given a prospect, when staff create an account for it, then the same company row is reused rather than duplicated.

### FR9 — Persistence and migration

- **FR9.1** An ordered, idempotent migration mechanism replaces the single `CREATE TABLE` block: versioned migration steps recorded in a table are applied on open, in order, exactly once.
  - Given a fresh database, when the application opens it, then every migration is applied and the schema is at the latest version.
  - Given an up-to-date database, when it opens again, then no migration runs and no data changes.
- **FR9.2** Existing data survives the migration: current clients, the twelve services and their interests.
  - Given a database with clients, when the migration runs, then every client, service and interest is still present and readable.
- **FR9.3** Multi-row writes are atomic: a client with its interests, an activation with its history event, and a publish with its revision values each land in one transaction.
  - Given a failure part-way through creating a client with interests, when the request ends, then neither the client nor any interest is stored.

## Non-Functional Requirements

- **NFR1** Credential and key handling: passwords are bcrypt hashes; API keys are stored as SHA-256 hashes and compared in constant time; the full key is shown once. Session cookies are `HttpOnly`, `SameSite=Lax`, and `Secure` when the deployment sets it.
- **NFR2** CSRF protection: every state-changing form carries a CSRF token bound to the session; a missing or invalid token is rejected with 403 and changes nothing.
  - Given a valid session, when a POST arrives without a valid token, then it is rejected and no data is written.
- **NFR3** Login throttling: after 5 failed attempts for one email within 10 minutes, further attempts are refused for the rest of that window, with the same message whether or not the email exists.
- **NFR4** No build step: `npm install && npm start` still runs the application; tests run with `node --test`; no bundler, transpiler or code generator enters the run path.
- **NFR5** Local responsiveness: any console page renders in under 1 second with 1,000 client companies stored; `GET /api/v1/config` answers in under 200 ms at the median, measured locally.
- **NFR6** Spanish interface: every client-facing and staff-facing label, message and empty state is in Spanish; identifiers and comments stay English.
- **NFR7** Configuration at startup: the application loads `.env` when present (`--env-file-if-exists`) and requires no manual export; no secret is stored in the repository.
- **NFR8** Regression floor: the existing 28 tests remain green throughout, and new tests are added for each functional group above (Minimal strategy: one verifiable test per requirement group plus a happy-path floor per layer).

## Constraints

- **C1** One application, two roles (staff and client). No second app.
- **C2** Two configuration layers in v1 (platform default, client override); plans are deferred, but the resolver stays layer-shaped.
- **C3** No email is sent in v1: the one-time password link is shown to staff, who hand it over.
- **C4** No payments, billing or invoicing: activation is a self-service entitlement, not a purchase.
- **C5** One login per client company; multiple users and roles are deferred.
- **C6** One local SQLite file, deployed on the person's machine; no external services.
- **C7** The staff panel's existing routes and behaviour are preserved; the increment extends them.
- **C8** The six parameters and their rules are fixed in code; adding a parameter is a code change, not a user action.

## Assumptions

- **A1** The twelve services already seeded in code (`SERVICES` in `src/db/index.js`) are the product catalogue; no new products are introduced by this increment.
- **A2** A "client company" is the existing `clients` row once it has an account, so a prospect can become a client without duplicating data (FR8.3).
- **A3** Platform defaults are chosen here (`#1F6FEB`, `#F59E0B`, 20 records, `COP`, toggle off) and are editable only in code; none of them was requested explicitly.
- **A4** One active API key per company: generating a new one revokes the previous one.
- **A5** The API consumer (a Nexus application) will read the endpoint directly; no caching layer, webhook or push mechanism is built.
- **A6** Commercial prospect data remains non-regulated personal data, so no field-level encryption or retention policy is added; if tax identifiers or regulated data are stored later, this assumption is invalidated.

## Out of Scope

- Payments, billing, invoices, plans and pricing tiers (the plan configuration layer included).
- Email delivery of any kind, including password resets and invitations.
- Multiple users per company, roles and permissions.
- SSO, OAuth, two-factor authentication.
- Second language and i18n infrastructure.
- Hosting, TLS termination, containerisation and CI/CD for the console.
- A UI to edit the parameter catalogue, the platform defaults or the product list.

## Open Questions

- Does any Nexus application need a versioned contract beyond `/api/v1/config` (for example a per-product settings block), and if so, who defines its shape?
- When a client rolls back a revision, should the console require a confirmation step naming what changes (deferred until the client asks for it)?

## Sources

- Initial description: `[desc]` "build a client-facing self-service console ... configuration core ... my products ... config change history ... also make the app load a .env file at startup".
- `[Q1]` Staff create the company and its first user, who sets their own password from a one-time link — answer A.
- `[Q2]` Activation is immediate and staff can revoke it — answer B.
- `[Q3]` Six typed parameters — answer A.
- `[Q4]` Two configuration layers: platform default and client override — answer A.
- `[Q5]` Read-only JSON endpoint with a per-client API key — answer A.
- `[Q6]` One login per company; several users per company deferred — answer A.
- `[codekb]` `aidlc/spaces/default/codekb/AN-Clients-Test/` — the existing application's architecture, routes, schema, security posture and debt signals.

## Assumptions & Open Questions

None.
