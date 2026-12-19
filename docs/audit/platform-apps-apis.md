# Directory Audit: `platform/apps/apis/`

Cerulea APIs control plane: auth/2FA, workspaces, compiler, deployment, relayer, licensing, billing, drivers, generated surface, app engine, intelligence, privacy, migration, and recovery.

- **Back to index:** [README.md](file:///C:/Users/bharat/Downloads/Cerulea/docs/audit/README.md)

---

## [platform/apps/apis/src/index.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/index.ts)

**Requirements (6):**

- [ ] **API-001** `P1`: Cerulea APIs runs on Node.js 20 or later with TypeScript, stores the platform database in PostgreSQL 16, validates every boundary with a schema, and reuses the schema to generate the published interface description.
- [ ] **API-002** `P1`: Every table carries a creation instant, a change instant and a row version. Every mutating query is parameterised. No string is concatenated into a query anywhere.
- [ ] **API-003** `P1`: A durable job queue carries deployment, migration, bridge and billing operations with a live driver on Redis and a local driver with the same contract.
- [ ] **API-004** `P1`: Every route sits in the route manifest. A route coverage gate proves that the test suites reach every manifest route and no route outside the manifest. The manifest holds 246 routes.
- [ ] **API-005** `P1`: Every failure answers one sentence in plain language with a code, a message, a fix and details. A diagnostic never names an internal identifier to a non-technical reader.
- [ ] **API-006** `P1`: Startup in live mode stops on an absent value and names the value. A missing credential never silently degrades to local mode.

### Test file: [platform/apps/apis/src/apis.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/apis.test.ts)

- [ ] **API-001** `P1`: Verify in test: Cerulea APIs runs on Node.js 20 or later with TypeScript, stores the platform database in PostgreSQL 16, validates every boundary with a schema, and reuses the schema to generate the published interface description.
- [ ] **API-002** `P1`: Verify in test: Every table carries a creation instant, a change instant and a row version. Every mutating query is parameterised. No string is concatenated into a query anywhere.
- [ ] **API-003** `P1`: Verify in test: A durable job queue carries deployment, migration, bridge and billing operations with a live driver on Redis and a local driver with the same contract.
- [ ] **API-004** `P1`: Verify in test: Every route sits in the route manifest. A route coverage gate proves that the test suites reach every manifest route and no route outside the manifest. The manifest holds 246 routes.
- [ ] **API-005** `P1`: Verify in test: Every failure answers one sentence in plain language with a code, a message, a fix and details. A diagnostic never names an internal identifier to a non-technical reader.
- [ ] **API-006** `P1` *(tagged in test)*: Verify in test: Startup in live mode stops on an absent value and names the value. A missing credential never silently degrades to local mode.

---

## [platform/apps/apis/src/routes/router.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/routes/router.ts)

**Requirements (4):**

- [ ] **API-007** `P1`: Registration takes the full name, the email address, a password of twelve characters or more with strength rules, and the optional company and role. The address is lower-cased and unique.
- [ ] **API-008** `P1`: Registration answers the same way whether or not the address holds an account, so the route discloses no held address.
- [ ] **API-009** `P1`: Every account enrols a second factor at registration. Enrolment issues the authenticator secret and one-time recovery codes. The account stays pending until the first code is confirmed.
- [ ] **API-010** `P1`: Sign in is one call carrying the address, the password and the six-digit code. A password alone opens no account.

### Test file: [platform/apps/apis/src/routes-coverage.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/routes-coverage.test.ts)

- [ ] **API-007** `P1`: Verify in test: Registration takes the full name, the email address, a password of twelve characters or more with strength rules, and the optional company and role. The address is lower-cased and unique.
- [ ] **API-008** `P1`: Verify in test: Registration answers the same way whether or not the address holds an account, so the route discloses no held address.
- [ ] **API-009** `P1`: Verify in test: Every account enrols a second factor at registration. Enrolment issues the authenticator secret and one-time recovery codes. The account stays pending until the first code is confirmed.
- [ ] **API-010** `P1`: Verify in test: Sign in is one call carrying the address, the password and the six-digit code. A password alone opens no account.

---

## [platform/apps/apis/src/security/crypto.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/security/crypto.ts)

**Requirements (8):**

- [ ] **API-011** `P1`: A code opens one session. Sign in advances the last used time step in one atomic update and refuses a code from the same step or an earlier one. A code is admitted once the clock moves back past the drift window.
- [ ] **API-012** `P1`: Password verifiers use scrypt. A bcrypt verifier carried from production is accepted once at the first sign in and rewritten under scrypt.
- [ ] **API-013** `P1`: Repeated failed sign ins lock the account. Sign in, registration and recovery paths are rate limited against the connection address whatever header arrives.
- [ ] **API-014** `P1`: A session holds a fifteen minute access token and a fourteen day refresh token. Refresh rotates both. Reuse of a spent refresh token closes every session of the account.
- [ ] **API-015** `P1`: A session is bound to the device value the client presents and to the network group of the connection. The network half comes from the connection and from a trusted proxy alone.
- [ ] **API-016** `P1`: Sign out closes the Cerulea APIs session before the cookie clears. A person closes any other session of the account from the settings screen.
- [ ] **API-017** `P1`: A recovery request writes a single-use record that expires in sixty minutes, sends the link through the email driver and answers identically whether or not the address holds an account. The link opens a route a surface serves. The token is stored as a hash.
- [ ] **API-018** `P1`: Completing recovery asks for the second factor when one is active, sets the new password and closes every session.

### Test file: [platform/apps/apis/src/apis.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/apis.test.ts)

- [ ] **API-011** `P1` *(tagged in test)*: Verify in test: A code opens one session. Sign in advances the last used time step in one atomic update and refuses a code from the same step or an earlier one. A code is admitted once the clock moves back past the drift window.
- [ ] **API-012** `P1`: Verify in test: Password verifiers use scrypt. A bcrypt verifier carried from production is accepted once at the first sign in and rewritten under scrypt.
- [ ] **API-013** `P1`: Verify in test: Repeated failed sign ins lock the account. Sign in, registration and recovery paths are rate limited against the connection address whatever header arrives.
- [ ] **API-014** `P1`: Verify in test: A session holds a fifteen minute access token and a fourteen day refresh token. Refresh rotates both. Reuse of a spent refresh token closes every session of the account.
- [ ] **API-015** `P1` *(tagged in test)*: Verify in test: A session is bound to the device value the client presents and to the network group of the connection. The network half comes from the connection and from a trusted proxy alone.
- [ ] **API-016** `P1`: Verify in test: Sign out closes the Cerulea APIs session before the cookie clears. A person closes any other session of the account from the settings screen.
- [ ] **API-017** `P1`: Verify in test: A recovery request writes a single-use record that expires in sixty minutes, sends the link through the email driver and answers identically whether or not the address holds an account. The link opens a route a surface serves. The token is stored as a hash.
- [ ] **API-018** `P1`: Verify in test: Completing recovery asks for the second factor when one is active, sets the new password and closes every session.

---

## [platform/apps/apis/src/db/store.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/db/store.ts)

**Requirements (2):**

- [ ] **BLP-021** `P1`: Cerulea APIs stores every Blueprint save as a new version with its content address, the account that saved it and the time. A save that changes nothing writes no version.
- [ ] **BLP-022** `P1`: A save carries the expected version. A stale write is refused with a fix sentence naming the newer version.

### Test file: [platform/apps/apis/src/blp021-versioning.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/blp021-versioning.test.ts)

- [ ] **BLP-021** `P1`: Verify in test: Cerulea APIs stores every Blueprint save as a new version with its content address, the account that saved it and the time. A save that changes nothing writes no version.
- [ ] **BLP-022** `P1`: Verify in test: A save carries the expected version. A stale write is refused with a fix sentence naming the newer version.

### Test file: [platform/apps/apis/src/apis.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/apis.test.ts)

- [ ] **BLP-021** `P1`: Verify in test: Cerulea APIs stores every Blueprint save as a new version with its content address, the account that saved it and the time. A save that changes nothing writes no version.
- [ ] **BLP-022** `P1` *(tagged in test)*: Verify in test: A save carries the expected version. A stale write is refused with a fix sentence naming the newer version.

---

## [platform/apps/apis/src/schema/blueprint-schema.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/schema/blueprint-schema.ts)

**Requirements (1):**

- [ ] **BLP-024** `P2`: The Blueprint schema file ships into Studio, Cerulea APIs and the chain crate, and the three copies are proven identical by a test on every merge.

### Test file: [platform/apps/apis/src/schema-copy.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/schema-copy.test.ts)

- [ ] **BLP-024** `P2`: Verify in test: The Blueprint schema file ships into Studio, Cerulea APIs and the chain crate, and the three copies are proven identical by a test on every merge.

### Test file: [platform/apps/apis/src/formula-blp019.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/formula-blp019.test.ts)

- [ ] **BLP-024** `P2`: Verify in test: The Blueprint schema file ships into Studio, Cerulea APIs and the chain crate, and the three copies are proven identical by a test on every merge.

---

## [platform/apps/apis/src/routes/platform-routes.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/routes/platform-routes.ts)

**Requirements (10):**

- [ ] **API-019** `P1`: A signed in person changes the password with the current password, and updates the display name, avatar, company and role.
- [ ] **API-020** `P1`: The account read answers name, address, company, role, second factor state, last sign in and the open sessions with their rotation count.
- [ ] **API-021** `P1`: Every sign in, sign up, refusal and recovery writes an audit event with actor, time, action, outcome and network address.
- [ ] **API-022** `P1`: A workspace carries an owner, a unique slug, an application, a tier, a state and members with roles. The role set covers owner, administrator, builder and reader, each with a plain sentence stating what the role may do.
- [ ] **API-023** `P1`: Membership, invitations, role changes, transfer of ownership and workspace deletion run through Cerulea APIs and write audit events.
- [ ] **API-024** `P1`: A person holds one workspace per division they pay for. A workspace is set to the division a person enters through. Every project in a workspace serves the application of that workspace.
- [ ] **API-025** `P1`: A project carries a name, a slug unique per workspace, a description, a state of draft, building, deployed or closed, its Blueprint versions, its checkpoints, its build state and its deployments. Closing a project keeps every version readable and exportable.
- [ ] **API-026** `P1`: A checkpoint writes an immutable content-addressed copy of the full Blueprint state with the patch, the cause and the time. Restoring writes a new checkpoint, so history is preserved. Checkpoints are renamed and never deleted.
- [ ] **API-027** `P1`: The build state route reads and writes the whole build state document including the drafts area, and refuses a stale write.
- [ ] **API-028** `P1`: Stage one validates. Type check every section. Resolve every reference. Detect every cycle. Confirm every permission entry names a real role and a real collection.

### Test file: [platform/apps/apis/src/routes-coverage.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/routes-coverage.test.ts)

- [ ] **API-019** `P1`: Verify in test: A signed in person changes the password with the current password, and updates the display name, avatar, company and role.
- [ ] **API-020** `P1`: Verify in test: The account read answers name, address, company, role, second factor state, last sign in and the open sessions with their rotation count.
- [ ] **API-021** `P1`: Verify in test: Every sign in, sign up, refusal and recovery writes an audit event with actor, time, action, outcome and network address.
- [ ] **API-022** `P1`: Verify in test: A workspace carries an owner, a unique slug, an application, a tier, a state and members with roles. The role set covers owner, administrator, builder and reader, each with a plain sentence stating what the role may do.
- [ ] **API-023** `P1`: Verify in test: Membership, invitations, role changes, transfer of ownership and workspace deletion run through Cerulea APIs and write audit events.
- [ ] **API-024** `P1`: Verify in test: A person holds one workspace per division they pay for. A workspace is set to the division a person enters through. Every project in a workspace serves the application of that workspace.
- [ ] **API-025** `P1`: Verify in test: A project carries a name, a slug unique per workspace, a description, a state of draft, building, deployed or closed, its Blueprint versions, its checkpoints, its build state and its deployments. Closing a project keeps every version readable and exportable.
- [ ] **API-026** `P1`: Verify in test: A checkpoint writes an immutable content-addressed copy of the full Blueprint state with the patch, the cause and the time. Restoring writes a new checkpoint, so history is preserved. Checkpoints are renamed and never deleted.
- [ ] **API-027** `P1`: Verify in test: The build state route reads and writes the whole build state document including the drafts area, and refuses a stale write.
- [ ] **API-028** `P1`: Verify in test: Stage one validates. Type check every section. Resolve every reference. Detect every cycle. Confirm every permission entry names a real role and a real collection.

---

## [platform/apps/apis/src/services/compiler.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/services/compiler.ts)

**Requirements (11):**

- [ ] **AMF-003** `P1`: The compiler produces the Access Manifest for every action as one of its seven stages and reports a derivation fault with the exact Blueprint location.
- [ ] **API-029** `P1`: Stage two derives the Access Manifest for every action.
- [ ] **API-030** `P1`: Stage three resolves each action to its transaction class from the Blueprint declaration.
- [ ] **API-031** `P1`: Stage four produces the genesis state carrying the schema registry, the identity registry, the permission matrix, the initial validator set and the signed licence attestation.
- [ ] **API-032** `P1`: Stage five produces the endpoint description and the query schema of the generated surface.
- [ ] **API-033** `P1`: Stage six produces the Deployment Manifest with every group of section 3.3.11.
- [ ] **API-034** `P1`: Stage seven reports every diagnostic with the exact Blueprint location and a plain sentence describing the fix.
- [ ] **API-035** `P1`: Static analysis runs on every Blueprint before deployment and blocks unbounded loops, privilege escalation paths and unguarded state writes.
- [ ] **API-036** `P1`: A Blueprint built in Studio converts to the crate form the chain installs. The conversion refuses, with the place named, a record lookup inside a rule and a variant named without the value it carries.
- [ ] **API-037** `P1`: Deployment runs seven stages. Verify, provision, start, install, publish, health and record. Each stage transition is recorded with its start, end and outcome. A failure at any stage rolls back every preceding stage in reverse and leaves no artefact behind.
- [ ] **API-038** `P1`: Stage one confirms that the compiler passed, that the tier permits the requested resources, that the target answers and that every credential works. Stage one also reads the validator layout and refuses a placement that breaks the rule of section 3.5.10.

### Test file: [platform/apps/apis/src/compiler-amf.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/compiler-amf.test.ts)

- [ ] **AMF-003** `P1` *(tagged in test)*: Verify in test: The compiler produces the Access Manifest for every action as one of its seven stages and reports a derivation fault with the exact Blueprint location.
- [ ] **API-029** `P1`: Verify in test: Stage two derives the Access Manifest for every action.
- [ ] **API-030** `P1`: Verify in test: Stage three resolves each action to its transaction class from the Blueprint declaration.
- [ ] **API-031** `P1`: Verify in test: Stage four produces the genesis state carrying the schema registry, the identity registry, the permission matrix, the initial validator set and the signed licence attestation.
- [ ] **API-032** `P1`: Verify in test: Stage five produces the endpoint description and the query schema of the generated surface.
- [ ] **API-033** `P1`: Verify in test: Stage six produces the Deployment Manifest with every group of section 3.3.11.
- [ ] **API-034** `P1`: Verify in test: Stage seven reports every diagnostic with the exact Blueprint location and a plain sentence describing the fix.
- [ ] **API-035** `P1` *(tagged in test)*: Verify in test: Static analysis runs on every Blueprint before deployment and blocks unbounded loops, privilege escalation paths and unguarded state writes.
- [ ] **API-036** `P1`: Verify in test: A Blueprint built in Studio converts to the crate form the chain installs. The conversion refuses, with the place named, a record lookup inside a rule and a variant named without the value it carries.
- [ ] **API-037** `P1`: Verify in test: Deployment runs seven stages. Verify, provision, start, install, publish, health and record. Each stage transition is recorded with its start, end and outcome. A failure at any stage rolls back every preceding stage in reverse and leaves no artefact behind.
- [ ] **API-038** `P1`: Verify in test: Stage one confirms that the compiler passed, that the tier permits the requested resources, that the target answers and that every credential works. Stage one also reads the validator layout and refuses a placement that breaks the rule of section 3.5.10.

---

## [platform/apps/apis/src/services/deployment.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/services/deployment.ts)

**Requirements (10):**

- [ ] **API-039** `P1`: Stage two allocates storage, creates the process boundary and writes the genesis file. Stage three launches the validator processes or joins the named network, confirms peering and confirms block production and commitment.
- [ ] **API-040** `P1`: Stage four registers the schema, installs the Blueprint through signed transactions, and seeds the identity and permission state. Stage five starts the generated surface and the generated application, attaches the domain and issues the certificate.
- [ ] **API-041** `P1`: Stage six runs the health suite and confirms that a write, a read, a proof and a permission denial each behave correctly. Stage seven writes the deployment record with the Blueprint hash, the manifest, the time and the actor.
- [ ] **API-042** `P1`: The deployment target is local, a live host or an existing network named by its address. On an existing network the deployment joins at the named validator, starts no validator of its own and signs its writes with the network relayer key endowed at genesis. A network that never endowed the relayer stops stage three and the failure names the account.
- [ ] **API-043** `P1`: Each deployment validator starts with the safe method set and an origin list naming one address no page is served from. Cerulea APIs calls safe methods alone.
- [ ] **API-044** `P1`: A deployment publication records the application address, the domain, the certificate and its expiry. Domain and certificate routes check project membership, and a name belongs to one project.
- [ ] **API-045** `P1`: The validator layout is read when the service starts and again at stage one of every deployment, so a table changed after the start is caught before anything is allocated.
- [ ] **API-046** `P1`: The relayer holds the sponsor key of each deployment in the key custody module, signs every submission and pays for it, so the person meets no gas, no wallet and no fee.
- [ ] **API-047** `P1`: The person authorises an action. The authorisation names the content hash of the inner call and holds for ten minutes of wall time. The chain dispatches the call with the authoriser as the origin and records the authoriser as the actor. A call other than the one authorised fails.
- [ ] **API-048** `P1`: Quota is per tenant. Rate limits apply per account and per action. Metering continues internally for quota enforcement while the person encounters no fee. A reused nonce is refused.

### Test file: [platform/apps/apis/src/apis.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/apis.test.ts)

- [ ] **API-039** `P1`: Verify in test: Stage two allocates storage, creates the process boundary and writes the genesis file. Stage three launches the validator processes or joins the named network, confirms peering and confirms block production and commitment.
- [ ] **API-040** `P1`: Verify in test: Stage four registers the schema, installs the Blueprint through signed transactions, and seeds the identity and permission state. Stage five starts the generated surface and the generated application, attaches the domain and issues the certificate.
- [ ] **API-041** `P1`: Verify in test: Stage six runs the health suite and confirms that a write, a read, a proof and a permission denial each behave correctly. Stage seven writes the deployment record with the Blueprint hash, the manifest, the time and the actor.
- [ ] **API-042** `P1`: Verify in test: The deployment target is local, a live host or an existing network named by its address. On an existing network the deployment joins at the named validator, starts no validator of its own and signs its writes with the network relayer key endowed at genesis. A network that never endowed the relayer stops stage three and the failure names the account.
- [ ] **API-043** `P1`: Verify in test: Each deployment validator starts with the safe method set and an origin list naming one address no page is served from. Cerulea APIs calls safe methods alone.
- [ ] **API-044** `P1`: Verify in test: A deployment publication records the application address, the domain, the certificate and its expiry. Domain and certificate routes check project membership, and a name belongs to one project.
- [ ] **API-045** `P1`: Verify in test: The validator layout is read when the service starts and again at stage one of every deployment, so a table changed after the start is caught before anything is allocated.
- [ ] **API-046** `P1` *(tagged in test)*: Verify in test: The relayer holds the sponsor key of each deployment in the key custody module, signs every submission and pays for it, so the person meets no gas, no wallet and no fee.
- [ ] **API-047** `P1`: Verify in test: The person authorises an action. The authorisation names the content hash of the inner call and holds for ten minutes of wall time. The chain dispatches the call with the authoriser as the origin and records the authoriser as the actor. A call other than the one authorised fails.
- [ ] **API-048** `P1` *(tagged in test)*: Verify in test: Quota is per tenant. Rate limits apply per account and per action. Metering continues internally for quota enforcement while the person encounters no fee. A reused nonce is refused.

---

## [platform/apps/apis/src/services/relayer.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/services/relayer.ts)

**Requirements (6):**

- [ ] **API-049** `P1`: Sponsor registration, quota, account limits, action limits, throttle and release come from an account that administers the deployment, and every lookup is scoped to that deployment.
- [ ] **API-050** `P1`: Cerulea APIs issues a signed licence attestation per deployment and per public- access validator with an ed25519 key, carrying the tier, the sequence, a nonce and an expiry of at most 366 days. The public key is published at a route the chain specification reads.
- [ ] **API-051** `P1`: A workspace owner reaches the higher of the tier the workspace holds and the tier its active paid plan covers. A Cerulea operator holding the platform accounts capability reaches every tier.
- [ ] **API-052** `P1`: The entitlement table holds the seven tiers of appendix C with their features and limits, and the thirty-three add-on grants. The effective entitlement is the tier base plus every owned add-on grant. Gating reads the effective entitlement in the interface, in Cerulea APIs and in the gate.
- [ ] **API-053** `P1`: Usage metering records transactions, requests, storage, seats and validators against the tenant limits, and raises an overage line where the plan meters it.
- [ ] **API-054** `P1`: A lapsed licence stops block production while leaving every existing record readable and exportable. Customer data is never withheld.

### Test file: [platform/apps/apis/src/apis.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/apis.test.ts)

- [ ] **API-049** `P1`: Verify in test: Sponsor registration, quota, account limits, action limits, throttle and release come from an account that administers the deployment, and every lookup is scoped to that deployment.
- [ ] **API-050** `P1`: Verify in test: Cerulea APIs issues a signed licence attestation per deployment and per public- access validator with an ed25519 key, carrying the tier, the sequence, a nonce and an expiry of at most 366 days. The public key is published at a route the chain specification reads.
- [ ] **API-051** `P1`: Verify in test: A workspace owner reaches the higher of the tier the workspace holds and the tier its active paid plan covers. A Cerulea operator holding the platform accounts capability reaches every tier.
- [ ] **API-052** `P1`: Verify in test: The entitlement table holds the seven tiers of appendix C with their features and limits, and the thirty-three add-on grants. The effective entitlement is the tier base plus every owned add-on grant. Gating reads the effective entitlement in the interface, in Cerulea APIs and in the gate.
- [ ] **API-053** `P1`: Verify in test: Usage metering records transactions, requests, storage, seats and validators against the tenant limits, and raises an overage line where the plan meters it.
- [ ] **API-054** `P1`: Verify in test: A lapsed licence stops block production while leaving every existing record readable and exportable. Customer data is never withheld.

---

## [platform/apps/apis/src/services/licensing.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/services/licensing.ts)

**Requirements (14):**

- [ ] **API-055** `P2`: The priced catalogue lives in Cerulea APIs as the one source: seven tiers, thirty- five add-ons and one pay-per-use action, in US dollars, as appendix C states. The three Dapps tiers recur monthly. The three Enterprise tiers and the Government tier are one-time charges.
- [ ] **API-056** `P2`: Checkout opens a hosted payment page through the live payments driver for a tier with its add-ons, refuses a tier outside the division, and records a one-time tier as one paid invoice with one line per item.
- [ ] **API-057** `P2`: The live payments driver collects subscriptions by invoice with thirty days to pay, records a settlement received outside the provider as paid out of band, and lists the active recurring prices of the account as the plans on offer.
- [ ] **API-058** `P2`: An inbound webhook route receives provider events, checks the signature against the raw body with a five minute tolerance, applies each event once and keeps the registered address working. The billing cycle also reads the event list and reconciles.
- [ ] **API-059** `P2`: Dunning reminds at one day overdue, warns at seven and suspends the licence at fourteen. Every notice is recorded.
- [ ] **API-060** `P2`: Cancel acts at the period end. Resume lifts a pending cancellation. Change tier applies proration and lists the add-ons kept and removed. Add-on quantity changes and removals apply to the next invoice.
- [ ] **API-061** `P2`: The customer record holds the billing name, the address and the tax identifiers of eight types. Every invoice carries a view address and a document address.
- [ ] **API-062** `P2`: Metered add-ons for transaction volume and request volume price overage from the tier limits of the catalogue.
- [ ] **NFR-007** `P1`: A tier holds its stated limits for validators, seats, projects, storage, transactions a month, audit retention, environments, departments and access keys, and an add- on raises each by its unit.
- [ ] **NFR-008** `P2`: Explorer serves search by hash and history by actor from an index before the public-access chain launches.
- [ ] **NFR-009** `P2`: The Enterprise tier carries a 99.9 percent service level. The 99.99 percent service level is an add-on of the Enterprise tier.
- [ ] **NFR-010** `P2`: A recovery time objective and a recovery point objective are stated per tier and published in the Deployment Manifest. Restoration is tested per release.
- [ ] **NFR-011** `P1`: Safety holds at every moment. Progress resumes once message delay settles under the bound.
- [ ] **NFR-012** `P1`: A deployment under a lapsed licence stays readable and exportable.

### Test file: [platform/apps/apis/src/apis.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/apis.test.ts)

- [ ] **API-055** `P2`: Verify in test: The priced catalogue lives in Cerulea APIs as the one source: seven tiers, thirty- five add-ons and one pay-per-use action, in US dollars, as appendix C states. The three Dapps tiers recur monthly. The three Enterprise tiers and the Government tier are one-time charges.
- [ ] **API-056** `P2`: Verify in test: Checkout opens a hosted payment page through the live payments driver for a tier with its add-ons, refuses a tier outside the division, and records a one-time tier as one paid invoice with one line per item.
- [ ] **API-057** `P2` *(tagged in test)*: Verify in test: The live payments driver collects subscriptions by invoice with thirty days to pay, records a settlement received outside the provider as paid out of band, and lists the active recurring prices of the account as the plans on offer.
- [ ] **API-058** `P2`: Verify in test: An inbound webhook route receives provider events, checks the signature against the raw body with a five minute tolerance, applies each event once and keeps the registered address working. The billing cycle also reads the event list and reconciles.
- [ ] **API-059** `P2` *(tagged in test)*: Verify in test: Dunning reminds at one day overdue, warns at seven and suspends the licence at fourteen. Every notice is recorded.
- [ ] **API-060** `P2`: Verify in test: Cancel acts at the period end. Resume lifts a pending cancellation. Change tier applies proration and lists the add-ons kept and removed. Add-on quantity changes and removals apply to the next invoice.
- [ ] **API-061** `P2` *(tagged in test)*: Verify in test: The customer record holds the billing name, the address and the tax identifiers of eight types. Every invoice carries a view address and a document address.
- [ ] **API-062** `P2`: Verify in test: Metered add-ons for transaction volume and request volume price overage from the tier limits of the catalogue.
- [ ] **NFR-007** `P1`: Verify in test: A tier holds its stated limits for validators, seats, projects, storage, transactions a month, audit retention, environments, departments and access keys, and an add- on raises each by its unit.
- [ ] **NFR-008** `P2`: Verify in test: Explorer serves search by hash and history by actor from an index before the public-access chain launches.
- [ ] **NFR-009** `P2`: Verify in test: The Enterprise tier carries a 99.9 percent service level. The 99.99 percent service level is an add-on of the Enterprise tier.
- [ ] **NFR-010** `P2`: Verify in test: A recovery time objective and a recovery point objective are stated per tier and published in the Deployment Manifest. Restoration is tested per release.
- [ ] **NFR-011** `P1`: Verify in test: Safety holds at every moment. Progress resumes once message delay settles under the bound.
- [ ] **NFR-012** `P1`: Verify in test: A deployment under a lapsed licence stays readable and exportable.

---

## [platform/apps/apis/src/drivers/payments.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/drivers/payments.ts)

**Requirements (8):**

- [ ] **API-063** `P2`: Each provisioning action key of the catalogue maps to a deployment change or a limit change that runs for real after payment. No action is marked done without the work.
- [ ] **API-064** `P1`: The local payments driver runs the whole billing path with an in-process ledger, issuing subscription records, invoices, dunning notices and signed events on the same schedule.
- [ ] **API-065** `P2`: The product setup script creates the 43 catalogue entries in the payment provider and prints the price identifiers to set.
- [ ] **API-066** `P1`: Every integration of the table above ships a live driver and a local driver behind one interface. Each carries three tests: the local driver satisfies the contract, the live driver satisfies the same contract against a recorded transcript, and live startup with a missing value fails naming the value.
- [ ] **API-067** `P1`: One verification command per integration reaches the live service, exercises the driver contract and prints pass or fail on its last line, naming the value to correct on failure, and gives up on a silent service after thirty seconds.
- [ ] **API-068** `P1`: The queue verification pings the store, places a job, claims it and marks it done. The custody verification opens the token, counts its keys and states the target level. The bridge verification reads the head block of every named target.
- [ ] **API-069** `P1`: The payments verification reads prices and events and creates nothing. The email verification completes the greeting, the upgrade, the authentication, the sender and the recipient and sends no message. The certificates verification issues one certificate for a verification name and revokes it.
- [ ] **API-070** `P1`: The domains verification attaches, reads, moves, lists and removes a verification name and a challenge record. The objects verification stores, reads, serves through a signed link, refuses an altered link and removes. The delivery verification writes an asset, serves it with the cache headers, answers a conditional request and purges.

### Test file: [platform/apps/apis/src/apis.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/apis.test.ts)

- [ ] **API-063** `P2` *(tagged in test)*: Verify in test: Each provisioning action key of the catalogue maps to a deployment change or a limit change that runs for real after payment. No action is marked done without the work.
- [ ] **API-064** `P1`: Verify in test: The local payments driver runs the whole billing path with an in-process ledger, issuing subscription records, invoices, dunning notices and signed events on the same schedule.
- [ ] **API-065** `P2` *(tagged in test)*: Verify in test: The product setup script creates the 43 catalogue entries in the payment provider and prints the price identifiers to set.
- [ ] **API-066** `P1` *(tagged in test)*: Verify in test: Every integration of the table above ships a live driver and a local driver behind one interface. Each carries three tests: the local driver satisfies the contract, the live driver satisfies the same contract against a recorded transcript, and live startup with a missing value fails naming the value.
- [ ] **API-067** `P1`: Verify in test: One verification command per integration reaches the live service, exercises the driver contract and prints pass or fail on its last line, naming the value to correct on failure, and gives up on a silent service after thirty seconds.
- [ ] **API-068** `P1`: Verify in test: The queue verification pings the store, places a job, claims it and marks it done. The custody verification opens the token, counts its keys and states the target level. The bridge verification reads the head block of every named target.
- [ ] **API-069** `P1`: Verify in test: The payments verification reads prices and events and creates nothing. The email verification completes the greeting, the upgrade, the authentication, the sender and the recipient and sends no message. The certificates verification issues one certificate for a verification name and revokes it.
- [ ] **API-070** `P1`: Verify in test: The domains verification attaches, reads, moves, lists and removes a verification name and a challenge record. The objects verification stores, reads, serves through a signed link, refuses an altered link and removes. The delivery verification writes an asset, serves it with the cache headers, answers a conditional request and purges.

---

## [platform/apps/apis/src/drivers/integrations.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/drivers/integrations.ts)

**Requirements (8):**

- [ ] **API-071** `P1`: The chain verification starts a private node, makes the twelve platform writes as signed transactions, rebuilds and matches the extrinsics root of each and reads each back.
- [ ] **API-072** `P1`: Live startup also reads the token secret, the key encryption key, the chain socket address, the notification values, the recipe gateway values, the volume cipher, the chain storage directory, the backup target, the egress allow list, the residency value, the trusted proxies and the allowed origins, and stops on any absent value.
- [ ] **API-073** `P1`: Every outbound address the service reaches sits in the egress allow list. Webhook and recipe delivery resolves the host and refuses loopback in live mode, private ranges, the carrier range, the link local range, multicast, mapped addresses and an address carrying a user name. Delivery follows no redirect.
- [ ] **API-074** `P1`: The recipe gateway offers prebuilt connections to common enterprise systems, selected as outcomes. Every recipe run is recorded per connection and scoped to its deployment.
- [ ] **API-075** `P1`: A resource interface exists over every collection with filtering, pagination and sorting derived from the declared indexes.
- [ ] **API-076** `P1`: A graph query interface exists over the same model with the schema published.
- [ ] **API-077** `P1`: One endpoint exists per Blueprint action, with parameters and responses typed from the action definition.
- [ ] **API-078** `P1`: Signed webhooks deliver every event type with a retry policy, a delivery log and replay. A delivery that fails retries and appears in the log.

### Test file: [platform/apps/apis/src/apis.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/apis.test.ts)

- [ ] **API-071** `P1`: Verify in test: The chain verification starts a private node, makes the twelve platform writes as signed transactions, rebuilds and matches the extrinsics root of each and reads each back.
- [ ] **API-072** `P1`: Verify in test: Live startup also reads the token secret, the key encryption key, the chain socket address, the notification values, the recipe gateway values, the volume cipher, the chain storage directory, the backup target, the egress allow list, the residency value, the trusted proxies and the allowed origins, and stops on any absent value.
- [ ] **API-073** `P1`: Verify in test: Every outbound address the service reaches sits in the egress allow list. Webhook and recipe delivery resolves the host and refuses loopback in live mode, private ranges, the carrier range, the link local range, multicast, mapped addresses and an address carrying a user name. Delivery follows no redirect.
- [ ] **API-074** `P1`: Verify in test: The recipe gateway offers prebuilt connections to common enterprise systems, selected as outcomes. Every recipe run is recorded per connection and scoped to its deployment.
- [ ] **API-075** `P1`: Verify in test: A resource interface exists over every collection with filtering, pagination and sorting derived from the declared indexes.
- [ ] **API-076** `P1`: Verify in test: A graph query interface exists over the same model with the schema published.
- [ ] **API-077** `P1`: Verify in test: One endpoint exists per Blueprint action, with parameters and responses typed from the action definition.
- [ ] **API-078** `P1`: Verify in test: Signed webhooks deliver every event type with a retry policy, a delivery log and replay. A delivery that fails retries and appears in the log.

---

## [platform/apps/apis/src/security/surface-auth.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/security/surface-auth.ts)

**Requirements (8):**

- [ ] **API-079** `P1`: A real-time channel carries record changes and workflow transitions, filtered by the permissions of the subscriber.
- [ ] **API-080** `P1`: Every record exposes its inclusion proof and a verification endpoint. Verification reads the block the proof names and holds the proof root to the state root the chain recorded for that block. A made up proof is refused.
- [ ] **API-081** `P1`: A machine-readable interface description is published with the deployment and always matches the live Blueprint, including after a migration.
- [ ] **API-082** `P1`: Access keys carry scopes, rotation, expiry and per-key rate limits, managed through Dashboard. A revoked key is rejected at once. The console page and the stream accept the key as a query value, and every other route refuses it there.
- [ ] **API-083** `P1`: An in-browser console builds requests against the live deployment with saved requests and worked examples.
- [ ] **API-084** `P1`: Every surface route resolves permission through the permission module before touching state and scopes every identifier to the deployment or workspace of the caller.
- [ ] **API-085** `P1`: The generated surface and the public Explorer window answer any origin without the credential flag. Every other route answers a named origin alone.
- [ ] **API-086** `P1`: The engine generates list, detail, create, edit and approval screens per section 3.3.9, renders a server-rendered application responsive across phone, tablet and desktop, and binds the role to the signed-in identity rather than to an address value.

### Test file: [platform/apps/apis/src/routes-coverage.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/routes-coverage.test.ts)

- [ ] **API-079** `P1`: Verify in test: A real-time channel carries record changes and workflow transitions, filtered by the permissions of the subscriber.
- [ ] **API-080** `P1`: Verify in test: Every record exposes its inclusion proof and a verification endpoint. Verification reads the block the proof names and holds the proof root to the state root the chain recorded for that block. A made up proof is refused.
- [ ] **API-081** `P1`: Verify in test: A machine-readable interface description is published with the deployment and always matches the live Blueprint, including after a migration.
- [ ] **API-082** `P1`: Verify in test: Access keys carry scopes, rotation, expiry and per-key rate limits, managed through Dashboard. A revoked key is rejected at once. The console page and the stream accept the key as a query value, and every other route refuses it there.
- [ ] **API-083** `P1`: Verify in test: An in-browser console builds requests against the live deployment with saved requests and worked examples.
- [ ] **API-084** `P1`: Verify in test: Every surface route resolves permission through the permission module before touching state and scopes every identifier to the deployment or workspace of the caller.
- [ ] **API-085** `P1`: Verify in test: The generated surface and the public Explorer window answer any origin without the credential flag. Every other route answers a named origin alone.
- [ ] **API-086** `P1`: Verify in test: The engine generates list, detail, create, edit and approval screens per section 3.3.9, renders a server-rendered application responsive across phone, tablet and desktop, and binds the role to the signed-in identity rather than to an address value.

---

## [platform/apps/apis/src/services/app-engine.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/services/app-engine.ts)

**Requirements (6):**

- [ ] **API-087** `P1`: The component set covers layout: page, section, grid, stack, split, tabs, accordion, modal and drawer. Data: table, list, card grid, detail panel, chart, timeline, map, calendar and kanban. Input: one per field type including sum types, plus file upload, signature capture, camera and barcode scan. Chain: proof viewer, audit trail, transaction status, verification badge and history diff. Chrome: navigation, header, search, notifications, profile and language switch. Feedback: empty, loading, error, confirmation and toast.
- [ ] **API-088** `P1`: Every component renders and is placed by the generator where the model calls for it. The chart draws the chart types the data needs. The map draws tiles. The calendar draws a month.
- [ ] **API-089** `P1`: Theme tokens, breakpoint overrides and visibility rules authored in Studio are read from the Blueprint and applied at render.
- [ ] **API-090** `P1`: Field screens capture records without connectivity through an offline worker and an outbox, and synchronise when a connection returns. Conflict resolution follows the rules declared in the Blueprint.
- [ ] **API-091** `P1`: Every string is extracted and a translation file is generated beside the application. A layout survives a translation three times the English length.
- [ ] **API-092** `P1`: The accessibility gate runs on the server in the deploy path, and a failing application never publishes.

### Test file: [platform/apps/apis/src/routes-coverage.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/routes-coverage.test.ts)

- [ ] **API-087** `P1`: Verify in test: The component set covers layout: page, section, grid, stack, split, tabs, accordion, modal and drawer. Data: table, list, card grid, detail panel, chart, timeline, map, calendar and kanban. Input: one per field type including sum types, plus file upload, signature capture, camera and barcode scan. Chain: proof viewer, audit trail, transaction status, verification badge and history diff. Chrome: navigation, header, search, notifications, profile and language switch. Feedback: empty, loading, error, confirmation and toast.
- [ ] **API-088** `P1`: Verify in test: Every component renders and is placed by the generator where the model calls for it. The chart draws the chart types the data needs. The map draws tiles. The calendar draws a month.
- [ ] **API-089** `P1`: Verify in test: Theme tokens, breakpoint overrides and visibility rules authored in Studio are read from the Blueprint and applied at render.
- [ ] **API-090** `P1`: Verify in test: Field screens capture records without connectivity through an offline worker and an outbox, and synchronise when a connection returns. Conflict resolution follows the rules declared in the Blueprint.
- [ ] **API-091** `P1`: Verify in test: Every string is extracted and a translation file is generated beside the application. A layout survives a translation three times the English length.
- [ ] **API-092** `P1`: Verify in test: The accessibility gate runs on the server in the deploy path, and a failing application never publishes.

---

## [platform/apps/apis/src/services/telemetry.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/services/telemetry.ts)

**Requirements (6):**

- [ ] **API-093** `P1`: The application is delivered on a custom domain with a certificate through the content delivery layer, with assets written to the origin and purged on change.
- [ ] **API-094** `P1`: Every generated screen carries a rendering test and a permission test.
- [ ] **API-095** `P1`: Telemetry collects health samples per deployment, evaluates alert rules, raises alerts and aggregates logs. The platform log and the platform health routes ask for a Cerulea operator holding the platform health capability. A diagnostics bundle keeps the log lines of its own deployment alone.
- [ ] **API-096** `P1`: Operator routes serve the administration screens: summary, accounts, workspaces, projects, security, deployments, billing, support and limits. Every operator read excludes customer record content.
- [ ] **API-097** `P1`: The knowledge index holds the platform corpus shared across accounts and project content partitioned per project with no path between partitions. Retrieval reads the account and the project of the request alone.
- [ ] **API-098** `P1`: The intelligence service assembles context from the four feeds, calls the serving control, validates every patch against the Blueprint schema before presentation, applies or discards patches, writes checkpoints and records every turn, prompt, artefact and operation per project.

### Test file: [platform/apps/apis/src/routes-coverage.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/routes-coverage.test.ts)

- [ ] **API-093** `P1`: Verify in test: The application is delivered on a custom domain with a certificate through the content delivery layer, with assets written to the origin and purged on change.
- [ ] **API-094** `P1`: Verify in test: Every generated screen carries a rendering test and a permission test.
- [ ] **API-095** `P1`: Verify in test: Telemetry collects health samples per deployment, evaluates alert rules, raises alerts and aggregates logs. The platform log and the platform health routes ask for a Cerulea operator holding the platform health capability. A diagnostics bundle keeps the log lines of its own deployment alone.
- [ ] **API-096** `P1`: Verify in test: Operator routes serve the administration screens: summary, accounts, workspaces, projects, security, deployments, billing, support and limits. Every operator read excludes customer record content.
- [ ] **API-097** `P1`: Verify in test: The knowledge index holds the platform corpus shared across accounts and project content partitioned per project with no path between partitions. Retrieval reads the account and the project of the request alone.
- [ ] **API-098** `P1`: Verify in test: The intelligence service assembles context from the four feeds, calls the serving control, validates every patch against the Blueprint schema before presentation, applies or discards patches, writes checkpoints and records every turn, prompt, artefact and operation per project.

---

## [platform/apps/apis/src/services/intelligence.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/services/intelligence.ts)

**Requirements (22):**

- [ ] **INT-001** `P1`: Cerulea takes an open-weight base under a permissive licence, runs continued pretraining on the Cerulea corpus and instruction-tunes on Studio interactions. Cerulea holds the resulting weights and serves them on Cerulea hardware. Nothing leaves the deployment.
- [ ] **INT-002** `P1`: The corpus holds the module definitions, the 351 use cases across 83 industries, the platform documentation, the Blueprint schema with worked examples, the domain material and the production Studio knowledge text, cleaned, deduplicated and formatted before any training run.
- [ ] **INT-003** `P1`: Local development serves an 8 billion parameter model at 4-bit, roughly 5 GB resident, enough to develop and test every feature end to end. Deployment serves a 30 billion parameter mixture-of-experts model at 4-bit on a host with 48 GB or more.
- [ ] **INT-004** `P1`: One serving process exposes a local completion interface. Cerulea APIs is the only caller. No outside model receives customer project data.
- [ ] **INT-005** `P1`: The serving control starts the serving hosts when a question arrives and stops them after a quiet period. The first question waits while the hosts start and then answers. The chat model and the embedding model start and stop together. A host the control holds no command for serves attached and is never stopped by the control.
- [ ] **INT-011** `P1`: One context gateway serves every plane. Every request carries an account identifier and a project identifier, and retrieval reads only that account and that project.
- [ ] **INT-012** `P1`: The retrieval index holds public documentation shared across accounts and project content partitioned per project with no path between partitions. A request for one project never retrieves content from another.
- [ ] **INT-013** `P1`: Every action is a patch to the Blueprint. A malformed patch fails type validation before a person sees it.
- [ ] **INT-014** `P1`: Cerulea AI replies with typed cards: diff, form, choice, preview, data, progress and artefact. The model emits the structure and never markup.
- [ ] **INT-015** `P1`: Three permission tiers apply. Read only runs automatically. Change presents a diff card with apply and discard. Elevated covers deployment, permission changes, identity and governance changes, validator changes and deletions, presents a summary review and waits for an explicit confirmation. Cerulea settles the tier from the operations rather than from the claim the model makes.
- [ ] **INT-016** `P1`: Applying a patch writes an immutable content-addressed checkpoint holding the full Blueprint state, the patch, the conversation turn and the time. The project carries a visible timeline. Any checkpoint restores in one action and the restore is itself a checkpoint.
- [ ] **INT-017** `P1`: A single change reverts independently where later changes are unaffected. Cerulea detects dependent changes and names them before proceeding.
- [ ] **INT-018** `P1`: A change to a running chain becomes a governance proposal. Reversal there is a compensating change under the same process. Cerulea AI states this distinction at the moment of the request.
- [ ] **INT-019** `P1`: Every checkpoint records whether a person or Cerulea AI authored the change. Every query, reply and applied patch is recorded per project.
- [ ] **INT-020** `P1`: The Describe it proposal and the intent reconciliation of the manifest run through Cerulea Intelligence with the catalogue as context.
- [ ] **INT-021** `P2`: Anomaly detection scores transaction patterns continuously against the own history of each deployment and raises an alert into telemetry.
- [ ] **INT-022** `P2`: Validator health prediction feeds the Admission Engine with a predicted failure before the validator fails.
- [ ] **INT-023** `P2`: Governance analysis assesses the impact of a proposal before a vote and presents it as a data card.
- [ ] **INT-024** `P2`: Capacity forecasting predicts load and drives validator and storage recommendations.
- [ ] **INT-025** `P2`: Security review runs static and behavioural analysis of a deployed Blueprint and reports findings with fixes.
- [ ] **INT-026** `P1`: Enterprise and Government deployments run the model inside the customer boundary with the residency lock applied. The private Cerulea AI add-on serves inside that boundary.
- [ ] **INT-027** `P1`: Every query, every reply, every prompt sent to the model and every applied patch is recorded per project in the intelligence audit.

### Test file: [platform/apps/apis/src/routes-coverage.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/routes-coverage.test.ts)

- [ ] **INT-001** `P1`: Verify in test: Cerulea takes an open-weight base under a permissive licence, runs continued pretraining on the Cerulea corpus and instruction-tunes on Studio interactions. Cerulea holds the resulting weights and serves them on Cerulea hardware. Nothing leaves the deployment.
- [ ] **INT-002** `P1`: Verify in test: The corpus holds the module definitions, the 351 use cases across 83 industries, the platform documentation, the Blueprint schema with worked examples, the domain material and the production Studio knowledge text, cleaned, deduplicated and formatted before any training run.
- [ ] **INT-003** `P1`: Verify in test: Local development serves an 8 billion parameter model at 4-bit, roughly 5 GB resident, enough to develop and test every feature end to end. Deployment serves a 30 billion parameter mixture-of-experts model at 4-bit on a host with 48 GB or more.
- [ ] **INT-004** `P1`: Verify in test: One serving process exposes a local completion interface. Cerulea APIs is the only caller. No outside model receives customer project data.
- [ ] **INT-005** `P1`: Verify in test: The serving control starts the serving hosts when a question arrives and stops them after a quiet period. The first question waits while the hosts start and then answers. The chat model and the embedding model start and stop together. A host the control holds no command for serves attached and is never stopped by the control.
- [ ] **INT-011** `P1`: Verify in test: One context gateway serves every plane. Every request carries an account identifier and a project identifier, and retrieval reads only that account and that project.
- [ ] **INT-012** `P1`: Verify in test: The retrieval index holds public documentation shared across accounts and project content partitioned per project with no path between partitions. A request for one project never retrieves content from another.
- [ ] **INT-013** `P1`: Verify in test: Every action is a patch to the Blueprint. A malformed patch fails type validation before a person sees it.
- [ ] **INT-014** `P1`: Verify in test: Cerulea AI replies with typed cards: diff, form, choice, preview, data, progress and artefact. The model emits the structure and never markup.
- [ ] **INT-015** `P1`: Verify in test: Three permission tiers apply. Read only runs automatically. Change presents a diff card with apply and discard. Elevated covers deployment, permission changes, identity and governance changes, validator changes and deletions, presents a summary review and waits for an explicit confirmation. Cerulea settles the tier from the operations rather than from the claim the model makes.
- [ ] **INT-016** `P1`: Verify in test: Applying a patch writes an immutable content-addressed checkpoint holding the full Blueprint state, the patch, the conversation turn and the time. The project carries a visible timeline. Any checkpoint restores in one action and the restore is itself a checkpoint.
- [ ] **INT-017** `P1`: Verify in test: A single change reverts independently where later changes are unaffected. Cerulea detects dependent changes and names them before proceeding.
- [ ] **INT-018** `P1`: Verify in test: A change to a running chain becomes a governance proposal. Reversal there is a compensating change under the same process. Cerulea AI states this distinction at the moment of the request.
- [ ] **INT-019** `P1`: Verify in test: Every checkpoint records whether a person or Cerulea AI authored the change. Every query, reply and applied patch is recorded per project.
- [ ] **INT-020** `P1`: Verify in test: The Describe it proposal and the intent reconciliation of the manifest run through Cerulea Intelligence with the catalogue as context.
- [ ] **INT-021** `P2`: Verify in test: Anomaly detection scores transaction patterns continuously against the own history of each deployment and raises an alert into telemetry.
- [ ] **INT-022** `P2`: Verify in test: Validator health prediction feeds the Admission Engine with a predicted failure before the validator fails.
- [ ] **INT-023** `P2`: Verify in test: Governance analysis assesses the impact of a proposal before a vote and presents it as a data card.
- [ ] **INT-024** `P2`: Verify in test: Capacity forecasting predicts load and drives validator and storage recommendations.
- [ ] **INT-025** `P2`: Verify in test: Security review runs static and behavioural analysis of a deployed Blueprint and reports findings with fixes.
- [ ] **INT-026** `P1`: Verify in test: Enterprise and Government deployments run the model inside the customer boundary with the residency lock applied. The private Cerulea AI add-on serves inside that boundary.
- [ ] **INT-027** `P1`: Verify in test: Every query, every reply, every prompt sent to the model and every applied patch is recorded per project in the intelligence audit.

---

## [platform/apps/apis/src/services/knowledge-index.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/services/knowledge-index.ts)

**Requirements (5):**

- [ ] **INT-006** `P1`: A serving host is local, a process on the machine, or live, a cloud deployment scaled between one copy and none. The cost posture holds the hosts stopped while nobody asks.
- [ ] **INT-007** `P1`: Every plan holds a monthly allowance of model answers: Public Dapps 200, Private Dapps 300, Private Dapps Pro 1,500, SME 1,000, Growth 3,000, Enterprise 10,000, Government 10,000. Answers from code and from the answer cache cost no model call. Once the allowance is spent Cerulea says so, names the renewal date and keeps answering what code and the cache hold.
- [ ] **INT-008** `P1`: Cerulea Intelligence and Rust builds never run at the same time on the build machine. The start script enforces this.
- [ ] **INT-009** `P1`: A release gate runs the 29 benchmark questions against the serving model and records the answers before a model moves to deployment.
- [ ] **INT-010** `P1`: Context comes from four feeds. Architecture knowledge retrieved on demand. The live Blueprint, typed and complete. Interface state with the current screen, selection, validation faults and recent actions. Chain state from live queries for a running project.

### Test file: [platform/apps/apis/src/routes-coverage.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/routes-coverage.test.ts)

- [ ] **INT-006** `P1`: Verify in test: A serving host is local, a process on the machine, or live, a cloud deployment scaled between one copy and none. The cost posture holds the hosts stopped while nobody asks.
- [ ] **INT-007** `P1`: Verify in test: Every plan holds a monthly allowance of model answers: Public Dapps 200, Private Dapps 300, Private Dapps Pro 1,500, SME 1,000, Growth 3,000, Enterprise 10,000, Government 10,000. Answers from code and from the answer cache cost no model call. Once the allowance is spent Cerulea says so, names the renewal date and keeps answering what code and the cache hold.
- [ ] **INT-008** `P1`: Verify in test: Cerulea Intelligence and Rust builds never run at the same time on the build machine. The start script enforces this.
- [ ] **INT-009** `P1`: Verify in test: A release gate runs the 29 benchmark questions against the serving model and records the answers before a model moves to deployment.
- [ ] **INT-010** `P1`: Verify in test: Context comes from four feeds. Architecture knowledge retrieved on demand. The live Blueprint, typed and complete. Interface state with the current screen, selection, validation faults and recent actions. Chain state from live queries for a running project.

---

## [platform/apps/apis/src/services/privacy-governance.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/services/privacy-governance.ts)

**Requirements (8):**

- [ ] **GOV-001** `P1`: Every collection carrying personal data records the consent basis per subject with time and scope.
- [ ] **GOV-002** `P1`: Each collection declares its purpose. A read outside the declared purpose is denied and appears in the audit log.
- [ ] **GOV-003** `P1`: Each collection declares its retention period. Expiry triggers the declared action at the correct block with no person acting, and every run is recorded.
- [ ] **GOV-004** `P1`: A subject erasure request removes personal data while preserving the audit record through a commitment that carries no personal content.
- [ ] **GOV-005** `P1`: A subject export produces every record about that subject in a structured form.
- [ ] **GOV-006** `P1`: Storage and processing are pinned to the declared jurisdiction. The residency value is checked at start, enforced at every deployment stage and recorded in the Deployment Manifest Security group.
- [ ] **GOV-007** `P1`: Detection, assessment and notification procedures for a breach are defined with timelines and drilled on the schedule the incident response procedure names.
- [ ] **GOV-008** `P2`: A Government deployment installs from an air-gapped package that carries every dependency and needs no outbound network access. The package builder is part of the deployment service.

### Test file: [platform/apps/apis/src/routes-coverage.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/routes-coverage.test.ts)

- [ ] **GOV-001** `P1`: Verify in test: Every collection carrying personal data records the consent basis per subject with time and scope.
- [ ] **GOV-002** `P1`: Verify in test: Each collection declares its purpose. A read outside the declared purpose is denied and appears in the audit log.
- [ ] **GOV-003** `P1`: Verify in test: Each collection declares its retention period. Expiry triggers the declared action at the correct block with no person acting, and every run is recorded.
- [ ] **GOV-004** `P1`: Verify in test: A subject erasure request removes personal data while preserving the audit record through a commitment that carries no personal content.
- [ ] **GOV-005** `P1`: Verify in test: A subject export produces every record about that subject in a structured form.
- [ ] **GOV-006** `P1`: Verify in test: Storage and processing are pinned to the declared jurisdiction. The residency value is checked at start, enforced at every deployment stage and recorded in the Deployment Manifest Security group.
- [ ] **GOV-007** `P1`: Verify in test: Detection, assessment and notification procedures for a breach are defined with timelines and drilled on the schedule the incident response procedure names.
- [ ] **GOV-008** `P2`: Verify in test: A Government deployment installs from an air-gapped package that carries every dependency and needs no outbound network access. The package builder is part of the deployment service.

---

## [platform/apps/apis/src/services/government-catalog.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/services/government-catalog.ts)

**Requirements (6):**

- [ ] **GOV-009** `P1`: Multi-organisation governance is standard for Government. Every structural change requires agreement across the named organisations, and the names and the class thresholds are written into the Blueprint Governance section from the posture.
- [ ] **GOV-010** `P1`: Government retention defaults to 3,650 days, with ten years on grievance records and thirty years on legal audit entries and certificates where the posture says so. The default reaches the Blueprint and the manifest states it.
- [ ] **GOV-011** `P1`: The Government set covers procurement, land administration, public health records, welfare delivery, licensing, permits, grants and inter-department transfer through the 13 Government templates and the 10 Government modules, each template with its posture: the air gap statement, the residency lock, the retention spans per collection, the named organisations with the four class thresholds and the plain answers the Template level reads.
- [ ] **GOV-012** `P1`: The procurement template carries the procurement rules of the CBC-PRAMAAN record as Blueprint actions, rules and collections, with the ministry rule data, the auditor role as a credentialed role and the traffic generator as its acceptance suite.
- [ ] **GOV-013** `P2`: The Government tier grants sovereign deployment, sovereign backup, citizen identity verification, the transparency portal, the public records registry, grievance handling, multi-department access, legal-grade audit and the Government modules. The add-ons of appendix C raise departments, seats, storage, validators, transparency nodes, connectors, retention, identity verification volume, electronic signature and regulatory reporting.
- [ ] **GOV-014** `P1`: Government is private chain only. The Government track never leaks to a decentralised application track through any door.

### Test file: [platform/apps/apis/src/dcf-solver.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/dcf-solver.test.ts)

- [ ] **GOV-009** `P1`: Verify in test: Multi-organisation governance is standard for Government. Every structural change requires agreement across the named organisations, and the names and the class thresholds are written into the Blueprint Governance section from the posture.
- [ ] **GOV-010** `P1`: Verify in test: Government retention defaults to 3,650 days, with ten years on grievance records and thirty years on legal audit entries and certificates where the posture says so. The default reaches the Blueprint and the manifest states it.
- [ ] **GOV-011** `P1`: Verify in test: The Government set covers procurement, land administration, public health records, welfare delivery, licensing, permits, grants and inter-department transfer through the 13 Government templates and the 10 Government modules, each template with its posture: the air gap statement, the residency lock, the retention spans per collection, the named organisations with the four class thresholds and the plain answers the Template level reads.
- [ ] **GOV-012** `P1`: Verify in test: The procurement template carries the procurement rules of the CBC-PRAMAAN record as Blueprint actions, rules and collections, with the ministry rule data, the auditor role as a credentialed role and the traffic generator as its acceptance suite.
- [ ] **GOV-013** `P2`: Verify in test: The Government tier grants sovereign deployment, sovereign backup, citizen identity verification, the transparency portal, the public records registry, grievance handling, multi-department access, legal-grade audit and the Government modules. The add-ons of appendix C raise departments, seats, storage, validators, transparency nodes, connectors, retention, identity verification volume, electronic signature and regulatory reporting.
- [ ] **GOV-014** `P1`: Verify in test: Government is private chain only. The Government track never leaks to a decentralised application track through any door.

---

## [platform/apps/apis/src/services/migration.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/services/migration.ts)

**Requirements (17):**

- [ ] **MIG-001** `P1`: The synthetic export writes an export in the seventeen table production shape from the production seed scripts, the owner account with its profile and workspace and the two subscriptions that opened the Enterprise and Government divisions, with an option that adds one row for every other path of the import.
- [ ] **MIG-002** `P1`: The production import reads a JSON document, a directory of table files or a plain format database dump, applies the Cerulea migrations and writes the seventeen tables into Cerulea APIs storage through the same storage and routes the running service uses.
- [ ] **MIG-003** `P1`: Users and profiles become accounts in the pending second factor state with the production verifier kept. The first sign in runs enrolment and activation. The shared test account stays behind.
- [ ] **MIG-004** `P1`: Profiles carry display name, avatar, company and role into the account fields.
- [ ] **MIG-005** `P1`: A production workspace splits by the division of its projects. The first division keeps the production name and every other division gains a workspace named after it, so a project never sits in a workspace of another division.
- [ ] **MIG-006** `P1`: A project becomes a project row, Blueprint version 1 and a build state. The division comes from the project type and the Government template prefix. Documents the typed Blueprint cannot hold yet sit in the build state drafts under named keys, with credentials withheld.
- [ ] **MIG-007** `P1`: Drafts fold into the Blueprint Integrations section or the build state. Snapshots become checkpoints with their state written as a Blueprint version first. Threads keep their messages in creation order with the workspace of the project.
- [ ] **MIG-008** `P1`: Subscriptions and add-ons keep their division, tier, flags and cancel at period end. One-time purchases become paid invoices with one line each. Audit logs join the audit trail.
- [ ] **MIG-009** `P1`: Production access keys are never carried. The import issues fresh secrets into a file in its run folder. Recovery tokens are not migrated since they expire within an hour.
- [ ] **MIG-010** `P1`: The provisioning log, the generated contract rows and the plan selection rows land as archive files with no live target.
- [ ] **MIG-011** `P1`: A dry run reads and converts everything and writes nothing. A second run of the same export changes nothing. A report sits under the local root per run.
- [ ] **MIG-012** `P1`: The seed step creates AgroTrace, AquaTrace and CBC-PRAMAAN through the Studio routes under the owner account from their seed specifications: AgroTrace with 58 modules, 66 entities and 48 flows on the Enterprise supply chain template, AquaTrace with 55 modules, 74 entities and 52 flows on the same template, and CBC-PRAMAAN with 63 modules, 63 entities and 69 flows on the Government procurement template. A second run finds each project by its slug and saves it in place with no new version when unchanged.
- [ ] **MIG-013** `P1`: The legacy AgroTrace Mango Module joins only on request. The fixed passwords of the production seeds are never carried. Seeded integration values are labelled local values rather than key-shaped strings.
- [ ] **MIG-014** `P2`: The 43 products and prices of the production payment account and every live customer and subscription are re-pointed at the catalogue in Cerulea APIs, and the registered webhook address keeps working through the inbound route.
- [ ] **MIG-015** `P1`: The catalogue content moves as content: 275 modules with distinct ids, 128 templates with their division, 45 integration providers, 26 glossary entries, 29 benchmark questions and the Studio knowledge text, each passing the term check and the writing rules.
- [ ] **MIG-016** `P1`: The seven repeated module ids of production resolve to distinct ids, with the Dapps oracle kept under its own id and every reference repointed.
- [ ] **MIG-017** `P1`: The division cookie, the profile fields and the subscription division carry through migration without silent loss.

### Test file: [platform/apps/apis/src/apis.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/apis.test.ts)

- [ ] **MIG-001** `P1` *(tagged in test)*: Verify in test: The synthetic export writes an export in the seventeen table production shape from the production seed scripts, the owner account with its profile and workspace and the two subscriptions that opened the Enterprise and Government divisions, with an option that adds one row for every other path of the import.
- [ ] **MIG-002** `P1`: Verify in test: The production import reads a JSON document, a directory of table files or a plain format database dump, applies the Cerulea migrations and writes the seventeen tables into Cerulea APIs storage through the same storage and routes the running service uses.
- [ ] **MIG-003** `P1`: Verify in test: Users and profiles become accounts in the pending second factor state with the production verifier kept. The first sign in runs enrolment and activation. The shared test account stays behind.
- [ ] **MIG-004** `P1`: Verify in test: Profiles carry display name, avatar, company and role into the account fields.
- [ ] **MIG-005** `P1`: Verify in test: A production workspace splits by the division of its projects. The first division keeps the production name and every other division gains a workspace named after it, so a project never sits in a workspace of another division.
- [ ] **MIG-006** `P1`: Verify in test: A project becomes a project row, Blueprint version 1 and a build state. The division comes from the project type and the Government template prefix. Documents the typed Blueprint cannot hold yet sit in the build state drafts under named keys, with credentials withheld.
- [ ] **MIG-007** `P1`: Verify in test: Drafts fold into the Blueprint Integrations section or the build state. Snapshots become checkpoints with their state written as a Blueprint version first. Threads keep their messages in creation order with the workspace of the project.
- [ ] **MIG-008** `P1`: Verify in test: Subscriptions and add-ons keep their division, tier, flags and cancel at period end. One-time purchases become paid invoices with one line each. Audit logs join the audit trail.
- [ ] **MIG-009** `P1`: Verify in test: Production access keys are never carried. The import issues fresh secrets into a file in its run folder. Recovery tokens are not migrated since they expire within an hour.
- [ ] **MIG-010** `P1`: Verify in test: The provisioning log, the generated contract rows and the plan selection rows land as archive files with no live target.
- [ ] **MIG-011** `P1`: Verify in test: A dry run reads and converts everything and writes nothing. A second run of the same export changes nothing. A report sits under the local root per run.
- [ ] **MIG-012** `P1` *(tagged in test)*: Verify in test: The seed step creates AgroTrace, AquaTrace and CBC-PRAMAAN through the Studio routes under the owner account from their seed specifications: AgroTrace with 58 modules, 66 entities and 48 flows on the Enterprise supply chain template, AquaTrace with 55 modules, 74 entities and 52 flows on the same template, and CBC-PRAMAAN with 63 modules, 63 entities and 69 flows on the Government procurement template. A second run finds each project by its slug and saves it in place with no new version when unchanged.
- [ ] **MIG-013** `P1` *(tagged in test)*: Verify in test: The legacy AgroTrace Mango Module joins only on request. The fixed passwords of the production seeds are never carried. Seeded integration values are labelled local values rather than key-shaped strings.
- [ ] **MIG-014** `P2` *(tagged in test)*: Verify in test: The 43 products and prices of the production payment account and every live customer and subscription are re-pointed at the catalogue in Cerulea APIs, and the registered webhook address keeps working through the inbound route.
- [ ] **MIG-015** `P1`: Verify in test: The catalogue content moves as content: 275 modules with distinct ids, 128 templates with their division, 45 integration providers, 26 glossary entries, 29 benchmark questions and the Studio knowledge text, each passing the term check and the writing rules.
- [ ] **MIG-016** `P1`: Verify in test: The seven repeated module ids of production resolve to distinct ids, with the Dapps oracle kept under its own id and every reference repointed.
- [ ] **MIG-017** `P1` *(tagged in test)*: Verify in test: The division cookie, the profile fields and the subscription division carry through migration without silent loss.

---

## [platform/apps/apis/src/services/ops-recovery.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/services/ops-recovery.ts)

**Requirements (8):**

- [ ] **OPS-002** `P1`: Several tenants coexist on one machine with separate data directories, separate database schemas and separate process boundaries.
- [ ] **OPS-007** `P1`: Scheduled snapshots of chain state, history and the platform database are encrypted at rest. Restoration is tested as part of the release process: a snapshot starts a fresh instance, carries the keys across, restores the platform rows and the chain state, and a record reads back with its proof while block production continues.
- [ ] **OPS-008** `P2`: A recovery time objective and a recovery point objective are stated per tier and published in the Deployment Manifest.
- [ ] **OPS-009** `P1`: A customer runs a full exit export of data, history, Blueprint and generated application files without assistance. Every file carries the digest the index names. A fresh instance started from the export alone reads the same records with their proofs and produces blocks. The exit export is free of charge. A routine chain data export on a private Dapps tier carries the pay-per-use charge.
- [ ] **OPS-010** `P1`: A lapsed licence stops block production and leaves every record readable and exportable. A suspended deployment reads back with inclusion proofs and exports its audit log with reasons.
- [ ] **OPS-011** `P2`: A platform version transition runs against a populated deployment per release, and a downgrade reverses it.
- [ ] **OPS-012** `P1`: Every validator container runs under a memory cap of 1,200 MB with the routes of its network restored at every restart, and the operator watches validator memory and the volumes as the chain grows.
- [ ] **OPS-013** `P1`: Every operator-visible failure names the value or the step to correct. Every figure the operator reads on a Dashboard or an operator screen is a measured figure.

### Test file: [platform/apps/apis/src/routes-coverage.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/apis/src/routes-coverage.test.ts)

- [ ] **OPS-002** `P1`: Verify in test: Several tenants coexist on one machine with separate data directories, separate database schemas and separate process boundaries.
- [ ] **OPS-007** `P1`: Verify in test: Scheduled snapshots of chain state, history and the platform database are encrypted at rest. Restoration is tested as part of the release process: a snapshot starts a fresh instance, carries the keys across, restores the platform rows and the chain state, and a record reads back with its proof while block production continues.
- [ ] **OPS-008** `P2`: Verify in test: A recovery time objective and a recovery point objective are stated per tier and published in the Deployment Manifest.
- [ ] **OPS-009** `P1`: Verify in test: A customer runs a full exit export of data, history, Blueprint and generated application files without assistance. Every file carries the digest the index names. A fresh instance started from the export alone reads the same records with their proofs and produces blocks. The exit export is free of charge. A routine chain data export on a private Dapps tier carries the pay-per-use charge.
- [ ] **OPS-010** `P1`: Verify in test: A lapsed licence stops block production and leaves every record readable and exportable. A suspended deployment reads back with inclusion proofs and exports its audit log with reasons.
- [ ] **OPS-011** `P2`: Verify in test: A platform version transition runs against a populated deployment per release, and a downgrade reverses it.
- [ ] **OPS-012** `P1`: Verify in test: Every validator container runs under a memory cap of 1,200 MB with the routes of its network restored at every restart, and the operator watches validator memory and the volumes as the chain grows.
- [ ] **OPS-013** `P1`: Verify in test: Every operator-visible failure names the value or the step to correct. Every figure the operator reads on a Dashboard or an operator screen is a measured figure.

---

