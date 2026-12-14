# Requirements Analysis Questions

Answer each question by writing the option letter (or your own words for X) after `[Answer]:`.

## Q1. [product] Who uses the panel, and how do they get in?

You said this is an administration panel for potential clients of Atlantis-Nexus, kept separate from the Nexus services for now. I need to know who actually logs in, because that decides whether the panel needs authentication at all.

- A. Staff only, one shared login for now
- B. Staff only, each person with their own account
- C. Prospective clients register and log in themselves
- D. No login at all — anyone who can reach the URL can use it (intended for local or trusted-network use only)
- X. Other (please specify)

[Answer]: A

## Q2. [product] What does a client record hold?

This decides the fields of the CRUD and the shape of the data store. Pick the smallest set that is actually useful to you now.

- A. Minimum contact card: name, company, email, phone, status (lead / contacted / won / lost), notes
- B. Contact card plus the Nexus services the client is interested in (selected from a list)
- C. Contact card plus a dated interaction history per client (calls, emails, meetings)
- D. A and C combined
- X. Other (please specify)

[Answer]: A, B

## Q3. [developer] What stack and storage should the panel use?

You asked for the simplest thing that works. The workspace has no existing application code, so nothing is inherited and this choice is free.

- A. Node.js + Express with server-rendered pages and SQLite — one process, one database file, no build step
- B. Node.js + Express JSON API with a small React frontend and SQLite
- C. .NET (ASP.NET Core + Razor Pages) with SQLite — matches the tech of the Nexus services
- D. Static HTML pages over a JSON file, no database process
- X. Other (please specify)

[Answer]: A

## Q4. [operations] Where will the panel run for now?

This only affects packaging, configuration and how the database is created — not the features.

- A. Locally on my machine only
- B. A Docker container I can run locally and deploy later
- C. On an existing server or Nexus infrastructure
- D. Decide later
- X. Other (please specify)

[Answer]: A

## Q5. [product] Are those four statuses the right pipeline?

FR6.2 fixes status to `lead`, `contacted`, `won`, `lost`. I am checking this instead of assuming it.

- A. Yes, those four are enough
- B. Those four, renamed: new / in progress / closed-won / closed-lost
- C. More stages: contacted, proposal sent, negotiation, won, lost
- D. No status at all — use a free-text field
- X. Other (please specify)

[Answer]: A

## Q6. [product] Which Nexus services go in the catalogue, and who maintains it?

The workspace has no service list of its own. The sibling folders next to this repo are named Auditoria, Captacion, Cartera, Documentos, Financiero, GestionCobro, Libranzas, Messaging, Notificaciones, Parametricas, Vinculacion, IdentityService — that is the only evidence I have.

- A. Seed exactly those names; editing stays in code for now
- B. Seed those names, plus a small screen in the panel to add and rename services
- C. Seed a shorter list I will give you
- D. Start empty and I add services from the panel
- X. Other (please specify)

[Answer]: A

## Q7. [product] What language should the panel's interface be in?

I assumed English (A5). Your own messages mix Spanish, and the Atlantis-Nexus services are named in Spanish, so I would rather ask.

- A. English
- B. Spanish, matching the Atlantis-Nexus services
- C. Both, switchable
- D. Does not matter
- X. Other (please specify)

[Answer]: B

## Q8. [operations] Will anyone but you use the panel?

I assumed one person on one machine (A3), which is what makes SQLite's default locking enough.

- A. Just me, on my machine
- B. Me now, a teammate on the same machine later with the shared login
- C. A few teammates at the same time, so plan for separate logins
- D. Unknown — keep it single-user for now
- X. Other (please specify)

[Answer]: A
