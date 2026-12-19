# Directory Audit: `cerulea-node/`

Node binary, custody responder, RPC, peer rules, substrates, fault harness, performance and acceptance suites.

- **Back to index:** [README.md](file:///C:/Users/bharat/Downloads/Cerulea/docs/audit/README.md)

---

## [cerulea-node/src/custody_answer.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/src/custody_answer.rs)

**Requirements (1):**

- [ ] **CHN-037** `P1`: A validator holding recent history alone misses challenges over time and its standing falls. The custody history and the settled counts of a validator read from chain storage.

### Test file: [cerulea-node/tests/custody_answer_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/custody_answer_test.rs)

- [ ] **CHN-037** `P1`: Verify in test: A validator holding recent history alone misses challenges over time and its standing falls. The custody history and the settled counts of a validator read from chain storage.

### Test file: [cerulea-node/tests/custody_state_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/custody_state_test.rs)

- [ ] **CHN-037** `P1`: Verify in test: A validator holding recent history alone misses challenges over time and its standing falls. The custody history and the settled counts of a validator read from chain storage.

---

## [cerulea-node/src/reserved_peers.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/src/reserved_peers.rs)

**Requirements (3):**

- [ ] **CHN-070** `P1`: At most two of nine validators sit on any one machine. Installation, the multi- host scripts and Cerulea APIs refuse a layout that breaks the rule and name the machine and the move that mends it.
- [ ] **CHN-071** `P1`: A private chain runs with reserved peers only from a peer allow-list, with local discovery off, with the reading port bound to the local address on every machine except the control plane machine, and with archive pruning for state and blocks.
- [ ] **CHN-072** `P1`: Every network-reachable message path runs the shared size check before any decoding: block seal, commit vote, propagation message, equivocation report, custody answer, bridge proof, extrinsic body and Blueprint artefact. An oversized message is rejected.

### Test file: [cerulea-node/tests/eclipse_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/eclipse_test.rs)

- [ ] **CHN-070** `P1`: Verify in test: At most two of nine validators sit on any one machine. Installation, the multi- host scripts and Cerulea APIs refuse a layout that breaks the rule and name the machine and the move that mends it.
- [ ] **CHN-071** `P1`: Verify in test: A private chain runs with reserved peers only from a peer allow-list, with local discovery off, with the reading port bound to the local address on every machine except the control plane machine, and with archive pruning for state and blocks.
- [ ] **CHN-072** `P1`: Verify in test: Every network-reachable message path runs the shared size check before any decoding: block seal, commit vote, propagation message, equivocation report, custody answer, bridge proof, extrinsic body and Blueprint artefact. An oversized message is rejected.

---

## [cerulea-node/src/lib.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/src/lib.rs)

**Requirements (2):**

- [ ] **CHN-073** `P1`: Checkpoint anchoring resists a long-range attack. A fresh node refuses a chain that stops below the highest anchor or misses an anchor.
- [ ] **CHN-074** `P1`: Peer diversity requirements resist an eclipse attack. A private chain refuses a peer outside the allow-list.

### Test file: [cerulea-node/tests/blueprint_e2e_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/blueprint_e2e_test.rs)

- [ ] **CHN-073** `P1`: Verify in test: Checkpoint anchoring resists a long-range attack. A fresh node refuses a chain that stops below the highest anchor or misses an anchor.
- [ ] **CHN-074** `P1`: Verify in test: Peer diversity requirements resist an eclipse attack. A private chain refuses a peer outside the allow-list.

---

## [cerulea-node/src/platform_rpc.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/src/platform_rpc.rs)

**Requirements (3):**

- [ ] **CHN-075** `P1`: The transaction pool is rate limited. Every network-reachable path is bounded in size and priced by cost.
- [ ] **CHN-076** `P1`: The node binary builds reproducibly, the container image copies no ignored folder and declares no volume, and a hosted first validator keeps a stable network identity across restarts.
- [ ] **CHN-077** `P1`: The authoring cadence is expressed in milliseconds, a startup grace precedes the first authored block, and the aggregator polls at a cadence that supports sub-second commitment. The 67 percent financial threshold stays unchanged.

### Test file: [cerulea-node/src/platform_rpc_client_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/src/platform_rpc_client_tests.rs)

- [ ] **CHN-075** `P1`: Verify in test: The transaction pool is rate limited. Every network-reachable path is bounded in size and priced by cost.
- [ ] **CHN-076** `P1`: Verify in test: The node binary builds reproducibly, the container image copies no ignored folder and declares no volume, and a hosted first validator keeps a stable network identity across restarts.
- [ ] **CHN-077** `P1`: Verify in test: The authoring cadence is expressed in milliseconds, a startup grace precedes the first authored block, and the aggregator polls at a cadence that supports sub-second commitment. The 67 percent financial threshold stays unchanged.

### Test file: [cerulea-node/tests/rpc_api_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/rpc_api_tests.rs)

- [ ] **CHN-075** `P1`: Verify in test: The transaction pool is rate limited. Every network-reachable path is bounded in size and priced by cost.
- [ ] **CHN-076** `P1`: Verify in test: The node binary builds reproducibly, the container image copies no ignored folder and declares no volume, and a hosted first validator keeps a stable network identity across restarts.
- [ ] **CHN-077** `P1`: Verify in test: The authoring cadence is expressed in milliseconds, a startup grace precedes the first authored block, and the aggregator polls at a cadence that supports sub-second commitment. The 67 percent financial threshold stays unchanged.

---

## [cerulea-node/src/service.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/src/service.rs)

**Requirements (2):**

- [ ] **CHN-078** `P1`: The chain identifiers carry the Cerulea names: the authoring engine identifier ceru, the finality engine identifier cerf, the seal key type cerk, the draw key type cerd and the custody digest cecu. Decimals remain at twelve.
- [ ] **CHN-079** `P1`: The runtime holds no demonstration module and no stand-in subcommand. A subcommand that performs no transaction is removed.

### Test file: [cerulea-node/src/service_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/src/service_tests.rs)

- [ ] **CHN-078** `P1`: Verify in test: The chain identifiers carry the Cerulea names: the authoring engine identifier ceru, the finality engine identifier cerf, the seal key type cerk, the draw key type cerd and the custody digest cecu. Decimals remain at twelve.
- [ ] **CHN-079** `P1`: Verify in test: The runtime holds no demonstration module and no stand-in subcommand. A subcommand that performs no transaction is removed.

### Test file: [cerulea-node/tests/node_interface_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/node_interface_test.rs)

- [ ] **CHN-078** `P1`: Verify in test: The chain identifiers carry the Cerulea names: the authoring engine identifier ceru, the finality engine identifier cerf, the seal key type cerk, the draw key type cerd and the custody digest cecu. Decimals remain at twelve.
- [ ] **CHN-079** `P1`: Verify in test: The runtime holds no demonstration module and no stand-in subcommand. A subcommand that performs no transaction is removed.

---

## [cerulea-node/src/fault_harness.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/src/fault_harness.rs)

**Requirements (6):**

- [ ] **CHN-080** `P1`: Safety holds in every exercise. Liveness returns within 300 seconds of every heal. Commitment continues through node loss, delay, loss and the long delay, and through the loss of any one machine under the placement rule.
- [ ] **CHN-081** `P1`: A partition that leaves fewer than seven of nine equal validators stops commitment and keeps producing blocks on both sides. All nine commit again after the heal.
- [ ] **CHN-082** `P1`: A validator that rejoins after a loss reaches the head from its own store within one minute, and its standing reflects the missed service.
- [ ] **CHN-083** `P1`: The clock exercise runs on a real machine by moving its clock thirty seconds ahead. The other validators keep committing while they hold the threshold. The fast validator seals blocks import refuses, and converges once its clock is corrected.
- [ ] **CHN-084** `P1`: Each exercise writes a record with the heights checked, the weight each committed block gathered, the time to return and the verdicts. The verification record covers layout, routed path, peering, allow-list, licence, production, one chain, sealed authorship, commitment, standing and sizing.
- [ ] **CHN-085** `P1`: Three tenants run beside one another on shared machines with separate control planes, databases, stores, genesis blocks and peer lists. An account of one tenant signs in at the other two and fails. Stopping one tenant leaves the others producing blocks.

### Test file: [cerulea-node/tests/engine_partition_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/engine_partition_test.rs)

- [ ] **CHN-080** `P1`: Verify in test: Safety holds in every exercise. Liveness returns within 300 seconds of every heal. Commitment continues through node loss, delay, loss and the long delay, and through the loss of any one machine under the placement rule.
- [ ] **CHN-081** `P1`: Verify in test: A partition that leaves fewer than seven of nine equal validators stops commitment and keeps producing blocks on both sides. All nine commit again after the heal.
- [ ] **CHN-082** `P1`: Verify in test: A validator that rejoins after a loss reaches the head from its own store within one minute, and its standing reflects the missed service.
- [ ] **CHN-083** `P1`: Verify in test: The clock exercise runs on a real machine by moving its clock thirty seconds ahead. The other validators keep committing while they hold the threshold. The fast validator seals blocks import refuses, and converges once its clock is corrected.
- [ ] **CHN-084** `P1`: Verify in test: Each exercise writes a record with the heights checked, the weight each committed block gathered, the time to return and the verdicts. The verification record covers layout, routed path, peering, allow-list, licence, production, one chain, sealed authorship, commitment, standing and sizing.
- [ ] **CHN-085** `P1`: Verify in test: Three tenants run beside one another on shared machines with separate control planes, databases, stores, genesis blocks and peer lists. An account of one tenant signs in at the other two and fails. Stopping one tenant leaves the others producing blocks.

### Test file: [cerulea-node/tests/chaos_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/chaos_test.rs)

- [ ] **CHN-080** `P1`: Verify in test: Safety holds in every exercise. Liveness returns within 300 seconds of every heal. Commitment continues through node loss, delay, loss and the long delay, and through the loss of any one machine under the placement rule.
- [ ] **CHN-081** `P1`: Verify in test: A partition that leaves fewer than seven of nine equal validators stops commitment and keeps producing blocks on both sides. All nine commit again after the heal.
- [ ] **CHN-082** `P1`: Verify in test: A validator that rejoins after a loss reaches the head from its own store within one minute, and its standing reflects the missed service.
- [ ] **CHN-083** `P1`: Verify in test: The clock exercise runs on a real machine by moving its clock thirty seconds ahead. The other validators keep committing while they hold the threshold. The fast validator seals blocks import refuses, and converges once its clock is corrected.
- [ ] **CHN-084** `P1`: Verify in test: Each exercise writes a record with the heights checked, the weight each committed block gathered, the time to return and the verdicts. The verification record covers layout, routed path, peering, allow-list, licence, production, one chain, sealed authorship, commitment, standing and sizing.
- [ ] **CHN-085** `P1`: Verify in test: Three tenants run beside one another on shared machines with separate control planes, databases, stores, genesis blocks and peer lists. An account of one tenant signs in at the other two and fails. Stopping one tenant leaves the others producing blocks.

### Test file: [cerulea-node/tests/clock_skew_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/clock_skew_test.rs)

- [ ] **CHN-080** `P1`: Verify in test: Safety holds in every exercise. Liveness returns within 300 seconds of every heal. Commitment continues through node loss, delay, loss and the long delay, and through the loss of any one machine under the placement rule.
- [ ] **CHN-081** `P1`: Verify in test: A partition that leaves fewer than seven of nine equal validators stops commitment and keeps producing blocks on both sides. All nine commit again after the heal.
- [ ] **CHN-082** `P1`: Verify in test: A validator that rejoins after a loss reaches the head from its own store within one minute, and its standing reflects the missed service.
- [ ] **CHN-083** `P1`: Verify in test: The clock exercise runs on a real machine by moving its clock thirty seconds ahead. The other validators keep committing while they hold the threshold. The fast validator seals blocks import refuses, and converges once its clock is corrected.
- [ ] **CHN-084** `P1`: Verify in test: Each exercise writes a record with the heights checked, the weight each committed block gathered, the time to return and the verdicts. The verification record covers layout, routed path, peering, allow-list, licence, production, one chain, sealed authorship, commitment, standing and sizing.
- [ ] **CHN-085** `P1`: Verify in test: Three tenants run beside one another on shared machines with separate control planes, databases, stores, genesis blocks and peer lists. An account of one tenant signs in at the other two and fails. Stopping one tenant leaves the others producing blocks.

### Test file: [cerulea-node/tests/recovery_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/recovery_test.rs)

- [ ] **CHN-080** `P1`: Verify in test: Safety holds in every exercise. Liveness returns within 300 seconds of every heal. Commitment continues through node loss, delay, loss and the long delay, and through the loss of any one machine under the placement rule.
- [ ] **CHN-081** `P1`: Verify in test: A partition that leaves fewer than seven of nine equal validators stops commitment and keeps producing blocks on both sides. All nine commit again after the heal.
- [ ] **CHN-082** `P1`: Verify in test: A validator that rejoins after a loss reaches the head from its own store within one minute, and its standing reflects the missed service.
- [ ] **CHN-083** `P1`: Verify in test: The clock exercise runs on a real machine by moving its clock thirty seconds ahead. The other validators keep committing while they hold the threshold. The fast validator seals blocks import refuses, and converges once its clock is corrected.
- [ ] **CHN-084** `P1`: Verify in test: Each exercise writes a record with the heights checked, the weight each committed block gathered, the time to return and the verdicts. The verification record covers layout, routed path, peering, allow-list, licence, production, one chain, sealed authorship, commitment, standing and sizing.
- [ ] **CHN-085** `P1`: Verify in test: Three tenants run beside one another on shared machines with separate control planes, databases, stores, genesis blocks and peer lists. An account of one tenant signs in at the other two and fails. Stopping one tenant leaves the others producing blocks.

### Test file: [cerulea-node/tests/soak_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/soak_test.rs)

- [ ] **CHN-080** `P1`: Verify in test: Safety holds in every exercise. Liveness returns within 300 seconds of every heal. Commitment continues through node loss, delay, loss and the long delay, and through the loss of any one machine under the placement rule.
- [ ] **CHN-081** `P1`: Verify in test: A partition that leaves fewer than seven of nine equal validators stops commitment and keeps producing blocks on both sides. All nine commit again after the heal.
- [ ] **CHN-082** `P1`: Verify in test: A validator that rejoins after a loss reaches the head from its own store within one minute, and its standing reflects the missed service.
- [ ] **CHN-083** `P1`: Verify in test: The clock exercise runs on a real machine by moving its clock thirty seconds ahead. The other validators keep committing while they hold the threshold. The fast validator seals blocks import refuses, and converges once its clock is corrected.
- [ ] **CHN-084** `P1`: Verify in test: Each exercise writes a record with the heights checked, the weight each committed block gathered, the time to return and the verdicts. The verification record covers layout, routed path, peering, allow-list, licence, production, one chain, sealed authorship, commitment, standing and sizing.
- [ ] **CHN-085** `P1`: Verify in test: Three tenants run beside one another on shared machines with separate control planes, databases, stores, genesis blocks and peer lists. An account of one tenant signs in at the other two and fails. Stopping one tenant leaves the others producing blocks.

---

## [cerulea-node/tests/performance_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/performance_test.rs)

**Requirements (6):**

- [ ] **NFR-001** `P1`: Every performance figure published to a customer is a measured figure from a named run. A target is labelled as a target wherever it appears.
- [ ] **NFR-002** `P2`: The routine class commits in under 400 milliseconds and the financial class in under 800 milliseconds on a private deployment, measured by the finality latency benchmark over fifty runs with mean and range.
- [ ] **NFR-003** `P3`: A private deployment on sixteen cores sustains 20,000 to 30,000 transactions per second under the performance test.
- [ ] **NFR-004** `P1`: The multi-host verification records the block interval, the commit weight and the time to return for every run, and the figures above are refreshed per release.
- [ ] **NFR-005** `P1`: Message volume in the Commit Engine grows in proportion to validator count rather than with its square.
- [ ] **NFR-006** `P1`: The propagation store stays bounded under load. A test runs the store through 300 commitments and requires at most 27 held messages and a flat send rate.

### Test file: [cerulea-node/tests/performance_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/performance_test.rs)

- [ ] **NFR-001** `P1`: Verify in test: Every performance figure published to a customer is a measured figure from a named run. A target is labelled as a target wherever it appears.
- [ ] **NFR-002** `P2`: Verify in test: The routine class commits in under 400 milliseconds and the financial class in under 800 milliseconds on a private deployment, measured by the finality latency benchmark over fifty runs with mean and range.
- [ ] **NFR-003** `P3`: Verify in test: A private deployment on sixteen cores sustains 20,000 to 30,000 transactions per second under the performance test.
- [ ] **NFR-004** `P1`: Verify in test: The multi-host verification records the block interval, the commit weight and the time to return for every run, and the figures above are refreshed per release.
- [ ] **NFR-005** `P1`: Verify in test: Message volume in the Commit Engine grows in proportion to validator count rather than with its square.
- [ ] **NFR-006** `P1`: Verify in test: The propagation store stays bounded under load. A test runs the store through 300 commitments and requires at most 27 held messages and a flat send rate.

### Test file: [cerulea-node/tests/network_bounds_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/network_bounds_test.rs)

- [ ] **NFR-001** `P1`: Verify in test: Every performance figure published to a customer is a measured figure from a named run. A target is labelled as a target wherever it appears.
- [ ] **NFR-002** `P2`: Verify in test: The routine class commits in under 400 milliseconds and the financial class in under 800 milliseconds on a private deployment, measured by the finality latency benchmark over fifty runs with mean and range.
- [ ] **NFR-003** `P3`: Verify in test: A private deployment on sixteen cores sustains 20,000 to 30,000 transactions per second under the performance test.
- [ ] **NFR-004** `P1`: Verify in test: The multi-host verification records the block interval, the commit weight and the time to return for every run, and the figures above are refreshed per release.
- [ ] **NFR-005** `P1`: Verify in test: Message volume in the Commit Engine grows in proportion to validator count rather than with its square.
- [ ] **NFR-006** `P1`: Verify in test: The propagation store stays bounded under load. A test runs the store through 300 commitments and requires at most 27 held messages and a flat send rate.

---

## [cerulea-node/tests/acceptance_suite.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/acceptance_suite.rs)

**Requirements (18):**

- [ ] **ACC-001** `P1`: The chain runs. Three validator processes produce and commit blocks across two epoch boundaries with sealed, verified authorship. A forged block naming the scheduled author is refused on import and the refusal names the fix. Measure: the acceptance suite test for criterion one passes on the release commit.
- [ ] **ACC-002** `P1`: Partitioned execution works. One block carrying transactions across several conflict domains executes in parallel and produces identical per-domain and combined state roots on every node, with one worker and with eight, on a repeated run, while the network commits at every height. Measure: the criterion two test passes.
- [ ] **ACC-003** `P1`: Class thresholds hold. Over one hundred validators the routine domain commits on the fifty-first signature and the constitutional domain on the ninetieth. A routine transaction finalises faster than a constitutional one in the same deployment. A release inside the constitutional window fails naming the blocks remaining, a release at the effective block succeeds and a second release fails. Measure: the criterion three test passes.
- [ ] **ACC-004** `P1`: Custody runs automatically. Over three hundred blocks at a challenge interval of ten, thirty rounds issue, select, answer, verify and move the custody share with no person involved. A validator holding recent history alone misses challenges and its standing falls. An incorrect proof lowers the share and counts a fault. On the five-machine network every challenge is answered. Measure: the criterion four test passes and the multi-host custody record shows answered challenges.
- [ ] **ACC-005** `P1`: The solver produces valid profiles. Every one of the 108 declaration sets yields three to five profiles, every profile passes the fixed limits through the profile inspection and the point inspection, every consequence is a plain sentence and a point below four validators fails. Measure: the criterion five test passes.
- [ ] **ACC-006** `P1`: A non-technical journey completes. A person signs up, answers plain questions, builds the system, deploys to a live result, writes the first record and reads it back, meets no code on any screen and reaches the record through the live application in a browser. Measure: the journey runner passes seven of seven steps and seven of seven cross-service checks against a fresh Cerulea APIs, with Explorer and Dashboard opening with no page error.
- [ ] **ACC-007** `P1`: Every module installs. Every catalogue fragment, the 275 modules of the restored catalogue with the worked example, resolves its dependency closure, merges, validates, installs on its own test chain and runs an action to success or to a precondition refusal carrying the plain sentence beside the rule. Measure: the criterion seven test passes with every fragment counted.
- [ ] **ACC-008** `P1`: Every bridge connects. Each of the seven target network kinds completes a message with proof verification in both directions. The message identifier separates the two directions, a changed sender, position or payload takes its own slot, the commitment covers class and expiry, a message stops being acceptable at expiry and every verifier fault names the fix. Measure: the criterion eight test and the bridge module suite pass.
- [ ] **ACC-009** `P1`: The generated application works. Every collection has working screens, every permission is enforced, bindings are legal, delivery serves the application and offline capture synchronises. Measure: the application runner passes its four groups, screens, permissions, offline and rendering, with no failure.
- [ ] **ACC-010** `P1`: The generated surface works. Every endpoint responds, every webhook delivers and appears in the log, the change stream filters by permission, every proof verifies against the chain and the route gate reaches 246 of 246 manifest routes with no route outside the manifest. Measure: the surface runner passes its three groups and the route coverage check passes over all projects.
- [ ] **ACC-011** `P1`: Cerulea AI acts and reverts. Cerulea AI proposes a patch, the patch passes type validation before it reaches the person, the person applies it, a checkpoint lands, any checkpoint restores in one action, the restore is a checkpoint, selective revert names dependent changes and every checkpoint carries its author. Measure: the intelligence runner passes patch, validation and reversal and the whole intelligence project passes against the local serving model.
- [ ] **ACC-012** `P1`: The manifest is complete. Every group of section 3.3.11 appears with every item, intent reconciliation flags a genuine gap on a seeded project, gap detection names its reasons and every line links to its screen. Measure: the manifest production tests and the Studio manifest view tests pass.
- [ ] **ACC-013** `P1`: Deployment is atomic. A failure at each of the seven stages rolls back every preceding stage and leaves no partial system. Measure: the rollback suite passes for every stage and the stage suites pass, including the real validator process case when a node binary is named.
- [ ] **ACC-014** `P1`: The operator role is bounded. Every operator request naming a customer collection, a customer role or the Blueprint aborts through the permission module with a recorded reason and leaves the record untouched. The five platform duties resolve as permitted. A lapsed licence stops production, and under suspension a record reads back with its proof and the audit log exports with reasons. Measure: the criterion fourteen test passes with the duties permitted and the operator module suite passes.
- [ ] **ACC-015** `P1`: Security passes. All twenty-five controls hold fresh evidence at the release commit, the security project passes, the secret scan over every tracked file finds nothing, the bill of materials covers every repository, two builds produce matching digests and the four chain controls hold passing tests. Measure: the evidence set reads complete, the security runner passes and the scans pass. Controls implemented, certification not held.
- [ ] **ACC-016** `P1`: Testing passes. Every category of section 5.4 runs, the chain crates read 90 percent or more including the consensus crate and the node library, Cerulea APIs reads 90 percent or more on the commit under test, Studio, Explorer and Dashboard read 80 percent or more, and the workspace suite, the format check and the lint over every target pass on the release commit. Measure: the coverage gates pass on the named commits and the chain gate exits clean.
- [ ] **ACC-017** `P1`: The term check passes. No forbidden term appears in scope in any repository: chain, apis, studio, explorer, dashboard, content, scripts, security, test results, docs and the intelligence corpus. Measure: the term check prints its pass line for every repository and the acceptance suite test passes.
- [ ] **ACC-018** `P1`: Recovery works. A snapshot of a deployment restores onto a fresh instance with its keys, its platform rows and its chain state, a record reads back with its proof and block production continues. An exit export writes every record, block, Blueprint version and application file with its digest, and a fresh instance started from the export alone reads the same record with its proof and produces blocks. Measure: the recovery runner passes restoration and export and the backup and export suites pass.

### Test file: [cerulea-node/tests/acceptance_suite.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/acceptance_suite.rs)

- [ ] **ACC-001** `P1`: Verify in test: The chain runs. Three validator processes produce and commit blocks across two epoch boundaries with sealed, verified authorship. A forged block naming the scheduled author is refused on import and the refusal names the fix. Measure: the acceptance suite test for criterion one passes on the release commit.
- [ ] **ACC-002** `P1`: Verify in test: Partitioned execution works. One block carrying transactions across several conflict domains executes in parallel and produces identical per-domain and combined state roots on every node, with one worker and with eight, on a repeated run, while the network commits at every height. Measure: the criterion two test passes.
- [ ] **ACC-003** `P1`: Verify in test: Class thresholds hold. Over one hundred validators the routine domain commits on the fifty-first signature and the constitutional domain on the ninetieth. A routine transaction finalises faster than a constitutional one in the same deployment. A release inside the constitutional window fails naming the blocks remaining, a release at the effective block succeeds and a second release fails. Measure: the criterion three test passes.
- [ ] **ACC-004** `P1`: Verify in test: Custody runs automatically. Over three hundred blocks at a challenge interval of ten, thirty rounds issue, select, answer, verify and move the custody share with no person involved. A validator holding recent history alone misses challenges and its standing falls. An incorrect proof lowers the share and counts a fault. On the five-machine network every challenge is answered. Measure: the criterion four test passes and the multi-host custody record shows answered challenges.
- [ ] **ACC-005** `P1`: Verify in test: The solver produces valid profiles. Every one of the 108 declaration sets yields three to five profiles, every profile passes the fixed limits through the profile inspection and the point inspection, every consequence is a plain sentence and a point below four validators fails. Measure: the criterion five test passes.
- [ ] **ACC-006** `P1`: Verify in test: A non-technical journey completes. A person signs up, answers plain questions, builds the system, deploys to a live result, writes the first record and reads it back, meets no code on any screen and reaches the record through the live application in a browser. Measure: the journey runner passes seven of seven steps and seven of seven cross-service checks against a fresh Cerulea APIs, with Explorer and Dashboard opening with no page error.
- [ ] **ACC-007** `P1`: Verify in test: Every module installs. Every catalogue fragment, the 275 modules of the restored catalogue with the worked example, resolves its dependency closure, merges, validates, installs on its own test chain and runs an action to success or to a precondition refusal carrying the plain sentence beside the rule. Measure: the criterion seven test passes with every fragment counted.
- [ ] **ACC-008** `P1`: Verify in test: Every bridge connects. Each of the seven target network kinds completes a message with proof verification in both directions. The message identifier separates the two directions, a changed sender, position or payload takes its own slot, the commitment covers class and expiry, a message stops being acceptable at expiry and every verifier fault names the fix. Measure: the criterion eight test and the bridge module suite pass.
- [ ] **ACC-009** `P1`: Verify in test: The generated application works. Every collection has working screens, every permission is enforced, bindings are legal, delivery serves the application and offline capture synchronises. Measure: the application runner passes its four groups, screens, permissions, offline and rendering, with no failure.
- [ ] **ACC-010** `P1`: Verify in test: The generated surface works. Every endpoint responds, every webhook delivers and appears in the log, the change stream filters by permission, every proof verifies against the chain and the route gate reaches 246 of 246 manifest routes with no route outside the manifest. Measure: the surface runner passes its three groups and the route coverage check passes over all projects.
- [ ] **ACC-011** `P1`: Verify in test: Cerulea AI acts and reverts. Cerulea AI proposes a patch, the patch passes type validation before it reaches the person, the person applies it, a checkpoint lands, any checkpoint restores in one action, the restore is a checkpoint, selective revert names dependent changes and every checkpoint carries its author. Measure: the intelligence runner passes patch, validation and reversal and the whole intelligence project passes against the local serving model.
- [ ] **ACC-012** `P1`: Verify in test: The manifest is complete. Every group of section 3.3.11 appears with every item, intent reconciliation flags a genuine gap on a seeded project, gap detection names its reasons and every line links to its screen. Measure: the manifest production tests and the Studio manifest view tests pass.
- [ ] **ACC-013** `P1`: Verify in test: Deployment is atomic. A failure at each of the seven stages rolls back every preceding stage and leaves no partial system. Measure: the rollback suite passes for every stage and the stage suites pass, including the real validator process case when a node binary is named.
- [ ] **ACC-014** `P1`: Verify in test: The operator role is bounded. Every operator request naming a customer collection, a customer role or the Blueprint aborts through the permission module with a recorded reason and leaves the record untouched. The five platform duties resolve as permitted. A lapsed licence stops production, and under suspension a record reads back with its proof and the audit log exports with reasons. Measure: the criterion fourteen test passes with the duties permitted and the operator module suite passes.
- [ ] **ACC-015** `P1`: Verify in test: Security passes. All twenty-five controls hold fresh evidence at the release commit, the security project passes, the secret scan over every tracked file finds nothing, the bill of materials covers every repository, two builds produce matching digests and the four chain controls hold passing tests. Measure: the evidence set reads complete, the security runner passes and the scans pass. Controls implemented, certification not held.
- [ ] **ACC-016** `P1`: Verify in test: Testing passes. Every category of section 5.4 runs, the chain crates read 90 percent or more including the consensus crate and the node library, Cerulea APIs reads 90 percent or more on the commit under test, Studio, Explorer and Dashboard read 80 percent or more, and the workspace suite, the format check and the lint over every target pass on the release commit. Measure: the coverage gates pass on the named commits and the chain gate exits clean.
- [ ] **ACC-017** `P1`: Verify in test: The term check passes. No forbidden term appears in scope in any repository: chain, apis, studio, explorer, dashboard, content, scripts, security, test results, docs and the intelligence corpus. Measure: the term check prints its pass line for every repository and the acceptance suite test passes.
- [ ] **ACC-018** `P1`: Verify in test: Recovery works. A snapshot of a deployment restores onto a fresh instance with its keys, its platform rows and its chain state, a record reads back with its proof and block production continues. An exit export writes every record, block, Blueprint version and application file with its digest, and a fresh instance started from the export alone reads the same record with its proof and produces blocks. Measure: the recovery runner passes restoration and export and the backup and export suites pass.

---

