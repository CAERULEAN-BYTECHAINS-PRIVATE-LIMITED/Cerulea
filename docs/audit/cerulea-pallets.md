# Directory Audit: `cerulea-pallets/`

All 19 on-chain pallets: DCF engines (Assurance, Standing, Amendment), Custody, Admission/Registry, Blueprint storage (Schema/State/Evolution), and platform modules.

- **Back to index:** [README.md](file:///C:/Users/bharat/Downloads/Cerulea/docs/audit/README.md)

---

## [cerulea-pallets/pallet-cerulea-schema/src/lib.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-schema/src/lib.rs)

**Requirements (1):**

- [ ] **BLP-025** `P1`: The schema module holds registered types and collections for a deployment, each versioned and content addressed, with the version history per collection and the migration maps between versions.

### Test file: [cerulea-pallets/pallet-cerulea-schema/src/tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-schema/src/tests.rs)

- [ ] **BLP-025** `P1`: Verify in test: The schema module holds registered types and collections for a deployment, each versioned and content addressed, with the version history per collection and the migration maps between versions.

### Test file: [cerulea-pallets/pallet-cerulea-schema/src/call_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-schema/src/call_tests.rs)

- [ ] **BLP-025** `P1`: Verify in test: The schema module holds registered types and collections for a deployment, each versioned and content addressed, with the version history per collection and the migration maps between versions.

### Test file: [cerulea-pallets/pallet-cerulea-schema/src/migrate_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-schema/src/migrate_tests.rs)

- [ ] **BLP-025** `P1`: Verify in test: The schema module holds registered types and collections for a deployment, each versioned and content addressed, with the version history per collection and the migration maps between versions.

---

## [cerulea-pallets/pallet-cerulea-state/src/lib.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-state/src/lib.rs)

**Requirements (4):**

- [ ] **BLP-026** `P1`: The state module holds a generic double map keyed by collection identifier and record key, storing values in the canonical binary encoding. Every write validates against the registered schema before committing. A write failing validation aborts the transaction.
- [ ] **BLP-027** `P1`: Secondary indexes declared in the Blueprint materialise as their own maps, maintained by the same write path. An index is present and correct after every insert, update and delete.
- [ ] **BLP-028** `P1`: Every record carries a proof of inclusion, so any single record proves its own presence without revealing the rest of the state.
- [ ] **BLP-030** `P1`: Privacy classes apply per field rather than per contract. A record in an encrypted collection is unreadable without the role key.

### Test file: [cerulea-pallets/pallet-cerulea-state/src/tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-state/src/tests.rs)

- [ ] **BLP-026** `P1`: Verify in test: The state module holds a generic double map keyed by collection identifier and record key, storing values in the canonical binary encoding. Every write validates against the registered schema before committing. A write failing validation aborts the transaction.
- [ ] **BLP-027** `P1`: Verify in test: Secondary indexes declared in the Blueprint materialise as their own maps, maintained by the same write path. An index is present and correct after every insert, update and delete.
- [ ] **BLP-028** `P1`: Verify in test: Every record carries a proof of inclusion, so any single record proves its own presence without revealing the rest of the state.
- [ ] **BLP-030** `P1`: Verify in test: Privacy classes apply per field rather than per contract. A record in an encrypted collection is unreadable without the role key.

### Test file: [cerulea-pallets/pallet-cerulea-state/src/read_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-state/src/read_tests.rs)

- [ ] **BLP-026** `P1`: Verify in test: The state module holds a generic double map keyed by collection identifier and record key, storing values in the canonical binary encoding. Every write validates against the registered schema before committing. A write failing validation aborts the transaction.
- [ ] **BLP-027** `P1`: Verify in test: Secondary indexes declared in the Blueprint materialise as their own maps, maintained by the same write path. An index is present and correct after every insert, update and delete.
- [ ] **BLP-028** `P1`: Verify in test: Every record carries a proof of inclusion, so any single record proves its own presence without revealing the rest of the state.
- [ ] **BLP-030** `P1`: Verify in test: Privacy classes apply per field rather than per contract. A record in an encrypted collection is unreadable without the role key.

### Test file: [cerulea-pallets/pallet-cerulea-state/src/retention_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-state/src/retention_tests.rs)

- [ ] **BLP-026** `P1`: Verify in test: The state module holds a generic double map keyed by collection identifier and record key, storing values in the canonical binary encoding. Every write validates against the registered schema before committing. A write failing validation aborts the transaction.
- [ ] **BLP-027** `P1`: Verify in test: Secondary indexes declared in the Blueprint materialise as their own maps, maintained by the same write path. An index is present and correct after every insert, update and delete.
- [ ] **BLP-028** `P1`: Verify in test: Every record carries a proof of inclusion, so any single record proves its own presence without revealing the rest of the state.
- [ ] **BLP-030** `P1`: Verify in test: Privacy classes apply per field rather than per contract. A record in an encrypted collection is unreadable without the role key.

---

## [cerulea-pallets/pallet-cerulea-evolution/src/lib.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-evolution/src/lib.rs)

**Requirements (1):**

- [ ] **BLP-029** `P1`: Schema evolution runs as a managed migration with a plan, a dry run, an apply, a verification and a rollback window. A breaking plan requires the structural class threshold.

### Test file: [cerulea-pallets/pallet-cerulea-evolution/src/tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-evolution/src/tests.rs)

- [ ] **BLP-029** `P1`: Verify in test: Schema evolution runs as a managed migration with a plan, a dry run, an apply, a verification and a rollback window. A breaking plan requires the structural class threshold.

### Test file: [cerulea-pallets/pallet-cerulea-evolution/src/lifecycle_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-evolution/src/lifecycle_tests.rs)

- [ ] **BLP-029** `P1`: Verify in test: Schema evolution runs as a managed migration with a plan, a dry run, an apply, a verification and a rollback window. A breaking plan requires the structural class threshold.

### Test file: [cerulea-pallets/pallet-cerulea-evolution/src/transition_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-evolution/src/transition_tests.rs)

- [ ] **BLP-029** `P1`: Verify in test: Schema evolution runs as a managed migration with a plan, a dry run, an apply, a verification and a rollback window. A breaking plan requires the structural class threshold.

---

## [cerulea-pallets/pallet-cerulea-dcf/src/engines/assurance/classes.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/engines/assurance/classes.rs)

**Requirements (1):**

- [ ] **CHN-027** `P1`: The class table above is the starting profile. Class assignment comes from the Blueprint action definition. A domain carrying mixed classes commits at the highest threshold present. The required weight rounds upward.

### Test file: [cerulea-pallets/pallet-cerulea-dcf/src/tests/assurance_engine_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/tests/assurance_engine_tests.rs)

- [ ] **CHN-027** `P1`: Verify in test: The class table above is the starting profile. Class assignment comes from the Blueprint action definition. A domain carrying mixed classes commits at the highest threshold present. The required weight rounds upward.

---

## [cerulea-pallets/pallet-cerulea-dcf/src/engines/assurance/threshold.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/engines/assurance/threshold.rs)

**Requirements (2):**

- [ ] **CHN-028** `P1`: A constitutional change commits and then waits a window of one hundred blocks in the starting profile. The chain releases the change at the first block at or after the effective block with no person acting. A release inside the window fails and names the blocks remaining. A second release of the same change fails.
- [ ] **CHN-029** `P1`: Inspection refuses a class table with a share at or below half the weight, a share above ninety-nine percent, a stricter class at or below a lighter class, or a constitutional class with no window. A table that fails inspection never reaches storage.

### Test file: [cerulea-pallets/pallet-cerulea-dcf/src/tests/assurance_engine_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/tests/assurance_engine_tests.rs)

- [ ] **CHN-028** `P1`: Verify in test: A constitutional change commits and then waits a window of one hundred blocks in the starting profile. The chain releases the change at the first block at or after the effective block with no person acting. A release inside the window fails and names the blocks remaining. A second release of the same change fails.
- [ ] **CHN-029** `P1`: Verify in test: Inspection refuses a class table with a share at or below half the weight, a share above ninety-nine percent, a stricter class at or below a lighter class, or a constitutional class with no window. A table that fails inspection never reaches storage.

---

## [cerulea-pallets/pallet-cerulea-dcf/src/engines/assurance/delay.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/engines/assurance/delay.rs)

**Requirements (1):**

- [ ] **CHN-030** `P1`: A routine transaction finalises before a constitutional transaction in the same block and in the same deployment.

### Test file: [cerulea-pallets/pallet-cerulea-dcf/src/tests/assurance_engine_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/tests/assurance_engine_tests.rs)

- [ ] **CHN-030** `P1`: Verify in test: A routine transaction finalises before a constitutional transaction in the same block and in the same deployment.

---

## [cerulea-pallets/pallet-cerulea-custody/src/lib.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-custody/src/lib.rs)

**Requirements (6):**

- [ ] **CHN-031** `P1`: At a set block interval, ten blocks in the starting profile, the engine mixes a domain separator, the parent block hash and the round number to select one validator and one historical record from the full history since genesis. Every node derives the same challenge without coordination.
- [ ] **CHN-032** `P1`: The challenge appears in the block header as a digest item under the identifier cecu.
- [ ] **CHN-033** `P1`: Every block carries a record root over the records it committed. The state module calls the custody record hook on every insert, update and removal, so every record a block commits enters the custody record tree. The direct custody call requires the root origin.
- [ ] **CHN-034** `P1`: The answer path runs on every validator node. The node reads the entries of the challenged block from its local store, checks them against the record root, builds the inclusion proof, signs the answer with its seal key and submits it within the deadline of three blocks.
- [ ] **CHN-035** `P1`: The chain hashes the record, walks the proof upward with separate domain separators for leaves and nodes, and compares against the record root. A rearranged proof fails.
- [ ] **CHN-036** `P1`: A correct proof inside the deadline raises standing. A missed deadline lowers standing. An incorrect proof lowers standing sharply, records a fault and closes the challenge, so a second answer finds no open challenge.

### Test file: [cerulea-pallets/pallet-cerulea-custody/src/tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-custody/src/tests.rs)

- [ ] **CHN-031** `P1`: Verify in test: At a set block interval, ten blocks in the starting profile, the engine mixes a domain separator, the parent block hash and the round number to select one validator and one historical record from the full history since genesis. Every node derives the same challenge without coordination.
- [ ] **CHN-032** `P1`: Verify in test: The challenge appears in the block header as a digest item under the identifier cecu.
- [ ] **CHN-033** `P1`: Verify in test: Every block carries a record root over the records it committed. The state module calls the custody record hook on every insert, update and removal, so every record a block commits enters the custody record tree. The direct custody call requires the root origin.
- [ ] **CHN-034** `P1`: Verify in test: The answer path runs on every validator node. The node reads the entries of the challenged block from its local store, checks them against the record root, builds the inclusion proof, signs the answer with its seal key and submits it within the deadline of three blocks.
- [ ] **CHN-035** `P1`: Verify in test: The chain hashes the record, walks the proof upward with separate domain separators for leaves and nodes, and compares against the record root. A rearranged proof fails.
- [ ] **CHN-036** `P1`: Verify in test: A correct proof inside the deadline raises standing. A missed deadline lowers standing. An incorrect proof lowers standing sharply, records a fault and closes the challenge, so a second answer finds no open challenge.

### Test file: [cerulea-pallets/pallet-cerulea-custody/src/tests_reject.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-custody/src/tests_reject.rs)

- [ ] **CHN-031** `P1`: Verify in test: At a set block interval, ten blocks in the starting profile, the engine mixes a domain separator, the parent block hash and the round number to select one validator and one historical record from the full history since genesis. Every node derives the same challenge without coordination.
- [ ] **CHN-032** `P1`: Verify in test: The challenge appears in the block header as a digest item under the identifier cecu.
- [ ] **CHN-033** `P1`: Verify in test: Every block carries a record root over the records it committed. The state module calls the custody record hook on every insert, update and removal, so every record a block commits enters the custody record tree. The direct custody call requires the root origin.
- [ ] **CHN-034** `P1`: Verify in test: The answer path runs on every validator node. The node reads the entries of the challenged block from its local store, checks them against the record root, builds the inclusion proof, signs the answer with its seal key and submits it within the deadline of three blocks.
- [ ] **CHN-035** `P1`: Verify in test: The chain hashes the record, walks the proof upward with separate domain separators for leaves and nodes, and compares against the record root. A rearranged proof fails.
- [ ] **CHN-036** `P1`: Verify in test: A correct proof inside the deadline raises standing. A missed deadline lowers standing. An incorrect proof lowers standing sharply, records a fault and closes the challenge, so a second answer finds no open challenge.

---

## [cerulea-pallets/pallet-cerulea-dcf/src/engines/standing/score.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/engines/standing/score.rs)

**Requirements (2):**

- [ ] **CHN-038** `P1`: The Trust Score of a public-access validator is 40 percent standing accumulated through service, 30 percent measured operational performance, 20 percent custody proof and 10 percent verification sampling.
- [ ] **CHN-039** `P1`: The Trust Score of a private chain validator is 35 percent role weight, 25 percent credential attestation, 25 percent measured performance and 15 percent custody proof.

### Test file: [cerulea-pallets/pallet-cerulea-dcf/src/tests/trust_score_stability_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/tests/trust_score_stability_tests.rs)

- [ ] **CHN-038** `P1`: Verify in test: The Trust Score of a public-access validator is 40 percent standing accumulated through service, 30 percent measured operational performance, 20 percent custody proof and 10 percent verification sampling.
- [ ] **CHN-039** `P1`: Verify in test: The Trust Score of a private chain validator is 35 percent role weight, 25 percent credential attestation, 25 percent measured performance and 15 percent custody proof.

### Test file: [cerulea-pallets/pallet-cerulea-dcf/src/tests/coverage_engines_exact_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/tests/coverage_engines_exact_tests.rs)

- [ ] **CHN-038** `P1`: Verify in test: The Trust Score of a public-access validator is 40 percent standing accumulated through service, 30 percent measured operational performance, 20 percent custody proof and 10 percent verification sampling.
- [ ] **CHN-039** `P1`: Verify in test: The Trust Score of a private chain validator is 35 percent role weight, 25 percent credential attestation, 25 percent measured performance and 15 percent custody proof.

---

## [cerulea-pallets/pallet-cerulea-dcf/src/engines/standing/accumulate.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/engines/standing/accumulate.rs)

**Requirements (1):**

- [ ] **CHN-040** `P1`: A new validator enters at zero standing and rises through proven custody, correct authoring, timely voting and accurate verification sampling over a ramp of 180 epochs. An epoch counts once, and only where every service condition held.

### Test file: [cerulea-pallets/pallet-cerulea-dcf/src/tests/coverage_engines_exact_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/tests/coverage_engines_exact_tests.rs)

- [ ] **CHN-040** `P1`: Verify in test: A new validator enters at zero standing and rises through proven custody, correct authoring, timely voting and accurate verification sampling over a ramp of 180 epochs. An epoch counts once, and only where every service condition held.

---

## [cerulea-pallets/pallet-cerulea-dcf/src/engines/standing/decay.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/engines/standing/decay.rs)

**Requirements (1):**

- [ ] **CHN-041** `P1`: Verification sampling re-executes a randomly drawn sample of recent transactions. The draw reads the block hash and the round number. Agreement raises standing. Catching a genuine fault raises standing at five times the gain of an agreement.

### Test file: [cerulea-pallets/pallet-cerulea-dcf/src/tests/coverage_engines_exact_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/tests/coverage_engines_exact_tests.rs)

- [ ] **CHN-041** `P1`: Verify in test: Verification sampling re-executes a randomly drawn sample of recent transactions. The draw reads the block hash and the round number. Agreement raises standing. Catching a genuine fault raises standing at five times the gain of an agreement.

---

## [cerulea-pallets/pallet-cerulea-dcf/src/engines/standing/sampling.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/engines/standing/sampling.rs)

**Requirements (1):**

- [ ] **CHN-042** `P1`: Two idle epochs cost nothing. Every idle epoch past that removes five percent of the remaining standing. A validator drifting below the standing floor loses the seat.

### Test file: [cerulea-pallets/pallet-cerulea-dcf/src/tests/coverage_engines_exact_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/tests/coverage_engines_exact_tests.rs)

- [ ] **CHN-042** `P1`: Verify in test: Two idle epochs cost nothing. Every idle epoch past that removes five percent of the remaining standing. A validator drifting below the standing floor loses the seat.

---

## [cerulea-pallets/pallet-cerulea-dcf/src/engines/standing/equivocation.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/engines/standing/equivocation.rs)

**Requirements (1):**

- [ ] **CHN-043** `P1`: Proven misconduct returns standing to zero. Rebuilding takes the months that accumulation took.

### Test file: [cerulea-pallets/pallet-cerulea-dcf/src/tests/equivocation_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/tests/equivocation_tests.rs)

- [ ] **CHN-043** `P1`: Verify in test: Proven misconduct returns standing to zero. Rebuilding takes the months that accumulation took.

---

## [cerulea-pallets/pallet-cerulea-dcf/src/engines/standing/reset.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/engines/standing/reset.rs)

**Requirements (1):**

- [ ] **CHN-044** `P1`: The epoch weight interface answers the frozen Trust Score share of each validator, and Explorer and Dashboard read it.

### Test file: [cerulea-pallets/pallet-cerulea-dcf/src/tests/validator_lifecycle_edge_case_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/tests/validator_lifecycle_edge_case_tests.rs)

- [ ] **CHN-044** `P1`: Verify in test: The epoch weight interface answers the frozen Trust Score share of each validator, and Explorer and Dashboard read it.

---

## [cerulea-pallets/pallet-cerulea-dcf/src/engines/standing/intelligence.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/engines/standing/intelligence.rs)

**Requirements (4):**

- [ ] **CHN-086** `P3`: Deployments running Cerulea Intelligence on their own validators may enable an additional scoring contribution based on served inference work. The module stays off by default behind a build feature.
- [ ] **CHN-087** `P3`: The contribution stays absent unless determinism is proven: two validators running the same task produce identical bytes with pinned weights, a fixed seed, fixed-point arithmetic and a pinned runtime.
- [ ] **CHN-088** `P3`: Tasks come from real Cerulea Intelligence workload. A generated task carries no contribution. A result is accepted provisionally, any validator challenges inside a window, a randomly drawn committee re-executes, and the losing side carries the penalty.
- [ ] **CHN-089** `P3`: The contribution reports a share of one. A raw result above the ceiling holds at the ceiling, raises the fault count of that validator and reports the event.

### Test file: [cerulea-pallets/pallet-cerulea-dcf/src/tests/coverage_engines_exact_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/tests/coverage_engines_exact_tests.rs)

- [ ] **CHN-086** `P3`: Verify in test: Deployments running Cerulea Intelligence on their own validators may enable an additional scoring contribution based on served inference work. The module stays off by default behind a build feature.
- [ ] **CHN-087** `P3`: Verify in test: The contribution stays absent unless determinism is proven: two validators running the same task produce identical bytes with pinned weights, a fixed seed, fixed-point arithmetic and a pinned runtime.
- [ ] **CHN-088** `P3`: Verify in test: Tasks come from real Cerulea Intelligence workload. A generated task carries no contribution. A result is accepted provisionally, any validator challenges inside a window, a randomly drawn committee re-executes, and the losing side carries the penalty.
- [ ] **CHN-089** `P3`: Verify in test: The contribution reports a share of one. A raw result above the ceiling holds at the ceiling, raises the fault count of that validator and reports the event.

---

## [cerulea-pallets/pallet-cerulea-dcf/src/engines/amendment/policies.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/engines/amendment/policies.rs)

**Requirements (1):**

- [ ] **CHN-050** `P1`: A deployment profile is expressed as eight policies: admission, rotation, authoring, assurance, eligibility, penalty, reward and amendment. The Amendment Engine governs changes to the first seven. The eighth governs itself.

### Test file: [cerulea-pallets/pallet-cerulea-dcf/src/tests/parameter_governance_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/tests/parameter_governance_tests.rs)

- [ ] **CHN-050** `P1`: Verify in test: A deployment profile is expressed as eight policies: admission, rotation, authoring, assurance, eligibility, penalty, reward and amendment. The Amendment Engine governs changes to the first seven. The eighth governs itself.

---

## [cerulea-pallets/pallet-cerulea-dcf/src/engines/amendment/limits.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/engines/amendment/limits.rs)

**Requirements (2):**

- [ ] **CHN-051** `P1`: Every change needs the authority the amendment policy names, the quorum it names and the delay it names. An amendment carries the quorum and the delay in force at the moment it opened, so no change lowers its own bar.
- [ ] **CHN-052** `P1`: The solver takes five plain-language declarations: instant confirmation against maximum certainty, how many organisations run infrastructure, the cost of one wrong record, whether the system keeps serving during a network split and how long records must remain provable.

### Test file: [cerulea-pallets/pallet-cerulea-dcf/src/tests/consensus_invariant_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/tests/consensus_invariant_tests.rs)

- [ ] **CHN-051** `P1`: Verify in test: Every change needs the authority the amendment policy names, the quorum it names and the delay it names. An amendment carries the quorum and the delay in force at the moment it opened, so no change lowers its own bar.
- [ ] **CHN-052** `P1`: Verify in test: The solver takes five plain-language declarations: instant confirmation against maximum certainty, how many organisations run infrastructure, the cost of one wrong record, whether the system keeps serving during a network split and how long records must remain provable.

---

## [cerulea-pallets/pallet-cerulea-dcf/src/engines/amendment/solver.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/engines/amendment/solver.rs)

**Requirements (2):**

- [ ] **CHN-053** `P1`: The solver searches the parameter space, checks every candidate against the fixed limits and returns three to five valid profiles with their consequences in plain sentences. A profile that would cross a fixed limit never appears. A point below four validators fails inspection.
- [ ] **CHN-054** `P1`: The fixed limits are the fault bound, the timing assumption and the partition choice. A profile states which side of the partition choice it takes.

### Test file: [cerulea-pallets/pallet-cerulea-dcf/src/tests/coverage_calls_governance_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/tests/coverage_calls_governance_tests.rs)

- [ ] **CHN-053** `P1`: Verify in test: The solver searches the parameter space, checks every candidate against the fixed limits and returns three to five valid profiles with their consequences in plain sentences. A profile that would cross a fixed limit never appears. A point below four validators fails inspection.
- [ ] **CHN-054** `P1`: Verify in test: The fixed limits are the fault bound, the timing assumption and the partition choice. A profile states which side of the partition choice it takes.

---

## [cerulea-pallets/pallet-cerulea-dcf/src/engines/amendment/amend.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/engines/amendment/amend.rs)

**Requirements (2):**

- [ ] **CHN-055** `P1`: The solver is a pure function. The same call answers a chain query and an off- chain question, so a customer sees the profiles the chain would accept.
- [ ] **CHN-056** `P1`: Moving toward one goal shows at once what recedes, with the reason written out.

### Test file: [cerulea-pallets/pallet-cerulea-dcf/src/tests/parameter_governance_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/tests/parameter_governance_tests.rs)

- [ ] **CHN-055** `P1`: Verify in test: The solver is a pure function. The same call answers a chain query and an off- chain question, so a customer sees the profiles the chain would accept.
- [ ] **CHN-056** `P1`: Verify in test: Moving toward one goal shows at once what recedes, with the reason written out.

---

## [cerulea-pallets/pallet-cerulea-registry/src/lib.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-registry/src/lib.rs)

**Requirements (2):**

- [ ] **CHN-015** `P1`: The commit weight of a validator is its frozen Trust Score share at the epoch boundary, scaled to the commit scale. Stake enters no part of the weight. Every genesis validator starts at the same share. A set with a zero total carries an even split.
- [ ] **CHN-024** `P1`: A reserved validator peer stays connected. A banned reserved peer is restored after a wait that doubles to one minute and resets after ten quiet minutes.

### Test file: [cerulea-pallets/pallet-cerulea-registry/src/tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-registry/src/tests.rs)

- [ ] **CHN-015** `P1` *(tagged in test)*: Verify in test: The commit weight of a validator is its frozen Trust Score share at the epoch boundary, scaled to the commit scale. Stake enters no part of the weight. Every genesis validator starts at the same share. A set with a zero total carries an even split.
- [ ] **CHN-024** `P1`: Verify in test: A reserved validator peer stays connected. A banned reserved peer is restored after a wait that doubles to one minute and resets after ten quiet minutes.

### Test file: [cerulea-pallets/pallet-cerulea-registry/src/coverage_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-registry/src/coverage_tests.rs)

- [ ] **CHN-015** `P1`: Verify in test: The commit weight of a validator is its frozen Trust Score share at the epoch boundary, scaled to the commit scale. Stake enters no part of the weight. Every genesis validator starts at the same share. A set with a zero total carries an even split.
- [ ] **CHN-024** `P1`: Verify in test: A reserved validator peer stays connected. A banned reserved peer is restored after a wait that doubles to one minute and resets after ten quiet minutes.

---

## [cerulea-pallets/pallet-cerulea-registry/src/engines/admission/public.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-registry/src/engines/admission/public.rs)

**Requirements (1):**

- [ ] **CHN-045** `P1`: Admission runs continuously. A validator holds a seat while meeting every condition. Losing a condition triggers demotion at the next epoch boundary. Misconduct that breaks safety removes the seat at once.

### Test file: [cerulea-pallets/pallet-cerulea-registry/src/tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-registry/src/tests.rs)

- [ ] **CHN-045** `P1`: Verify in test: Admission runs continuously. A validator holds a seat while meeting every condition. Losing a condition triggers demotion at the next epoch boundary. Misconduct that breaks safety removes the seat at once.

---

## [cerulea-pallets/pallet-cerulea-registry/src/engines/admission/private.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-registry/src/engines/admission/private.rs)

**Requirements (1):**

- [ ] **CHN-046** `P1`: Public-access admission requires a registrar-confirmed legal identity, an active Cerulea validator licence carrying the public-access class, proven storage of the full history and a machine answering challenges within deadline.

### Test file: [cerulea-pallets/pallet-cerulea-registry/src/tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-registry/src/tests.rs)

- [ ] **CHN-046** `P1`: Verify in test: Public-access admission requires a registrar-confirmed legal identity, an active Cerulea validator licence carrying the public-access class, proven storage of the full history and a machine answering challenges within deadline.

---

## [cerulea-pallets/pallet-cerulea-registry/src/engines/admission/licence.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-registry/src/engines/admission/licence.rs)

**Requirements (1):**

- [ ] **CHN-047** `P1`: Private admission is governance-controlled with the approvals and credentials the deploying organisation sets. A chain that names no licence key admits validators through governance alone.

### Test file: [cerulea-pallets/pallet-cerulea-registry/src/tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-registry/src/tests.rs)

- [ ] **CHN-047** `P1`: Verify in test: Private admission is governance-controlled with the approvals and credentials the deploying organisation sets. A chain that names no licence key admits validators through governance alone.

### Test file: [cerulea-pallets/pallet-cerulea-tier/src/tests/licence_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-tier/src/tests/licence_tests.rs)

- [ ] **CHN-047** `P1`: Verify in test: Private admission is governance-controlled with the approvals and credentials the deploying organisation sets. A chain that names no licence key admits validators through governance alone.

---

## [cerulea-pallets/pallet-cerulea-registry/src/engines/admission/exit.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-registry/src/engines/admission/exit.rs)

**Requirements (2):**

- [ ] **CHN-048** `P1`: The engine verifies the licence attestation on chain through the validator licence call. It checks the signature, the window, the nonce and the class. No external call occurs during block production. A replayed attestation revives no withdrawn licence. An expired attestation is refused at install.
- [ ] **CHN-049** `P1`: Exit conditions are standing below the floor, uptime below the floor, participation below the floor, a lapsed licence and proven misconduct.

### Test file: [cerulea-pallets/pallet-cerulea-registry/src/tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-registry/src/tests.rs)

- [ ] **CHN-048** `P1`: Verify in test: The engine verifies the licence attestation on chain through the validator licence call. It checks the signature, the window, the nonce and the class. No external call occurs during block production. A replayed attestation revives no withdrawn licence. An expired attestation is refused at install.
- [ ] **CHN-049** `P1`: Verify in test: Exit conditions are standing below the floor, uptime below the floor, participation below the floor, a lapsed licence and proven misconduct.

---

## [cerulea-pallets/pallet-cerulea-collections/src/lib.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-collections/src/lib.rs)

**Requirements (1):**

- [ ] **CHN-057** `P1`: Every write to state resolves permission first, validates against the schema, writes the record and maintains every declared index. A failure at any step aborts the whole transaction.

### Test file: [cerulea-pallets/pallet-cerulea-collections/src/tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-collections/src/tests.rs)

- [ ] **CHN-057** `P1`: Verify in test: Every write to state resolves permission first, validates against the schema, writes the record and maintains every declared index. A failure at any step aborts the whole transaction.

### Test file: [cerulea-pallets/pallet-cerulea-collections/src/privacy_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-collections/src/privacy_tests.rs)

- [ ] **CHN-057** `P1`: Verify in test: Every write to state resolves permission first, validates against the schema, writes the record and maintains every declared index. A failure at any step aborts the whole transaction.

---

## [cerulea-pallets/pallet-cerulea-identity/src/lib.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-identity/src/lib.rs)

**Requirements (1):**

- [ ] **CHN-058** `P1`: A denied read or write aborts with a reason the interface presents in plain language. A delegation past its expiry resolves to denied.

### Test file: [cerulea-pallets/pallet-cerulea-identity/src/tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-identity/src/tests.rs)

- [ ] **CHN-058** `P1`: Verify in test: A denied read or write aborts with a reason the interface presents in plain language. A delegation past its expiry resolves to denied.

### Test file: [cerulea-pallets/pallet-cerulea-identity/src/registry_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-identity/src/registry_tests.rs)

- [ ] **CHN-058** `P1`: Verify in test: A denied read or write aborts with a reason the interface presents in plain language. A delegation past its expiry resolves to denied.

---

## [cerulea-pallets/pallet-cerulea-permission/src/lib.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-permission/src/lib.rs)

**Requirements (1):**

- [ ] **CHN-059** `P1`: A workflow failing part way runs its compensating steps in reverse order. A rule failure returns the plain sentence the person wrote.

### Test file: [cerulea-pallets/pallet-cerulea-permission/src/tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-permission/src/tests.rs)

- [ ] **CHN-059** `P1`: Verify in test: A workflow failing part way runs its compensating steps in reverse order. A rule failure returns the plain sentence the person wrote.

### Test file: [cerulea-pallets/pallet-cerulea-permission/src/matrix_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-permission/src/matrix_tests.rs)

- [ ] **CHN-059** `P1`: Verify in test: A workflow failing part way runs its compensating steps in reverse order. A rule failure returns the plain sentence the person wrote.

---

## [cerulea-pallets/pallet-cerulea-logic/src/lib.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-logic/src/lib.rs)

**Requirements (1):**

- [ ] **CHN-060** `P1`: Governance covers schema changes, permission changes, policy amendments, validator set changes and upgrade approval. A vote by a non-validator is refused.

### Test file: [cerulea-pallets/pallet-cerulea-logic/src/tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-logic/src/tests.rs)

- [ ] **CHN-060** `P1`: Verify in test: Governance covers schema changes, permission changes, policy amendments, validator set changes and upgrade approval. A vote by a non-validator is refused.

### Test file: [cerulea-pallets/pallet-cerulea-logic/src/effects_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-logic/src/effects_tests.rs)

- [ ] **CHN-060** `P1`: Verify in test: Governance covers schema changes, permission changes, policy amendments, validator set changes and upgrade approval. A vote by a non-validator is refused.

---

## [cerulea-pallets/pallet-cerulea-logic/src/evm_substrate.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-logic/src/evm_substrate.rs)

**Requirements (3):**

- [ ] **AMF-004** `P1`: The Execution Engine compares every state access against the manifest during execution. An access outside the manifest aborts that transaction alone and leaves the rest of the block untouched.
- [ ] **AMF-005** `P1`: A transaction body that reads a guard refusal as a value and reports success is still aborted. The domain runner reads the verdict the guard holds, and the writes of that call roll back.
- [ ] **AMF-006** `P1`: The manifest is a contract rather than a hint. Code running on the WebAssembly or Ethereum Virtual Machine substrate meets the same enforcement.

### Test file: [cerulea-pallets/pallet-cerulea-logic/src/evm_substrate.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-logic/src/evm_substrate.rs)

- [ ] **AMF-004** `P1` *(tagged in test)*: Verify in test: The Execution Engine compares every state access against the manifest during execution. An access outside the manifest aborts that transaction alone and leaves the rest of the block untouched.
- [ ] **AMF-005** `P1` *(tagged in test)*: Verify in test: A transaction body that reads a guard refusal as a value and reports success is still aborted. The domain runner reads the verdict the guard holds, and the writes of that call roll back.
- [ ] **AMF-006** `P1` *(tagged in test)*: Verify in test: The manifest is a contract rather than a hint. Code running on the WebAssembly or Ethereum Virtual Machine substrate meets the same enforcement.

---

## [cerulea-pallets/pallet-cerulea-logic/src/wasm_substrate.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-logic/src/wasm_substrate.rs)

**Requirements (3):**

- [ ] **AMF-004** `P1`: The Execution Engine compares every state access against the manifest during execution. An access outside the manifest aborts that transaction alone and leaves the rest of the block untouched.
- [ ] **AMF-005** `P1`: A transaction body that reads a guard refusal as a value and reports success is still aborted. The domain runner reads the verdict the guard holds, and the writes of that call roll back.
- [ ] **AMF-006** `P1`: The manifest is a contract rather than a hint. Code running on the WebAssembly or Ethereum Virtual Machine substrate meets the same enforcement.

### Test file: [cerulea-pallets/pallet-cerulea-logic/src/wasm_substrate.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-logic/src/wasm_substrate.rs)

- [ ] **AMF-004** `P1`: Verify in test: The Execution Engine compares every state access against the manifest during execution. An access outside the manifest aborts that transaction alone and leaves the rest of the block untouched.
- [ ] **AMF-005** `P1` *(tagged in test)*: Verify in test: A transaction body that reads a guard refusal as a value and reports success is still aborted. The domain runner reads the verdict the guard holds, and the writes of that call roll back.
- [ ] **AMF-006** `P1` *(tagged in test)*: Verify in test: The manifest is a contract rather than a hint. Code running on the WebAssembly or Ethereum Virtual Machine substrate meets the same enforcement.

---

## [cerulea-pallets/pallet-cerulea-workflow/src/lib.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-workflow/src/lib.rs)

**Requirements (1):**

- [ ] **CHN-061** `P1`: A migration rolls back cleanly inside its window. An existing integration continues to function after a version transition. A breaking plan states the break and requires the structural threshold.

### Test file: [cerulea-pallets/pallet-cerulea-workflow/src/tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-workflow/src/tests.rs)

- [ ] **CHN-061** `P1`: Verify in test: A migration rolls back cleanly inside its window. An existing integration continues to function after a version transition. A breaking plan states the break and requires the structural threshold.

### Test file: [cerulea-pallets/pallet-cerulea-workflow/src/machine_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-workflow/src/machine_tests.rs)

- [ ] **CHN-061** `P1`: Verify in test: A migration rolls back cleanly inside its window. An existing integration continues to function after a version transition. A breaking plan states the break and requires the structural threshold.

---

## [cerulea-pallets/pallet-cerulea-rules/src/lib.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-rules/src/lib.rs)

**Requirements (1):**

- [ ] **CHN-062** `P1`: The bridge module ships one verifier per target network kind for Ethereum Virtual Machine networks and rollups, Cosmos, Solana, Polkadot, Avalanche and Bitcoin. A message whose proof fails is rejected. A message replays once and is rejected on the second attempt. A message stops being acceptable at its expiry. Every verifier fault names the fix.

### Test file: [cerulea-pallets/pallet-cerulea-rules/src/tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-rules/src/tests.rs)

- [ ] **CHN-062** `P1`: Verify in test: The bridge module ships one verifier per target network kind for Ethereum Virtual Machine networks and rollups, Cosmos, Solana, Polkadot, Avalanche and Bitcoin. A message whose proof fails is rejected. A message replays once and is rejected on the second attempt. A message stops being acceptable at its expiry. Every verifier fault names the fix.

### Test file: [cerulea-pallets/pallet-cerulea-rules/src/registry_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-rules/src/registry_tests.rs)

- [ ] **CHN-062** `P1`: Verify in test: The bridge module ships one verifier per target network kind for Ethereum Virtual Machine networks and rollups, Cosmos, Solana, Polkadot, Avalanche and Bitcoin. A message whose proof fails is rejected. A message replays once and is rejected on the second attempt. A message stops being acceptable at its expiry. Every verifier fault names the fix.

---

## [cerulea-pallets/pallet-cerulea-governance/src/lib.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-governance/src/lib.rs)

**Requirements (1):**

- [ ] **CHN-063** `P1`: A privacy class change re-encrypts the affected records and rotates keys.

### Test file: [cerulea-pallets/pallet-cerulea-governance/src/tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-governance/src/tests.rs)

- [ ] **CHN-063** `P1`: Verify in test: A privacy class change re-encrypts the affected records and rotates keys.

### Test file: [cerulea-pallets/pallet-cerulea-governance/src/flow_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-governance/src/flow_tests.rs)

- [ ] **CHN-063** `P1`: Verify in test: A privacy class change re-encrypts the affected records and rotates keys.

---

## [cerulea-pallets/pallet-cerulea-bridge/src/lib.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-bridge/src/lib.rs)

**Requirements (1):**

- [ ] **CHN-064** `P1`: The tier module verifies the licence while it builds the genesis, so the chain starts under a verified licence, and suspension stops block production while every record stays readable and exportable.

### Test file: [cerulea-pallets/pallet-cerulea-bridge/src/tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-bridge/src/tests.rs)

- [ ] **CHN-064** `P1`: Verify in test: The tier module verifies the licence while it builds the genesis, so the chain starts under a verified licence, and suspension stops block production while every record stays readable and exportable.

### Test file: [cerulea-pallets/pallet-cerulea-bridge/src/tests_calls.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-bridge/src/tests_calls.rs)

- [ ] **CHN-064** `P1`: Verify in test: The tier module verifies the licence while it builds the genesis, so the chain starts under a verified licence, and suspension stops block production while every record stays readable and exportable.

### Test file: [cerulea-pallets/pallet-cerulea-bridge/src/tests_verifiers.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-bridge/src/tests_verifiers.rs)

- [ ] **CHN-064** `P1`: Verify in test: The tier module verifies the licence while it builds the genesis, so the chain starts under a verified licence, and suspension stops block production while every record stays readable and exportable.

---

## [cerulea-pallets/pallet-cerulea-oracle/src/lib.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-oracle/src/lib.rs)

**Requirements (1):**

- [ ] **CHN-065** `P1`: Every emitted event appears in the audit log with its actor. Correction happens through a compensating event rather than a change to history.

### Test file: [cerulea-pallets/pallet-cerulea-oracle/src/tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-oracle/src/tests.rs)

- [ ] **CHN-065** `P1`: Verify in test: Every emitted event appears in the audit log with its actor. Correction happens through a compensating event rather than a change to history.

### Test file: [cerulea-pallets/pallet-cerulea-oracle/src/round_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-oracle/src/round_tests.rs)

- [ ] **CHN-065** `P1`: Verify in test: Every emitted event appears in the audit log with its actor. Correction happens through a compensating event rather than a change to history.

---

## [cerulea-pallets/pallet-cerulea-audit/src/lib.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-audit/src/lib.rs)

**Requirements (1):**

- [ ] **CHN-066** `P1`: Three accounts administer a deployment: the account that installed the Blueprint, an active Cerulea operator of the deployment and the account holding the control plane key. The control plane key rotates signed by the current key or by the root origin.

### Test file: [cerulea-pallets/pallet-cerulea-audit/src/tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-audit/src/tests.rs)

- [ ] **CHN-066** `P1`: Verify in test: Three accounts administer a deployment: the account that installed the Blueprint, an active Cerulea operator of the deployment and the account holding the control plane key. The control plane key rotates signed by the current key or by the root origin.

### Test file: [cerulea-pallets/pallet-cerulea-audit/src/log_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-audit/src/log_tests.rs)

- [ ] **CHN-066** `P1`: Verify in test: Three accounts administer a deployment: the account that installed the Blueprint, an active Cerulea operator of the deployment and the account holding the control plane key. The control plane key rotates signed by the current key or by the root origin.

---

## [cerulea-pallets/pallet-cerulea-operator/src/lib.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-operator/src/lib.rs)

**Requirements (3):**

- [ ] **CHN-067** `P1`: The Cerulea operator role performs platform version upgrade and downgrade, licence verification, suspension of block production on licence lapse and the push of platform updates. The role holds no read access to customer records, no write access to customer data, no permission over customer governance and no ability to alter the Blueprint.
- [ ] **CHN-068** `P1`: The permission module enforces the operator limits on chain. An operator action outside scope aborts, lands in the record with its reason and leaves the customer record untouched. The five platform duties of the operator resolve as permitted, through a reserved platform scope the permission module recognises.
- [ ] **CHN-069** `P1`: Every operator action appears in the customer audit log with actor, time and reason. The root origin or an active operator appoints and retires an operator.

### Test file: [cerulea-pallets/pallet-cerulea-operator/src/tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-operator/src/tests.rs)

- [ ] **CHN-067** `P1`: Verify in test: The Cerulea operator role performs platform version upgrade and downgrade, licence verification, suspension of block production on licence lapse and the push of platform updates. The role holds no read access to customer records, no write access to customer data, no permission over customer governance and no ability to alter the Blueprint.
- [ ] **CHN-068** `P1`: Verify in test: The permission module enforces the operator limits on chain. An operator action outside scope aborts, lands in the record with its reason and leaves the customer record untouched. The five platform duties of the operator resolve as permitted, through a reserved platform scope the permission module recognises.
- [ ] **CHN-069** `P1`: Verify in test: Every operator action appears in the customer audit log with actor, time and reason. The root origin or an active operator appoints and retires an operator.

### Test file: [cerulea-pallets/pallet-cerulea-operator/src/scope_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-operator/src/scope_tests.rs)

- [ ] **CHN-067** `P1`: Verify in test: The Cerulea operator role performs platform version upgrade and downgrade, licence verification, suspension of block production on licence lapse and the push of platform updates. The role holds no read access to customer records, no write access to customer data, no permission over customer governance and no ability to alter the Blueprint.
- [ ] **CHN-068** `P1`: Verify in test: The permission module enforces the operator limits on chain. An operator action outside scope aborts, lands in the record with its reason and leaves the customer record untouched. The five platform duties of the operator resolve as permitted, through a reserved platform scope the permission module recognises.
- [ ] **CHN-069** `P1`: Verify in test: Every operator action appears in the customer audit log with actor, time and reason. The root origin or an active operator appoints and retires an operator.

---

## [cerulea-pallets/pallet-cerulea-relayer/src/lib.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-relayer/src/lib.rs)

**Requirements (2):**

- [ ] **API-049** `P1`: Sponsor registration, quota, account limits, action limits, throttle and release come from an account that administers the deployment, and every lookup is scoped to that deployment.
- [ ] **API-050** `P1`: Cerulea APIs issues a signed licence attestation per deployment and per public- access validator with an ed25519 key, carrying the tier, the sequence, a nonce and an expiry of at most 366 days. The public key is published at a route the chain specification reads.

### Test file: [cerulea-pallets/pallet-cerulea-relayer/src/tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-relayer/src/tests.rs)

- [ ] **API-049** `P1`: Verify in test: Sponsor registration, quota, account limits, action limits, throttle and release come from an account that administers the deployment, and every lookup is scoped to that deployment.
- [ ] **API-050** `P1`: Verify in test: Cerulea APIs issues a signed licence attestation per deployment and per public- access validator with an ed25519 key, carrying the tier, the sequence, a nonce and an expiry of at most 366 days. The public key is published at a route the chain specification reads.

### Test file: [cerulea-pallets/pallet-cerulea-relayer/src/relay_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-relayer/src/relay_tests.rs)

- [ ] **API-049** `P1`: Verify in test: Sponsor registration, quota, account limits, action limits, throttle and release come from an account that administers the deployment, and every lookup is scoped to that deployment.
- [ ] **API-050** `P1`: Verify in test: Cerulea APIs issues a signed licence attestation per deployment and per public- access validator with an ed25519 key, carrying the tier, the sequence, a nonce and an expiry of at most 366 days. The public key is published at a route the chain specification reads.

---

## [cerulea-pallets/pallet-cerulea-tier/src/lib.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-tier/src/lib.rs)

**Requirements (2):**

- [ ] **CHN-047** `P1`: Private admission is governance-controlled with the approvals and credentials the deploying organisation sets. A chain that names no licence key admits validators through governance alone.
- [ ] **NFR-012** `P1`: A deployment under a lapsed licence stays readable and exportable.

### Test file: [cerulea-pallets/pallet-cerulea-tier/src/tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-tier/src/tests.rs)

- [ ] **CHN-047** `P1`: Verify in test: Private admission is governance-controlled with the approvals and credentials the deploying organisation sets. A chain that names no licence key admits validators through governance alone.
- [ ] **NFR-012** `P1`: Verify in test: A deployment under a lapsed licence stays readable and exportable.

### Test file: [cerulea-pallets/pallet-cerulea-tier/src/tests/licence_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-tier/src/tests/licence_tests.rs)

- [ ] **CHN-047** `P1`: Verify in test: Private admission is governance-controlled with the approvals and credentials the deploying organisation sets. A chain that names no licence key admits validators through governance alone.
- [ ] **NFR-012** `P1`: Verify in test: A deployment under a lapsed licence stays readable and exportable.

### Test file: [cerulea-pallets/pallet-cerulea-tier/src/tests/rotation_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-tier/src/tests/rotation_tests.rs)

- [ ] **CHN-047** `P1`: Verify in test: Private admission is governance-controlled with the approvals and credentials the deploying organisation sets. A chain that names no licence key admits validators through governance alone.
- [ ] **NFR-012** `P1`: Verify in test: A deployment under a lapsed licence stays readable and exportable.

---

