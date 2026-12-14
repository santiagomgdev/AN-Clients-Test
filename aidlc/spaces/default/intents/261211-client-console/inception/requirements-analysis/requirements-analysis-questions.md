# Requirements Analysis Questions — Client Console

Answer each question by writing the option letter (or your own words for X) after `[Answer]:`.

## Q1. [product] How does a client get their account?

The panel today has one shared staff login. A client console needs real client accounts, so this decides the whole identity model — and how much of the existing sign-in survives.

- A. Staff create the client company and its first user in the staff panel; that user chooses their own password from a one-time link the staff sees on screen (no email yet)
- B. Staff create the company and user with a temporary password, and the user is forced to change it at first sign-in
- C. Clients register themselves, and staff approve the company afterwards
- D. One shared account per client company, no individual users
- X. Other (please specify)

[Answer]: A

## Q2. [product] When a client activates a Nexus product, when does it take effect?

"Acquiring products" can mean self-service, or a request that staff approve. This decides whether the console grants entitlements or files requests.

- A. Immediately — the client controls their own entitlements
- B. Immediately, and staff can see and revoke it in the staff panel
- C. Only after staff approve the request
- D. Products are read-only in v1; only staff assign them
- X. Other (please specify)

[Answer]: B

## Q3. [developer] Which configuration parameters ship in v1?

The console's core is a typed, validated parameter set. Each parameter needs a type, a default and a validation rule, so the list must stay short.

- A. Six: app title (text), primary color (color), accent color (color), items per page (number 5–100), default currency (enum), one boolean toggle
- B. Theme only: app title, primary color, accent color, logo URL
- C. The six above plus three more parameters you name
- D. A generic key/value editor where the client invents their own parameter names
- X. Other (please specify)

[Answer]: A

## Q4. [product] How many configuration layers does v1 need?

You asked for values that can come from platform default, plan default or client override. Plans do not exist yet, which makes the middle layer a placeholder unless we model it now.

- A. Two layers: platform default and client override — plans come later
- B. Three layers: platform default, plan default, client override — model plans now even though there is only one plan
- C. One layer: only client values, with the defaults hard-coded in the application
- X. Other (please specify)

[Answer]: A

## Q5. [developer] Should v1 expose the published configuration to other applications?

The console is standalone today, and you described configuring "the whole Atlantis-Nexus app". This decides whether v1 stops at storing values or also publishes them for the Nexus services to read.

- A. Add a read-only JSON endpoint, with a per-client API key, returning that client's published values — the console still uses it first, the Nexus apps can consume it later
- B. No endpoint in v1: store and display the values only, and expose them when the Nexus integration starts
- C. A public endpoint with no authentication (local only)
- X. Other (please specify)

[Answer]: A

## Q6. [product] How many users per client company in v1?

Q1 gives each company a first user. This decides whether the schema needs roles now or one owner is enough.

- A. Exactly one login per company — the owner, created by staff
- B. Several users per company, all with the same permissions
- C. Several users with two roles: owner (publishes configuration and activates products) and viewer (read-only)
- X. Other (please specify)

[Answer]: A — several users per company (option B) stays a future implementation, not v1
