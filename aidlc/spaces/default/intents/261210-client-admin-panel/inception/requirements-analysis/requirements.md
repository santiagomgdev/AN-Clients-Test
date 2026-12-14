# Requirements — Client Administration Panel

**Intent**: `client-admin-panel`
**Scope**: express · **Depth**: Minimal · **Test strategy**: Minimal

## Intent Analysis

The person wants a small, self-contained administration panel to record and manage
**prospective clients** of the Atlantis-Nexus application. The goal is administrative
control of the commercial pipeline (who the prospects are, how to reach them, which
Nexus services interest them, and where each one stands), not a client-facing product.

Two decisions shape everything below:

- **Keep it as simple as possible.** One process, one local database file, plain
  server-rendered pages, no build step, no external services.
- **Keep it separate from the Nexus microservices for now.** The panel does not call
  their APIs, does not read their databases, and does not share their deployment. It is
  its own application in this workspace; the Nexus integration comes later, if at all.

The workspace contains no application code today (see
`aidlc/spaces/default/codekb/AN-Clients-Test/business-overview.md`), so nothing is
inherited: the stack below is a free choice, made for simplicity.

## Functional Requirements

### FR1 — Shared sign-in

The panel is protected by a single shared staff account.

- **FR1.1** Any request to a panel page without an active session redirects to the sign-in page.
  - Given no active session, when the person opens any panel URL, then the sign-in page is shown and no client data is rendered.
  - Given correct credentials, when the person submits the sign-in form, then a session is created and the client list is shown.
  - Given incorrect credentials, when the form is submitted, then the sign-in page is shown again with an error message and no session is created.
- **FR1.2** The credentials come from configuration (environment variables with documented defaults), never from a registration flow and never from a users table.
  - Given the configured username and password, when the person signs in, then the credentials are accepted; no other credential pair is accepted.
  - The stored password is kept only as a hash, never as plain text in the repository.
- **FR1.3** A sign-out action ends the session and returns to the sign-in page.
  - Given an active session, when the person signs out, then the session is destroyed and any later panel URL redirects to sign-in.

### FR2 — Client list

- **FR2.1** The panel shows every stored client in one list with name, company, email, phone, status and interested services.
  - Given three stored clients, when the list page opens, then all three appear with those columns and the total count is shown.
  - Given no stored clients, when the list page opens, then an empty state is shown instead of a table.
- **FR2.2** The list can be filtered by a text search over name, company and email, and by status.
  - Given clients "Acme" and "Globex", when the person searches "acm", then only the matching client is listed.
  - Given the status filter is set to "contacted", when the filter is applied, then only contacted clients are listed.

### FR3 — Create a client

- **FR3.1** A form creates a new client record and returns to the list with the new entry visible.
  - Given valid name and email, when the form is submitted, then the record is stored and appears in the list.
- **FR3.2** Name and email are required; an invalid email is rejected with a message that names the offending field.
  - Given an empty name, when the form is submitted, then the record is not stored and the form is shown again with the error.
  - Given the email "not-an-email", when the form is submitted, then it is rejected the same way.
- **FR3.3** Creating a client with an email that already exists is refused with a clear message.
  - Given a stored client with email a@b.com, when a second client is created with a@b.com, then the record is refused and the existing client is unchanged.

### FR4 — Edit a client

- **FR4.1** The edit form is pre-filled with the stored values and saving updates that record only.
  - Given a stored client, when the edit form is opened, then every stored field is pre-filled.
  - Given the phone is changed and saved, then the list shows the new phone and the other records are untouched.

### FR5 — Delete a client

- **FR5.1** Deleting requires an explicit confirmation step and then removes the record.
  - Given a stored client, when delete is chosen, then a confirmation is requested before anything is removed.
  - Given the confirmation is accepted, then the record is gone from the list and its detail page returns "not found".
  - Given the confirmation is cancelled, then the record is unchanged.

### FR6 — Client record fields

- **FR6.1** A client record holds: name (required), company, email (required, unique), phone, status, notes, and the selected interested services.
- **FR6.2** Status is one of `lead`, `contacted`, `won`, `lost`, defaulting to `lead` for a new record.
  - Given a new client form, when it is submitted without choosing a status, then the record is stored as `lead`.
- **FR6.3** Notes are free text and may be empty; the record keeps line breaks as typed.

### FR7 — Interested Nexus services

- **FR7.1** Each client can be associated with zero or more services taken from a seeded catalogue of the Atlantis-Nexus services.
  - Given a client with no services, when the record is saved, then it stores an empty selection and the detail page says so explicitly.
  - Given two services are selected and saved, then both appear on the client's detail page and in the list.
- **FR7.2** The catalogue is seeded at first run from a single source list in the repository holding the Atlantis-Nexus services — `Auditoria`, `Captacion`, `Cartera`, `Documentos`, `Financiero`, `GestionCobro`, `Libranzas`, `Messaging`, `Notificaciones`, `Parametricas`, `Vinculacion`, `IdentityService` — so the same services are available on every run.
  - Given a fresh database, when the panel starts, then all twelve seeded services are selectable without any manual setup.
  - Given the panel is restarted, then the catalogue is neither duplicated nor reordered.
- **FR7.3** The catalogue is maintained in code, not in a panel screen: adding or renaming a service is a change to the source list plus a restart.
  - Given the source list gains one service, when the panel restarts against an existing database, then the new service is selectable and existing client selections are preserved.

### FR8 — Client detail

- **FR8.1** A detail page shows one client's full record, its interested services, and the edit and delete actions.
  - Given a stored client, when its detail page is opened, then every stored field and service is shown.
  - Given an unknown or deleted id, then a "not found" page is shown instead of an error trace.

### FR9 — Local persistence

- **FR9.1** Data is stored in a single SQLite file whose path is documented and configurable; the database and its tables are created automatically on first run.
  - Given no database file, when the panel starts, then the file and schema are created and the panel works.
  - Given an existing database file, when the panel restarts, then the previously stored clients are still there.
- **FR9.2** Backing up the data is copying that one file; no external database process is required.
  - Given the panel is stopped, when the database file is copied elsewhere and back, then the clients are intact.

## Non-Functional Requirements

- **NFR1** Single process, no external services: the panel runs with one command on a machine with Node.js installed and needs no database server, cache, broker or queue.
- **NFR2** Local responsiveness: the client list and detail pages render in under one second for up to 1,000 stored clients on the development machine.
- **NFR3** Credential handling: the shared password is compared against a hash (bcrypt) supplied through configuration; the session cookie is `HttpOnly` and `SameSite=Lax`, with the signing secret from configuration rather than a committed value.
- **NFR4** No build step: the panel starts from source with `npm install && npm start`; there is no bundler, transpiler or code-generation step in the run path.
- **NFR5** Traceable simplicity: every source file the panel adds is listed in this record's code generation plan, and the whole application stays small enough to read in one sitting.
- **NFR6** Interface language: every label, button, validation message and empty state is written in Spanish, matching the naming of the Atlantis-Nexus services; dates and numbers are shown in a single consistent local format.
  - Given any page of the panel, when it is rendered, then no user-facing string is in English other than technical field names such as an email address format.

## Constraints

- **C1** The panel is a separate application: no calls to the Nexus microservice APIs, no shared database, no shared authentication with the Nexus platform.
- **C2** Stack is fixed by the person's choice: Node.js + Express with server-rendered pages (template-rendered HTML, not a separate frontend app) and SQLite.
- **C3** Runs locally on the person's machine for now; hosting, TLS and multi-user operation are not part of this increment.
- **C4** The workspace has no application code and no baseline tests, so the panel starts from an empty tree with its own conventions (see the reverse engineering knowledge base).
- **C5** The interface is Spanish (answer `[Q7]`); there is no second language and no i18n framework in this increment, but user-facing strings live in one place so a second language could be added later.
- **C6** Single-user operation (answer `[Q8]`): one person, one machine, one session at a time. Concurrent edits are last-write-wins; no conflict resolution, presence indicator or locking UI.
- **C7** The service catalogue is maintained in the source list, not in the panel (answer `[Q6]`). This increment has no catalogue editor screen.

## Assumptions

Four decisions are now confirmed by the person rather than assumed, and are recorded above as requirements and
constraints with the answer that fixed them: shared staff login (`[Q1]` = A, FR1), four pipeline statuses (`[Q5]` = A,
FR6.2), seeded service catalogue maintained in code (`[Q6]` = A, FR7.2 / FR7.3), Spanish interface (`[Q7]` = B, NFR6),
single-user local operation (`[Q8]` = A, C6).

What remains genuinely unvalidated:

- **A1** The twelve service names are current. They were read from the sibling folder names in
  `Projects/SyH/Nexus/`, not from a Nexus service registry; a renamed or retired service leaves a stale
  catalogue entry until the source list is edited.
  *Owner to validate*: the person, next time the Nexus service list changes.
- **A2** One shared credential is safe enough because the panel listens on the local machine only. If it is ever
  exposed beyond `localhost`, the login must be revisited before exposure, not after.
- **A3** Prospect data is commercial rather than regulated personal data, so no field-level encryption, retention
  policy or audit trail is required in this increment. If real client data with tax identifiers is entered, this
  assumption is invalidated and must be revisited.

## Out of Scope

- Integration with the Nexus microservices: no API calls, no shared data, no single sign-on. Explicitly deferred by the person.
- Per-user accounts, roles, permissions and password reset.
- Client self-service: prospective clients never log in, and there is no public form.
- Interaction history, file attachments, email sending, activity audit trail.
- Multi-tenancy, remote hosting, TLS termination, containerisation and CI/CD for the panel.
- The Nexus service catalogue editor UI (the catalogue is seeded; editing it is later work).

## Open Questions

- Should the interested-services catalogue become editable from the panel once the Nexus service list changes more often than the panel is redeployed?
- When a second teammate needs access, does the shared credential become per-user accounts (FR1.2 already keeps the door open by reading credentials from configuration)?

## Sources

- Initial description: `[desc]` "i need to build a simple administration panel for potential clients of the whole Atlantis-Nexus application, keep it as simple as posible"
- `[Q1]` Shared staff login — answer A.
- `[Q2]` Contact card plus interested Nexus services — answer A, B.
- `[Q3]` Node.js + Express, server-rendered, SQLite — answer A.
- `[Q4]` Runs locally for now — answer A.
- `[Q5]` The four statuses are enough — answer A.
- `[Q6]` Seed the twelve sibling-folder service names, catalogue maintained in code — answer A.
- `[Q7]` Spanish interface — answer B.
- `[Q8]` Just the person, on their own machine — answer A.
- `[codekb]` `aidlc/spaces/default/codekb/AN-Clients-Test/business-overview.md` (no application code inherited; greenfield inside this workspace).
- `[Q1-reply]` Clarification in conversation: "a single panel for client administration using a simple design and a simple crud ... for now i want both things separated".

## Assumptions & Open Questions

I dont understand open question 1
