# Directory Audit: `security/, scripts/, guardrails/, .github/, docs/`

Security controls and evidence, local/cloud/5-machine ops scripts, containers, CI coverage gates, writing rules, and external interface docs.

- **Back to index:** [README.md](file:///C:/Users/bharat/Downloads/Cerulea/docs/audit/README.md)

---

## [security/controls.json](file:///C:/Users/bharat/Downloads/Cerulea/security/controls.json)

**Requirements (12):**

- [ ] **SEC-011** `P1`: One register names every control once with its title, repository, implementing commit, standards mapping, proving command and evidence directory. The twenty-five controls of appendix E are the register.
- [ ] **SEC-012** `P1`: One command runs the proving command of every control, writes the evidence under security/evidence with one directory per control, rewrites the mapping document and fails when a control holds no evidence. The evidence set is complete for every control, the four chain controls included, with evidence dated at the release under test.
- [ ] **SEC-013** `P1`: Every control carries the implementing commit, the test that proves it and the last run result.
- [ ] **SEC-014** `P1`: The service believes a forwarded address header only from the proxies the trusted proxy list names. The default list is empty. The anonymous rate limit bucket and the network half of the session binding read the connection address otherwise.
- [ ] **SEC-015** `P1`: The rate limit bucket keys on a digest of the trimmed credential without its scheme, so whitespace and case open no fresh bucket, and a made up key moves no caller onto another bucket.
- [ ] **SEC-016** `P1`: A named origin receives the full answer with the credential flag. Live mode names its origins through the allowed origins value. No local origin stays on the list in live mode.
- [ ] **SEC-017** `P1`: A webhook or recipe address is checked at registration and again before each delivery against the outbound target rule of section 3.4.9.
- [ ] **SEC-018** `P1`: An Explorer theme records its owner account. Only the owner changes the theme or attaches a domain. The list holds the themes of the caller.
- [ ] **SEC-019** `P1`: Every route that acts on an identifier scopes the lookup to the deployment or workspace of the caller. The relayer verification, the recipe run list, the screen and outbox routes and the throttle release each carry the scope.
- [ ] **SEC-020** `P1`: A tier or a licence is reachable only within the entitlement of section 3.4.7. An owner issues no licence above the paid plan and none beyond 366 days.
- [ ] **SEC-021** `P1`: Every key file written under the local directory carries owner-only access.
- [ ] **SEC-022** `P1`: The Studio sign out and sign in landing admit a path on the Studio site and answer the home page for every other value. No address value reaches a script location.

### Test file: [scripts/security-gate.sh](file:///C:/Users/bharat/Downloads/Cerulea/scripts/security-gate.sh)

- [ ] **SEC-011** `P1`: Verify in test: One register names every control once with its title, repository, implementing commit, standards mapping, proving command and evidence directory. The twenty-five controls of appendix E are the register.
- [ ] **SEC-012** `P1`: Verify in test: One command runs the proving command of every control, writes the evidence under security/evidence with one directory per control, rewrites the mapping document and fails when a control holds no evidence. The evidence set is complete for every control, the four chain controls included, with evidence dated at the release under test.
- [ ] **SEC-013** `P1`: Verify in test: Every control carries the implementing commit, the test that proves it and the last run result.
- [ ] **SEC-014** `P1`: Verify in test: The service believes a forwarded address header only from the proxies the trusted proxy list names. The default list is empty. The anonymous rate limit bucket and the network half of the session binding read the connection address otherwise.
- [ ] **SEC-015** `P1`: Verify in test: The rate limit bucket keys on a digest of the trimmed credential without its scheme, so whitespace and case open no fresh bucket, and a made up key moves no caller onto another bucket.
- [ ] **SEC-016** `P1`: Verify in test: A named origin receives the full answer with the credential flag. Live mode names its origins through the allowed origins value. No local origin stays on the list in live mode.
- [ ] **SEC-017** `P1`: Verify in test: A webhook or recipe address is checked at registration and again before each delivery against the outbound target rule of section 3.4.9.
- [ ] **SEC-018** `P1`: Verify in test: An Explorer theme records its owner account. Only the owner changes the theme or attaches a domain. The list holds the themes of the caller.
- [ ] **SEC-019** `P1`: Verify in test: Every route that acts on an identifier scopes the lookup to the deployment or workspace of the caller. The relayer verification, the recipe run list, the screen and outbox routes and the throttle release each carry the scope.
- [ ] **SEC-020** `P1`: Verify in test: A tier or a licence is reachable only within the entitlement of section 3.4.7. An owner issues no licence above the paid plan and none beyond 366 days.
- [ ] **SEC-021** `P1`: Verify in test: Every key file written under the local directory carries owner-only access.
- [ ] **SEC-022** `P1`: Verify in test: The Studio sign out and sign in landing admit a path on the Studio site and answer the home page for every other value. No address value reaches a script location.

### Test file: [scripts/collect-all-security-evidence.mjs](file:///C:/Users/bharat/Downloads/Cerulea/scripts/collect-all-security-evidence.mjs)

- [ ] **SEC-011** `P1` *(tagged in test)*: Verify in test: One register names every control once with its title, repository, implementing commit, standards mapping, proving command and evidence directory. The twenty-five controls of appendix E are the register.
- [ ] **SEC-012** `P1` *(tagged in test)*: Verify in test: One command runs the proving command of every control, writes the evidence under security/evidence with one directory per control, rewrites the mapping document and fails when a control holds no evidence. The evidence set is complete for every control, the four chain controls included, with evidence dated at the release under test.
- [ ] **SEC-013** `P1` *(tagged in test)*: Verify in test: Every control carries the implementing commit, the test that proves it and the last run result.
- [ ] **SEC-014** `P1`: Verify in test: The service believes a forwarded address header only from the proxies the trusted proxy list names. The default list is empty. The anonymous rate limit bucket and the network half of the session binding read the connection address otherwise.
- [ ] **SEC-015** `P1`: Verify in test: The rate limit bucket keys on a digest of the trimmed credential without its scheme, so whitespace and case open no fresh bucket, and a made up key moves no caller onto another bucket.
- [ ] **SEC-016** `P1`: Verify in test: A named origin receives the full answer with the credential flag. Live mode names its origins through the allowed origins value. No local origin stays on the list in live mode.
- [ ] **SEC-017** `P1`: Verify in test: A webhook or recipe address is checked at registration and again before each delivery against the outbound target rule of section 3.4.9.
- [ ] **SEC-018** `P1`: Verify in test: An Explorer theme records its owner account. Only the owner changes the theme or attaches a domain. The list holds the themes of the caller.
- [ ] **SEC-019** `P1`: Verify in test: Every route that acts on an identifier scopes the lookup to the deployment or workspace of the caller. The relayer verification, the recipe run list, the screen and outbox routes and the throttle release each carry the scope.
- [ ] **SEC-020** `P1`: Verify in test: A tier or a licence is reachable only within the entitlement of section 3.4.7. An owner issues no licence above the paid plan and none beyond 366 days.
- [ ] **SEC-021** `P1`: Verify in test: Every key file written under the local directory carries owner-only access.
- [ ] **SEC-022** `P1`: Verify in test: The Studio sign out and sign in landing admit a path on the Studio site and answer the home page for every other value. No address value reaches a script location.

---

## [security/CONTROLS.md](file:///C:/Users/bharat/Downloads/Cerulea/security/CONTROLS.md)

**Requirements (15):**

- [ ] **SEC-001** `P1`: Protocol. Equivocation detection and penalty, checkpoint anchoring against long- range attack, peer diversity against eclipse attack, rate limiting at the transaction pool, and every network-reachable message path bounded in size and priced by cost.
- [ ] **SEC-002** `P1`: Runtime. Metered execution with hard bounds per transaction, sandboxed WebAssembly execution for the contract substrate, static analysis of every Blueprint before deployment, and abort on any access outside the declared manifest.
- [ ] **SEC-003** `P1`: Application. Studio, Cerulea APIs, Dashboard and Explorer built against the Application Security Verification Standard at level 3, output encoding on every response, parameterised queries throughout, a strict content security policy with a nonce per request, protection against cross-site request forgery on every mutating route, and dependency vulnerability scanning on every commit.
- [ ] **SEC-004** `P1`: Identity and access. Multi-factor authentication on every account, role-based access with least privilege, short-lived tokens with rotation and session binding, and hardware security module custody for signing keys to the target of FIPS 140- 3 level 3.
- [ ] **SEC-005** `P1`: Data. Encryption at rest across chain storage, platform database, host volumes and backups with the Advanced Encryption Standard at 256 bits. Transport layer security version 1.3 in transit with mutual authentication between internal services. Field-level encryption for classified collections with key distribution by role. Key management with defined rotation, escrow and destruction, and a rotation that completes with no service interruption.
- [ ] **SEC-006** `P1`: Data protection. Consent tracking, purpose limitation, retention, erasure, portability, residency and breach readiness built into the data model as collection properties, as section 3.10 states.
- [ ] **SEC-007** `P1`: Network. Segmented networks with default-deny egress, validator peer allow- lists on private chains, rate limiting and anomaly-based throttling at the node interface boundary, and protection against distributed denial of service at the edge.
- [ ] **SEC-008** `P1`: Supply chain. Reproducible builds with matching digests across two builds, a software bill of materials for every release covering every repository including the chain, signed artefacts with public verification, and the target of Supply-chain Levels for Software Artifacts build level 3. An unsigned artefact fails verification. A dependency with a known vulnerability blocks the build.
- [ ] **SEC-009** `P1`: Development and operations. The Secure Software Development Framework across the lifecycle, mandatory review on every change with secrets scanning before merge using the 26 pattern set, static and dynamic analysis in the pipeline, centralised immutable logging with detection rules mapped to a recognised adversary tactic framework, and a defined incident response with severity tiers and a drill schedule.
- [ ] **SEC-010** `P1`: Assurance. Controls mapped to ISO 27001, ISO 27017, ISO 27018 and Special Publication 800-53 revision 5. Evidence collected continuously. Independent penetration testing before each major release. A protocol audit by a specialist Blockchain security firm before the public-access chain launches. Controls implemented, certification not held.
- [ ] **SEC-023** `P1`: The three web surfaces run on a framework release that carries no critical advisory. The dependency audit at the high level exits clean in Explorer, Dashboard and Studio, and the test runner advisory is closed by the next major move.
- [ ] **SEC-024** `P2`: The container entrypoint and the legacy start scripts of the chain open the node interface on the local address with a named origin before any public use, or are retired.
- [ ] **SEC-025** `P1`: The request size bound, the schema boundary, the asset path and the key scope list each refuse the classes the manual tests cover: injection through the boundary, mass assignment on the Blueprint save, path traversal and scope escalation.
- [ ] **SEC-026** `P2`: An independent firm tests Cerulea APIs, Studio, Explorer and Dashboard against the Application Security Verification Standard at level 3 in a live mode deployment with real providers behind the declared egress allow list. The scope covers authentication, session binding, the second factor, tenant isolation, access key scopes, the generated surface of a worked Blueprint, webhook and recipe egress, the proof and licence routes and the operator role. The deliverable is a report per finding, a retest and a letter naming the tested commit of each repository.
- [ ] **SEC-027** `P2`: A specialist Blockchain security firm reviews the Dynamic Consensus Framework, the eight engines and the bridge, relayer, custody, tier and operator modules. The scope covers seal and rank checks, equivocation evidence, threshold arithmetic per class, the Trust Score inputs, custody challenges, bridge proof verification per network kind, relayer authorisation, licence attestation, the operator boundary and every network message bound, the reviewed advisory list and the five protocol observations. The method is manual review, property tests, fuzzing of every decoder a peer reaches and a multi-node adversarial network run.

### Test file: [scripts/security-gate.sh](file:///C:/Users/bharat/Downloads/Cerulea/scripts/security-gate.sh)

- [ ] **SEC-001** `P1`: Verify in test: Protocol. Equivocation detection and penalty, checkpoint anchoring against long- range attack, peer diversity against eclipse attack, rate limiting at the transaction pool, and every network-reachable message path bounded in size and priced by cost.
- [ ] **SEC-002** `P1`: Verify in test: Runtime. Metered execution with hard bounds per transaction, sandboxed WebAssembly execution for the contract substrate, static analysis of every Blueprint before deployment, and abort on any access outside the declared manifest.
- [ ] **SEC-003** `P1`: Verify in test: Application. Studio, Cerulea APIs, Dashboard and Explorer built against the Application Security Verification Standard at level 3, output encoding on every response, parameterised queries throughout, a strict content security policy with a nonce per request, protection against cross-site request forgery on every mutating route, and dependency vulnerability scanning on every commit.
- [ ] **SEC-004** `P1`: Verify in test: Identity and access. Multi-factor authentication on every account, role-based access with least privilege, short-lived tokens with rotation and session binding, and hardware security module custody for signing keys to the target of FIPS 140- 3 level 3.
- [ ] **SEC-005** `P1`: Verify in test: Data. Encryption at rest across chain storage, platform database, host volumes and backups with the Advanced Encryption Standard at 256 bits. Transport layer security version 1.3 in transit with mutual authentication between internal services. Field-level encryption for classified collections with key distribution by role. Key management with defined rotation, escrow and destruction, and a rotation that completes with no service interruption.
- [ ] **SEC-006** `P1`: Verify in test: Data protection. Consent tracking, purpose limitation, retention, erasure, portability, residency and breach readiness built into the data model as collection properties, as section 3.10 states.
- [ ] **SEC-007** `P1`: Verify in test: Network. Segmented networks with default-deny egress, validator peer allow- lists on private chains, rate limiting and anomaly-based throttling at the node interface boundary, and protection against distributed denial of service at the edge.
- [ ] **SEC-008** `P1`: Verify in test: Supply chain. Reproducible builds with matching digests across two builds, a software bill of materials for every release covering every repository including the chain, signed artefacts with public verification, and the target of Supply-chain Levels for Software Artifacts build level 3. An unsigned artefact fails verification. A dependency with a known vulnerability blocks the build.
- [ ] **SEC-009** `P1` *(tagged in test)*: Verify in test: Development and operations. The Secure Software Development Framework across the lifecycle, mandatory review on every change with secrets scanning before merge using the 26 pattern set, static and dynamic analysis in the pipeline, centralised immutable logging with detection rules mapped to a recognised adversary tactic framework, and a defined incident response with severity tiers and a drill schedule.
- [ ] **SEC-010** `P1`: Verify in test: Assurance. Controls mapped to ISO 27001, ISO 27017, ISO 27018 and Special Publication 800-53 revision 5. Evidence collected continuously. Independent penetration testing before each major release. A protocol audit by a specialist Blockchain security firm before the public-access chain launches. Controls implemented, certification not held.
- [ ] **SEC-023** `P1`: Verify in test: The three web surfaces run on a framework release that carries no critical advisory. The dependency audit at the high level exits clean in Explorer, Dashboard and Studio, and the test runner advisory is closed by the next major move.
- [ ] **SEC-024** `P2`: Verify in test: The container entrypoint and the legacy start scripts of the chain open the node interface on the local address with a named origin before any public use, or are retired.
- [ ] **SEC-025** `P1`: Verify in test: The request size bound, the schema boundary, the asset path and the key scope list each refuse the classes the manual tests cover: injection through the boundary, mass assignment on the Blueprint save, path traversal and scope escalation.
- [ ] **SEC-026** `P2`: Verify in test: An independent firm tests Cerulea APIs, Studio, Explorer and Dashboard against the Application Security Verification Standard at level 3 in a live mode deployment with real providers behind the declared egress allow list. The scope covers authentication, session binding, the second factor, tenant isolation, access key scopes, the generated surface of a worked Blueprint, webhook and recipe egress, the proof and licence routes and the operator role. The deliverable is a report per finding, a retest and a letter naming the tested commit of each repository.
- [ ] **SEC-027** `P2`: Verify in test: A specialist Blockchain security firm reviews the Dynamic Consensus Framework, the eight engines and the bridge, relayer, custody, tier and operator modules. The scope covers seal and rank checks, equivocation evidence, threshold arithmetic per class, the Trust Score inputs, custody challenges, bridge proof verification per network kind, relayer authorisation, licence attestation, the operator boundary and every network message bound, the reviewed advisory list and the five protocol observations. The method is manual review, property tests, fuzzing of every decoder a peer reaches and a multi-node adversarial network run.

---

## [scripts/dev-up.sh](file:///C:/Users/bharat/Downloads/Cerulea/scripts/dev-up.sh)

**Requirements (1):**

- [ ] **OPS-001** `P1`: One command starts the full platform on one laptop: three validator processes, Cerulea APIs, Studio, Dashboard, Explorer, PostgreSQL, the job queue and the inference server. The start script keeps the inference server stopped while a Rust build runs.

### Test file: [scripts/verify.sh](file:///C:/Users/bharat/Downloads/Cerulea/scripts/verify.sh)

- [ ] **OPS-001** `P1`: Verify in test: One command starts the full platform on one laptop: three validator processes, Cerulea APIs, Studio, Dashboard, Explorer, PostgreSQL, the job queue and the inference server. The start script keeps the inference server stopped while a Rust build runs.

---

## [docker-compose.platform.yml](file:///C:/Users/bharat/Downloads/Cerulea/docker-compose.platform.yml)

**Requirements (1):**

- [ ] **OPS-003** `P2`: Packaging produces one container image per service, multi-architecture, built reproducibly and signed, and a compose definition starting every service with health checks, persistent volumes and an internal network exposing only the required ports.

### Test file: [scripts/build-release-images.sh](file:///C:/Users/bharat/Downloads/Cerulea/scripts/build-release-images.sh)

- [ ] **OPS-003** `P2` *(tagged in test)*: Verify in test: Packaging produces one container image per service, multi-architecture, built reproducibly and signed, and a compose definition starting every service with health checks, persistent volumes and an internal network exposing only the required ports.

---

## [docs/SELF_HOSTING_GUIDE.md](file:///C:/Users/bharat/Downloads/Cerulea/docs/SELF_HOSTING_GUIDE.md)

**Requirements (1):**

- [ ] **OPS-004** `P2`: One dedicated machine serves one customer. Enterprise and Government customers receive the same self-hosting package with a setup guide for operation on their own infrastructure, including the archive per image and the digest check.

### Test file: [scripts/build-release-images.sh](file:///C:/Users/bharat/Downloads/Cerulea/scripts/build-release-images.sh)

- [ ] **OPS-004** `P2` *(tagged in test)*: Verify in test: One dedicated machine serves one customer. Enterprise and Government customers receive the same self-hosting package with a setup guide for operation on their own infrastructure, including the archive per image and the digest check.

---

## [scripts/deploy-five-machines.sh](file:///C:/Users/bharat/Downloads/Cerulea/scripts/deploy-five-machines.sh)

**Requirements (2):**

- [ ] **OPS-005** `P1`: The five-machine procedure stands up nine validators with two on each of the first four machines and one on the fifth, the control plane on machine A, keys generated on each machine with public halves alone travelling, the chain specification built from the key table and verified by digest on every machine, keys inserted before the first start, the peer allow-list, the five port groups, a simultaneous first start and the nine health checks.
- [ ] **OPS-006** `P1`: The cloud variant places the five machines across the zones of one region and runs the same nine steps unchanged, with the port rules at the network edge beside the host rules.

### Test file: [scripts/validate_placement.sh](file:///C:/Users/bharat/Downloads/Cerulea/scripts/validate_placement.sh)

- [ ] **OPS-005** `P1`: Verify in test: The five-machine procedure stands up nine validators with two on each of the first four machines and one on the fifth, the control plane on machine A, keys generated on each machine with public halves alone travelling, the chain specification built from the key table and verified by digest on every machine, keys inserted before the first start, the peer allow-list, the five port groups, a simultaneous first start and the nine health checks.
- [ ] **OPS-006** `P1`: Verify in test: The cloud variant places the five machines across the zones of one region and runs the same nine steps unchanged, with the port rules at the network edge beside the host rules.

---

## [docs/NODE_INTERFACE.md](file:///C:/Users/bharat/Downloads/Cerulea/docs/NODE_INTERFACE.md)

**Requirements (16):**

- [ ] **EXT-001** `P1`: Studio, Explorer, Dashboard, the generated application and the control host render in the current and previous major release of the common desktop and phone browsers, work at phone width with a 16 pixel gutter and no horizontal scroll, and pass the accessibility gate of section 5.6.
- [ ] **EXT-002** `P1`: Every surface draws from the brand token set of section 2.7 in a light theme with dark mode available. Every visible string sits in a message catalogue. English ships first and every surface is prepared for translation.
- [ ] **EXT-003** `P1`: Every error a person reads names the fix. Every technical control carries a plain sentence. No internal identifier reaches a non-technical reader.
- [ ] **EXT-004** `P1`: The Studio masthead holds the brand logo with its dark mode overlay, the theme control and the Dashboard link. The account menu lives in the Studio sidebar pill.
- [ ] **EXT-005** `P1`: A validator machine runs a current Linux distribution on x86-64 with Docker Engine 24 or later, two cores on a validator machine and four on the control plane machine, 4 GB and 8 GB of memory respectively, 100 GB of solid state storage to start, one fixed private address and a time service holding the clock within one second of a common source.
- [ ] **EXT-006** `P1`: Key custody reaches a hardware module through the shared library its vendor ships and a slot number, or a managed key service through its endpoint and key ring. The module answers the target of FIPS 140-3 level 3. Controls implemented, certification not held.
- [ ] **EXT-007** `P1`: The deployment host of Cerulea Intelligence carries 48 GB or more of memory for the deployment model and about 5 GB for the local development model.
- [ ] **EXT-008** `P1`: Field capture devices use the camera, the barcode scanner and the signature surface of the device through the generated application, and capture offline.
- [ ] **EXT-009** `P1`: Every software interface of the table above ships behind one driver interface with a live and a local driver, except the platform database and the node interfaces, which are first-party.
- [ ] **EXT-010** `P1`: The generated surface publishes a machine-readable description that always matches the live Blueprint. A customer builds a native application for any device against it with no assistance.
- [ ] **EXT-011** `P1`: Cerulea APIs reaches the chain through one typed client over the node socket with a live driver and a local in-process driver.
- [ ] **EXT-012** `P1`: Studio, Explorer and Dashboard reach Cerulea APIs alone. None imports a database client, a password hash library, a mail client, a model client or a payment library.
- [ ] **EXT-013** `P1`: Transport layer security version 1.3 protects every external connection. Mutual transport layer security protects every connection between internal services.
- [ ] **EXT-014** `P1`: The five port groups above carry the whole private network. Every other port stays closed. The platform database port stays inside the container network of machine A. Host rules and edge rules both hold, so a rule changed at one leaves the machines closed.
- [ ] **EXT-015** `P1`: Webhooks are signed, retried and logged. The real-time channel is a socket stream filtered by subscriber permissions. Both accept the access key where a browser sets no header and refuse it elsewhere.
- [ ] **EXT-016** `P1`: Every outbound address sits in the egress allow list. Default-deny egress holds on every segmented network.

### Test file: [cerulea-node/tests/node_interface_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/node_interface_test.rs)

- [ ] **EXT-001** `P1`: Verify in test: Studio, Explorer, Dashboard, the generated application and the control host render in the current and previous major release of the common desktop and phone browsers, work at phone width with a 16 pixel gutter and no horizontal scroll, and pass the accessibility gate of section 5.6.
- [ ] **EXT-002** `P1`: Verify in test: Every surface draws from the brand token set of section 2.7 in a light theme with dark mode available. Every visible string sits in a message catalogue. English ships first and every surface is prepared for translation.
- [ ] **EXT-003** `P1`: Verify in test: Every error a person reads names the fix. Every technical control carries a plain sentence. No internal identifier reaches a non-technical reader.
- [ ] **EXT-004** `P1`: Verify in test: The Studio masthead holds the brand logo with its dark mode overlay, the theme control and the Dashboard link. The account menu lives in the Studio sidebar pill.
- [ ] **EXT-005** `P1`: Verify in test: A validator machine runs a current Linux distribution on x86-64 with Docker Engine 24 or later, two cores on a validator machine and four on the control plane machine, 4 GB and 8 GB of memory respectively, 100 GB of solid state storage to start, one fixed private address and a time service holding the clock within one second of a common source.
- [ ] **EXT-006** `P1`: Verify in test: Key custody reaches a hardware module through the shared library its vendor ships and a slot number, or a managed key service through its endpoint and key ring. The module answers the target of FIPS 140-3 level 3. Controls implemented, certification not held.
- [ ] **EXT-007** `P1`: Verify in test: The deployment host of Cerulea Intelligence carries 48 GB or more of memory for the deployment model and about 5 GB for the local development model.
- [ ] **EXT-008** `P1`: Verify in test: Field capture devices use the camera, the barcode scanner and the signature surface of the device through the generated application, and capture offline.
- [ ] **EXT-009** `P1`: Verify in test: Every software interface of the table above ships behind one driver interface with a live and a local driver, except the platform database and the node interfaces, which are first-party.
- [ ] **EXT-010** `P1`: Verify in test: The generated surface publishes a machine-readable description that always matches the live Blueprint. A customer builds a native application for any device against it with no assistance.
- [ ] **EXT-011** `P1`: Verify in test: Cerulea APIs reaches the chain through one typed client over the node socket with a live driver and a local in-process driver.
- [ ] **EXT-012** `P1`: Verify in test: Studio, Explorer and Dashboard reach Cerulea APIs alone. None imports a database client, a password hash library, a mail client, a model client or a payment library.
- [ ] **EXT-013** `P1`: Verify in test: Transport layer security version 1.3 protects every external connection. Mutual transport layer security protects every connection between internal services.
- [ ] **EXT-014** `P1`: Verify in test: The five port groups above carry the whole private network. Every other port stays closed. The platform database port stays inside the container network of machine A. Host rules and edge rules both hold, so a rule changed at one leaves the machines closed.
- [ ] **EXT-015** `P1`: Verify in test: Webhooks are signed, retried and logged. The real-time channel is a socket stream filtered by subscriber permissions. Both accept the access key where a browser sets no header and refuse it elsewhere.
- [ ] **EXT-016** `P1`: Verify in test: Every outbound address sits in the egress allow list. Default-deny egress holds on every segmented network.

---

## [.github/workflows/ci.yml](file:///C:/Users/bharat/Downloads/Cerulea/.github/workflows/ci.yml)

**Requirements (13):**

- [ ] **NFR-013** `P1`: Every category above runs in the pipeline at its gate. A test that never runs provides no assurance.
- [ ] **NFR-014** `P1`: The chain crates hold 90 percent line coverage or more, the consensus crate and the node library included, with every consensus path covered by a property test.
- [ ] **NFR-015** `P1`: Cerulea APIs holds 90 percent line coverage or more on the commit under test, with every endpoint covered by an integration test.
- [ ] **NFR-016** `P1`: Studio, Explorer and Dashboard hold 80 percent line coverage or more, with every user journey covered end to end.
- [ ] **NFR-017** `P1`: Every generated screen is covered by a rendering test and a permission test.
- [ ] **NFR-018** `P1`: The pipeline runs five workflows. On push: term check, format, lint, unit tests on changed crates. On merge: full build, full suite, security scan, image build. Nightly: fuzz, performance, coverage report. Weekly: soak, chaos, full dependency audit. Pre-release: penetration, upgrade, recovery, evidence collection.
- [ ] **NFR-019** `P1`: The format check, the lint over every target with warnings as errors, the workspace tests and the dependency audit pass on the release commit of the chain.
- [ ] **NFR-020** `P1`: Every run writes its result with the commit hash under the test results tree. A failing test is recorded and fixed, never deleted to make a build pass.
- [ ] **NFR-021** `P1`: The adversarial suite mounts the fourteen attacks of the adversarial review against the real engine code and asserts that each engine refuses the attack and names the fault.
- [ ] **NFR-022** `P1`: The acceptance suite holds one test per chain criterion and the service runners hold one script per service criterion, so section 6 repeats on command.
- [ ] **NFR-023** `P1`: Every network-reachable path rejects an oversized message. Equivocation is detected and penalised within one epoch. An encrypted field is unreadable without the role key. A purpose violation is denied and logged. A retention expiry fires. A subject erasure preserves the audit record. A vulnerable dependency blocks the build. An unsigned artefact fails verification.
- [ ] **NFR-024** `P1`: The secret scan over every tracked file of every repository with the 26 pattern set finds nothing on every release commit.
- [ ] **NFR-025** `P1`: Every example environment file holds names and empty values. Live mode reads every secret from the environment.

### Test file: [scripts/verify.sh](file:///C:/Users/bharat/Downloads/Cerulea/scripts/verify.sh)

- [ ] **NFR-013** `P1`: Verify in test: Every category above runs in the pipeline at its gate. A test that never runs provides no assurance.
- [ ] **NFR-014** `P1`: Verify in test: The chain crates hold 90 percent line coverage or more, the consensus crate and the node library included, with every consensus path covered by a property test.
- [ ] **NFR-015** `P1`: Verify in test: Cerulea APIs holds 90 percent line coverage or more on the commit under test, with every endpoint covered by an integration test.
- [ ] **NFR-016** `P1`: Verify in test: Studio, Explorer and Dashboard hold 80 percent line coverage or more, with every user journey covered end to end.
- [ ] **NFR-017** `P1`: Verify in test: Every generated screen is covered by a rendering test and a permission test.
- [ ] **NFR-018** `P1`: Verify in test: The pipeline runs five workflows. On push: term check, format, lint, unit tests on changed crates. On merge: full build, full suite, security scan, image build. Nightly: fuzz, performance, coverage report. Weekly: soak, chaos, full dependency audit. Pre-release: penetration, upgrade, recovery, evidence collection.
- [ ] **NFR-019** `P1`: Verify in test: The format check, the lint over every target with warnings as errors, the workspace tests and the dependency audit pass on the release commit of the chain.
- [ ] **NFR-020** `P1`: Verify in test: Every run writes its result with the commit hash under the test results tree. A failing test is recorded and fixed, never deleted to make a build pass.
- [ ] **NFR-021** `P1`: Verify in test: The adversarial suite mounts the fourteen attacks of the adversarial review against the real engine code and asserts that each engine refuses the attack and names the fault.
- [ ] **NFR-022** `P1`: Verify in test: The acceptance suite holds one test per chain criterion and the service runners hold one script per service criterion, so section 6 repeats on command.
- [ ] **NFR-023** `P1`: Verify in test: Every network-reachable path rejects an oversized message. Equivocation is detected and penalised within one epoch. An encrypted field is unreadable without the role key. A purpose violation is denied and logged. A retention expiry fires. A subject erasure preserves the audit record. A vulnerable dependency blocks the build. An unsigned artefact fails verification.
- [ ] **NFR-024** `P1`: Verify in test: The secret scan over every tracked file of every repository with the 26 pattern set finds nothing on every release commit.
- [ ] **NFR-025** `P1`: Verify in test: Every example environment file holds names and empty values. Live mode reads every secret from the environment.

### Test file: [scripts/record-test-results.mjs](file:///C:/Users/bharat/Downloads/Cerulea/scripts/record-test-results.mjs)

- [ ] **NFR-013** `P1`: Verify in test: Every category above runs in the pipeline at its gate. A test that never runs provides no assurance.
- [ ] **NFR-014** `P1`: Verify in test: The chain crates hold 90 percent line coverage or more, the consensus crate and the node library included, with every consensus path covered by a property test.
- [ ] **NFR-015** `P1`: Verify in test: Cerulea APIs holds 90 percent line coverage or more on the commit under test, with every endpoint covered by an integration test.
- [ ] **NFR-016** `P1`: Verify in test: Studio, Explorer and Dashboard hold 80 percent line coverage or more, with every user journey covered end to end.
- [ ] **NFR-017** `P1`: Verify in test: Every generated screen is covered by a rendering test and a permission test.
- [ ] **NFR-018** `P1`: Verify in test: The pipeline runs five workflows. On push: term check, format, lint, unit tests on changed crates. On merge: full build, full suite, security scan, image build. Nightly: fuzz, performance, coverage report. Weekly: soak, chaos, full dependency audit. Pre-release: penetration, upgrade, recovery, evidence collection.
- [ ] **NFR-019** `P1`: Verify in test: The format check, the lint over every target with warnings as errors, the workspace tests and the dependency audit pass on the release commit of the chain.
- [ ] **NFR-020** `P1` *(tagged in test)*: Verify in test: Every run writes its result with the commit hash under the test results tree. A failing test is recorded and fixed, never deleted to make a build pass.
- [ ] **NFR-021** `P1`: Verify in test: The adversarial suite mounts the fourteen attacks of the adversarial review against the real engine code and asserts that each engine refuses the attack and names the fault.
- [ ] **NFR-022** `P1`: Verify in test: The acceptance suite holds one test per chain criterion and the service runners hold one script per service criterion, so section 6 repeats on command.
- [ ] **NFR-023** `P1`: Verify in test: Every network-reachable path rejects an oversized message. Equivocation is detected and penalised within one epoch. An encrypted field is unreadable without the role key. A purpose violation is denied and logged. A retention expiry fires. A subject erasure preserves the audit record. A vulnerable dependency blocks the build. An unsigned artefact fails verification.
- [ ] **NFR-024** `P1`: Verify in test: The secret scan over every tracked file of every repository with the 26 pattern set finds nothing on every release commit.
- [ ] **NFR-025** `P1`: Verify in test: Every example environment file holds names and empty values. Live mode reads every secret from the environment.

---

## [guardrails/writing-rules.md](file:///C:/Users/bharat/Downloads/Cerulea/guardrails/writing-rules.md)

**Requirements (13):**

- [ ] **NFR-026** `P1`: Studio, Explorer, Dashboard and every generated application meet the Web Content Accessibility Guidelines version 2.2 level AA. The automated check reports zero violations on every route, and manual keyboard and screen reader passes run every merge.
- [ ] **NFR-027** `P1`: The accessibility gate blocks publication of a generated application on failure, enforced on the server in the deploy path.
- [ ] **NFR-028** `P1`: A visible focus ring, reduced motion on request and accessible names on every icon control hold across every surface.
- [ ] **NFR-029** `P1`: Every source comment, document, interface string, log line, error message and generated text follows the writing rules: short sentences with one idea, no em dashes, Blockchain capitalised, affirmative phrasing, every term explained at first use, the real subject named, no marketing language, we and our, plain language beside every technical control, and headings without a full stop.
- [ ] **NFR-030** `P1`: The forbidden term list is enforced by the term check on every push over every repository, and a failing build is blocked. Dependency import paths, the workspace manifest, lock files and bills of materials are exempt.
- [ ] **NFR-031** `P1`: The settings vocabulary never appears in Cerulea material. Cerulea describes the engineering workflow instead.
- [ ] **NFR-032** `P1`: Wherever certification is mentioned the wording holds exactly: Controls implemented, certification not held.
- [ ] **NFR-033** `P1`: The catalogue copy passes the term check, carries no em dash, capitalises Blockchain in every prose string and addresses no reader in the second person. Established compliance terms of art stay as the catalogue writes them.
- [ ] **NFR-034** `P1`: Every interface string names one product name per product: Cerulea AI, Cerulea Studio, Cerulea APIs, Cerulea Explorer, Cerulea Dashboard and Cerulea Intelligence.
- [ ] **NFR-035** `P1`: One register, one proving command and one wording keep the security mapping true. One catalogue file keeps the tiers and add-ons true. One message catalogue per surface keeps the copy true.
- [ ] **NFR-036** `P1`: Every module exposes a trait to its dependants and a compile-time check keeps every mock in step with its trait.
- [ ] **NFR-037** `P1`: Every operator value the live checklist names has one verification command, one expected output and one named failure.
- [ ] **NFR-038** `P1`: Every unprompted engineering choice is recorded in the decision log with its date, options and reason, and every open question in the question register.

### Test file: [scripts/term-check.sh](file:///C:/Users/bharat/Downloads/Cerulea/scripts/term-check.sh)

- [ ] **NFR-026** `P1`: Verify in test: Studio, Explorer, Dashboard and every generated application meet the Web Content Accessibility Guidelines version 2.2 level AA. The automated check reports zero violations on every route, and manual keyboard and screen reader passes run every merge.
- [ ] **NFR-027** `P1`: Verify in test: The accessibility gate blocks publication of a generated application on failure, enforced on the server in the deploy path.
- [ ] **NFR-028** `P1`: Verify in test: A visible focus ring, reduced motion on request and accessible names on every icon control hold across every surface.
- [ ] **NFR-029** `P1`: Verify in test: Every source comment, document, interface string, log line, error message and generated text follows the writing rules: short sentences with one idea, no em dashes, Blockchain capitalised, affirmative phrasing, every term explained at first use, the real subject named, no marketing language, we and our, plain language beside every technical control, and headings without a full stop.
- [ ] **NFR-030** `P1`: Verify in test: The forbidden term list is enforced by the term check on every push over every repository, and a failing build is blocked. Dependency import paths, the workspace manifest, lock files and bills of materials are exempt.
- [ ] **NFR-031** `P1`: Verify in test: The settings vocabulary never appears in Cerulea material. Cerulea describes the engineering workflow instead.
- [ ] **NFR-032** `P1`: Verify in test: Wherever certification is mentioned the wording holds exactly: Controls implemented, certification not held.
- [ ] **NFR-033** `P1`: Verify in test: The catalogue copy passes the term check, carries no em dash, capitalises Blockchain in every prose string and addresses no reader in the second person. Established compliance terms of art stay as the catalogue writes them.
- [ ] **NFR-034** `P1`: Verify in test: Every interface string names one product name per product: Cerulea AI, Cerulea Studio, Cerulea APIs, Cerulea Explorer, Cerulea Dashboard and Cerulea Intelligence.
- [ ] **NFR-035** `P1`: Verify in test: One register, one proving command and one wording keep the security mapping true. One catalogue file keeps the tiers and add-ons true. One message catalogue per surface keeps the copy true.
- [ ] **NFR-036** `P1`: Verify in test: Every module exposes a trait to its dependants and a compile-time check keeps every mock in step with its trait.
- [ ] **NFR-037** `P1`: Verify in test: Every operator value the live checklist names has one verification command, one expected output and one named failure.
- [ ] **NFR-038** `P1`: Verify in test: Every unprompted engineering choice is recorded in the decision log with its date, options and reason, and every open question in the question register.

---

