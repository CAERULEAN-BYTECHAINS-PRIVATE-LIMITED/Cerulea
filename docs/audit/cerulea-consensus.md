# Directory Audit: `cerulea-consensus/`

Dynamic Consensus Framework node-side engines: Access Manifest derivation & guard, Execution, Authoring, Commit, Checkpoint, and vote aggregation.

- **Back to index:** [README.md](file:///C:/Users/bharat/Downloads/Cerulea/docs/audit/README.md)

---

## [cerulea-consensus/src/engines/manifest.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/manifest.rs)

**Requirements (1):**

- [ ] **AMF-001** `P1`: An Access Manifest names the collections a transaction reads, the collections it writes, the span of keys inside each collection as exact, prefix or full, and the transaction class.

### Test file: [cerulea-consensus/src/engines/manifest_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/manifest_tests.rs)

- [ ] **AMF-001** `P1`: Verify in test: An Access Manifest names the collections a transaction reads, the collections it writes, the span of keys inside each collection as exact, prefix or full, and the transaction class.

### Test file: [cerulea-blueprint/tests/amf_parity.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/tests/amf_parity.rs)

- [ ] **AMF-001** `P1`: Verify in test: An Access Manifest names the collections a transaction reads, the collections it writes, the span of keys inside each collection as exact, prefix or full, and the transaction class.

---

## [cerulea-consensus/src/engines/manifest_derive.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/manifest_derive.rs)

**Requirements (1):**

- [ ] **AMF-002** `P1`: Cerulea derives the manifest for every action from the Blueprint action definition. The key expressions evaluate against the transaction parameters at admission time.

### Test file: [cerulea-consensus/src/engines/manifest_derive_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/manifest_derive_tests.rs)

- [ ] **AMF-002** `P1`: Verify in test: Cerulea derives the manifest for every action from the Blueprint action definition. The key expressions evaluate against the transaction parameters at admission time.

### Test file: [cerulea-blueprint/tests/amf_parity.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/tests/amf_parity.rs)

- [ ] **AMF-002** `P1`: Verify in test: Cerulea derives the manifest for every action from the Blueprint action definition. The key expressions evaluate against the transaction parameters at admission time.

---

## [cerulea-consensus/src/engines/manifest_guard.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/manifest_guard.rs)

**Requirements (3):**

- [ ] **AMF-004** `P1`: The Execution Engine compares every state access against the manifest during execution. An access outside the manifest aborts that transaction alone and leaves the rest of the block untouched.
- [ ] **AMF-005** `P1`: A transaction body that reads a guard refusal as a value and reports success is still aborted. The domain runner reads the verdict the guard holds, and the writes of that call roll back.
- [ ] **AMF-006** `P1`: The manifest is a contract rather than a hint. Code running on the WebAssembly or Ethereum Virtual Machine substrate meets the same enforcement.

### Test file: [cerulea-consensus/src/engines/manifest_guard_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/manifest_guard_tests.rs)

- [ ] **AMF-004** `P1`: Verify in test: The Execution Engine compares every state access against the manifest during execution. An access outside the manifest aborts that transaction alone and leaves the rest of the block untouched.
- [ ] **AMF-005** `P1`: Verify in test: A transaction body that reads a guard refusal as a value and reports success is still aborted. The domain runner reads the verdict the guard holds, and the writes of that call roll back.
- [ ] **AMF-006** `P1`: Verify in test: The manifest is a contract rather than a hint. Code running on the WebAssembly or Ethereum Virtual Machine substrate meets the same enforcement.

### Test file: [cerulea-node/tests/access_control_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/access_control_test.rs)

- [ ] **AMF-004** `P1`: Verify in test: The Execution Engine compares every state access against the manifest during execution. An access outside the manifest aborts that transaction alone and leaves the rest of the block untouched.
- [ ] **AMF-005** `P1`: Verify in test: A transaction body that reads a guard refusal as a value and reports success is still aborted. The domain runner reads the verdict the guard holds, and the writes of that call roll back.
- [ ] **AMF-006** `P1`: Verify in test: The manifest is a contract rather than a hint. Code running on the WebAssembly or Ethereum Virtual Machine substrate meets the same enforcement.

---

## [cerulea-consensus/src/engines/execution/partition.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/execution/partition.rs)

**Requirements (1):**

- [ ] **CHN-001** `P1`: The Execution Engine builds a graph over pending transactions with an edge wherever two manifests intersect on a written collection and an overlapping key span. Connected components become conflict domains. A disjoint-set structure keeps the pass proportional to the transaction count.

### Test file: [cerulea-consensus/src/engines/execution/partition_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/execution/partition_tests.rs)

- [ ] **CHN-001** `P1`: Verify in test: The Execution Engine builds a graph over pending transactions with an edge wherever two manifests intersect on a written collection and an overlapping key span. Connected components become conflict domains. A disjoint-set structure keeps the pass proportional to the transaction count.

### Test file: [cerulea-node/tests/engine_determinism_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/engine_determinism_test.rs)

- [ ] **CHN-001** `P1`: Verify in test: The Execution Engine builds a graph over pending transactions with an edge wherever two manifests intersect on a written collection and an overlapping key span. Connected components become conflict domains. A disjoint-set structure keeps the pass proportional to the transaction count.

---

## [cerulea-consensus/src/engines/execution/ordering.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/execution/ordering.rs)

**Requirements (1):**

- [ ] **CHN-002** `P1`: Ordering inside a domain runs by class descending, then arrival sequence, then transaction hash ascending. Every validator reproduces the same result from the same block.

### Test file: [cerulea-consensus/src/engines/execution/ordering_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/execution/ordering_tests.rs)

- [ ] **CHN-002** `P1`: Verify in test: Ordering inside a domain runs by class descending, then arrival sequence, then transaction hash ascending. Every validator reproduces the same result from the same block.

### Test file: [cerulea-node/tests/engine_determinism_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/engine_determinism_test.rs)

- [ ] **CHN-002** `P1`: Verify in test: Ordering inside a domain runs by class descending, then arrival sequence, then transaction hash ascending. Every validator reproduces the same result from the same block.

---

## [cerulea-consensus/src/engines/execution/runner.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/execution/runner.rs)

**Requirements (1):**

- [ ] **CHN-003** `P1`: Domains execute in parallel across cores. The block header carries one state root per domain and a combined root. One worker and eight workers reach the same roots.

### Test file: [cerulea-consensus/src/engines/execution/runner_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/execution/runner_tests.rs)

- [ ] **CHN-003** `P1`: Verify in test: Domains execute in parallel across cores. The block header carries one state root per domain and a combined root. One worker and eight workers reach the same roots.

### Test file: [cerulea-node/tests/engine_determinism_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/engine_determinism_test.rs)

- [ ] **CHN-003** `P1`: Verify in test: Domains execute in parallel across cores. The block header carries one state root per domain and a combined root. One worker and eight workers reach the same roots.

---

## [cerulea-consensus/src/engines/execution/meter.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/execution/meter.rs)

**Requirements (1):**

- [ ] **CHN-004** `P1`: Each transaction carries hard limits on computation, memory and storage. Exceeding a limit aborts that transaction alone.

### Test file: [cerulea-consensus/src/engines/execution/meter_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/execution/meter_tests.rs)

- [ ] **CHN-004** `P1`: Verify in test: Each transaction carries hard limits on computation, memory and storage. Exceeding a limit aborts that transaction alone.

### Test file: [cerulea-node/tests/performance_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/performance_test.rs)

- [ ] **CHN-004** `P1`: Verify in test: Each transaction carries hard limits on computation, memory and storage. Exceeding a limit aborts that transaction alone.

---

## [cerulea-consensus/src/engines/authoring/draw.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/authoring/draw.rs)

**Requirements (1):**

- [ ] **CHN-005** `P1`: Each slot, every eligible validator evaluates a verifiable random function over the slot seed and its own public key. The seed comes from the parent block hash and the slot number. The threshold scales by the Trust Score of the validator. The five lowest outputs form the committee in rank order.

### Test file: [cerulea-consensus/src/engines/authoring/draw_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/authoring/draw_tests.rs)

- [ ] **CHN-005** `P1`: Verify in test: Each slot, every eligible validator evaluates a verifiable random function over the slot seed and its own public key. The seed comes from the parent block hash and the slot number. The threshold scales by the Trust Score of the validator. The five lowest outputs form the committee in rank order.

### Test file: [cerulea-node/tests/deterministic_authoring_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/deterministic_authoring_test.rs)

- [ ] **CHN-005** `P1`: Verify in test: Each slot, every eligible validator evaluates a verifiable random function over the slot seed and its own public key. The seed comes from the parent block hash and the slot number. The threshold scales by the Trust Score of the validator. The five lowest outputs form the committee in rank order.

---

## [cerulea-consensus/src/engines/authoring/committee.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/authoring/committee.rs)

**Requirements (1):**

- [ ] **CHN-006** `P1`: Rank one authors. A slot unclaimed after the rank timeout passes to the next rank. The timeout is a policy value of 1,500 milliseconds in the starting profile.

### Test file: [cerulea-consensus/src/engines/authoring/committee_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/authoring/committee_tests.rs)

- [ ] **CHN-006** `P1`: Verify in test: Rank one authors. A slot unclaimed after the rank timeout passes to the next rank. The timeout is a policy value of 1,500 milliseconds in the starting profile.

### Test file: [cerulea-node/tests/deterministic_authoring_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/deterministic_authoring_test.rs)

- [ ] **CHN-006** `P1`: Verify in test: Rank one authors. A slot unclaimed after the rank timeout passes to the next rank. The timeout is a policy value of 1,500 milliseconds in the starting profile.

---

## [cerulea-consensus/src/engines/authoring/fallback.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/authoring/fallback.rs)

**Requirements (1):**

- [ ] **CHN-007** `P1`: The author signs the block header with its validator seal key from the node keystore. The seal is an ed25519 signature. The draw key and the seal key sit under separate key types.

### Test file: [cerulea-consensus/src/engines/authoring/fallback_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/authoring/fallback_tests.rs)

- [ ] **CHN-007** `P1`: Verify in test: The author signs the block header with its validator seal key from the node keystore. The seal is an ed25519 signature. The draw key and the seal key sit under separate key types.

### Test file: [cerulea-node/tests/deterministic_authoring_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/deterministic_authoring_test.rs)

- [ ] **CHN-007** `P1`: Verify in test: The author signs the block header with its validator seal key from the node keystore. The seal is an ed25519 signature. The draw key and the seal key sit under separate key types.

---

## [cerulea-consensus/src/engines/authoring/seal.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/authoring/seal.rs)

**Requirements (1):**

- [ ] **CHN-008** `P1`: Import verifies that the named author sits in the committee for that slot, that the seal verifies against that public key and that the rank claimed matches the timing. Import checks a block against the state its parent left behind.

### Test file: [cerulea-consensus/src/engines/authoring/seal_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/authoring/seal_tests.rs)

- [ ] **CHN-008** `P1`: Verify in test: Import verifies that the named author sits in the committee for that slot, that the seal verifies against that public key and that the rank claimed matches the timing. Import checks a block against the state its parent left behind.

### Test file: [cerulea-node/tests/deterministic_authoring_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/deterministic_authoring_test.rs)

- [ ] **CHN-008** `P1`: Verify in test: Import verifies that the named author sits in the committee for that slot, that the seal verifies against that public key and that the rank claimed matches the timing. Import checks a block against the state its parent left behind.

---

## [cerulea-consensus/src/engines/authoring/verify.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/authoring/verify.rs)

**Requirements (1):**

- [ ] **CHN-009** `P1`: Import refuses a claimed moment the local clock has yet to reach beyond an arrival allowance of 500 milliseconds. A block ahead by no more than the rank timeout waits until the moment arrives. A block further ahead is refused at once.

### Test file: [cerulea-consensus/src/engines/authoring/verify_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/authoring/verify_tests.rs)

- [ ] **CHN-009** `P1`: Verify in test: Import refuses a claimed moment the local clock has yet to reach beyond an arrival allowance of 500 milliseconds. A block ahead by no more than the rank timeout waits until the moment arrives. A block further ahead is refused at once.

### Test file: [cerulea-node/tests/acceptance_suite.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/acceptance_suite.rs)

- [ ] **CHN-009** `P1`: Verify in test: Import refuses a claimed moment the local clock has yet to reach beyond an arrival allowance of 500 milliseconds. A block ahead by no more than the rank timeout waits until the moment arrives. A block further ahead is refused at once.

---

## [cerulea-consensus/src/engines/authoring/equivocation.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/authoring/equivocation.rs)

**Requirements (1):**

- [ ] **CHN-010** `P1`: Block production begins only where the local validator key matches the scheduled author at the claimed rank. A node without the key produces no block.

### Test file: [cerulea-consensus/src/engines/authoring/equivocation_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/authoring/equivocation_tests.rs)

- [ ] **CHN-010** `P1`: Verify in test: Block production begins only where the local validator key matches the scheduled author at the claimed rank. A node without the key produces no block.

### Test file: [cerulea-node/tests/equivocation_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/equivocation_test.rs)

- [ ] **CHN-010** `P1`: Verify in test: Block production begins only where the local validator key matches the scheduled author at the claimed rank. A node without the key produces no block.

---

## [cerulea-consensus/src/engines/authoring/gate.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/authoring/gate.rs)

**Requirements (1):**

- [ ] **CHN-011** `P1`: A forged seal, a replayed seal at a later slot, a rank claimed before its window and a seal from a node outside the committee are each refused on import with a named fault.

### Test file: [cerulea-consensus/src/engines/authoring/gate_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/authoring/gate_tests.rs)

- [ ] **CHN-011** `P1`: Verify in test: A forged seal, a replayed seal at a later slot, a rank claimed before its window and a seal from a node outside the committee are each refused on import with a named fault.

### Test file: [cerulea-node/tests/deterministic_authoring_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/deterministic_authoring_test.rs)

- [ ] **CHN-011** `P1`: Verify in test: A forged seal, a replayed seal at a later slot, a rank claimed before its window and a seal from a node outside the committee are each refused on import with a named fault.

---

## [cerulea-consensus/src/import_queue.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/import_queue.rs)

**Requirements (1):**

- [ ] **CHN-012** `P1`: The node reads wall time through one clock function. The runtime lifts a block timestamp to the parent timestamp plus 500 milliseconds where the author clock reads less, so chain time never runs more than one slot ahead of the wall clock. Only test builds honour a clock offset value.

### Test file: [cerulea-consensus/src/import_queue_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/import_queue_tests.rs)

- [ ] **CHN-012** `P1`: Verify in test: The node reads wall time through one clock function. The runtime lifts a block timestamp to the parent timestamp plus 500 milliseconds where the author clock reads less, so chain time never runs more than one slot ahead of the wall clock. Only test builds honour a clock offset value.

### Test file: [cerulea-node/src/consensus_client_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/src/consensus_client_tests.rs)

- [ ] **CHN-012** `P1`: Verify in test: The node reads wall time through one clock function. The runtime lifts a block timestamp to the parent timestamp plus 500 milliseconds where the author clock reads less, so chain time never runs more than one slot ahead of the wall clock. Only test builds honour a clock offset value.

---

## [cerulea-consensus/src/engines/commit/commit.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/commit/commit.rs)

**Requirements (4):**

- [ ] **CHN-013** `P1`: Validators sign the block with an aggregate signature scheme. The author collects signatures during the slot, combines them into one signature of fixed size and includes the aggregate and the signer bitmap in the block. A bitmap that claims a non-member is refused.
- [ ] **CHN-014** `P1`: A domain commits when the aggregated Trust Score weight crosses the threshold for the highest class present in that domain. One round settles a domain.
- [ ] **CHN-016** `P1`: A validator signs at most one vote per round, writes the vote to a ledger file before signing and repeats the same vote on a second request. Gossip refuses a second vote from one validator in one round. The aggregator counts each validator once. The chain refuses a conflicting commitment record.
- [ ] **CHN-017** `P1`: A validator that voted for a block at a height is locked on that block and moves off its chain only with a round change certificate from validators holding more than one third of the weight, each naming a lock other than its block.

### Test file: [cerulea-consensus/src/engines/commit/commit_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/commit/commit_tests.rs)

- [ ] **CHN-013** `P1`: Verify in test: Validators sign the block with an aggregate signature scheme. The author collects signatures during the slot, combines them into one signature of fixed size and includes the aggregate and the signer bitmap in the block. A bitmap that claims a non-member is refused.
- [ ] **CHN-014** `P1`: Verify in test: A domain commits when the aggregated Trust Score weight crosses the threshold for the highest class present in that domain. One round settles a domain.
- [ ] **CHN-016** `P1`: Verify in test: A validator signs at most one vote per round, writes the vote to a ledger file before signing and repeats the same vote on a second request. Gossip refuses a second vote from one validator in one round. The aggregator counts each validator once. The chain refuses a conflicting commitment record.
- [ ] **CHN-017** `P1`: Verify in test: A validator that voted for a block at a height is locked on that block and moves off its chain only with a round change certificate from validators holding more than one third of the weight, each naming a lock other than its block.

### Test file: [cerulea-node/tests/commit_multi_node_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/commit_multi_node_test.rs)

- [ ] **CHN-013** `P1`: Verify in test: Validators sign the block with an aggregate signature scheme. The author collects signatures during the slot, combines them into one signature of fixed size and includes the aggregate and the signer bitmap in the block. A bitmap that claims a non-member is refused.
- [ ] **CHN-014** `P1`: Verify in test: A domain commits when the aggregated Trust Score weight crosses the threshold for the highest class present in that domain. One round settles a domain.
- [ ] **CHN-016** `P1`: Verify in test: A validator signs at most one vote per round, writes the vote to a ledger file before signing and repeats the same vote on a second request. Gossip refuses a second vote from one validator in one round. The aggregator counts each validator once. The chain refuses a conflicting commitment record.
- [ ] **CHN-017** `P1`: Verify in test: A validator that voted for a block at a height is locked on that block and moves off its chain only with a round change certificate from validators holding more than one third of the weight, each naming a lock other than its block.

### Test file: [cerulea-node/tests/finality_from_genesis_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/finality_from_genesis_test.rs)

- [ ] **CHN-013** `P1`: Verify in test: Validators sign the block with an aggregate signature scheme. The author collects signatures during the slot, combines them into one signature of fixed size and includes the aggregate and the signer bitmap in the block. A bitmap that claims a non-member is refused.
- [ ] **CHN-014** `P1`: Verify in test: A domain commits when the aggregated Trust Score weight crosses the threshold for the highest class present in that domain. One round settles a domain.
- [ ] **CHN-016** `P1`: Verify in test: A validator signs at most one vote per round, writes the vote to a ledger file before signing and repeats the same vote on a second request. Gossip refuses a second vote from one validator in one round. The aggregator counts each validator once. The chain refuses a conflicting commitment record.
- [ ] **CHN-017** `P1`: Verify in test: A validator that voted for a block at a height is locked on that block and moves off its chain only with a round change certificate from validators holding more than one third of the weight, each naming a lock other than its block.

---

## [cerulea-consensus/src/engines/commit/lock.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/commit/lock.rs)

**Requirements (2):**

- [ ] **CHN-018** `P1`: A round closes at its timeout of 20 blocks in the starting profile. Closing clears the tallies. A validator changes its vote at one height only where every earlier round holding its first vote closed below the threshold, and the chain checks that record. The committed head only rises.
- [ ] **CHN-019** `P1`: Every validator votes for the lowest checkpoint above the committed head, so the target holds still until it commits. A vote stays current from the epoch of the committed head up to one epoch ahead.

### Test file: [cerulea-consensus/src/engines/commit/lock_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/commit/lock_tests.rs)

- [ ] **CHN-018** `P1`: Verify in test: A round closes at its timeout of 20 blocks in the starting profile. Closing clears the tallies. A validator changes its vote at one height only where every earlier round holding its first vote closed below the threshold, and the chain checks that record. The committed head only rises.
- [ ] **CHN-019** `P1`: Verify in test: Every validator votes for the lowest checkpoint above the committed head, so the target holds still until it commits. A vote stays current from the epoch of the committed head up to one epoch ahead.

### Test file: [cerulea-node/tests/vote_lock_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/vote_lock_test.rs)

- [ ] **CHN-018** `P1`: Verify in test: A round closes at its timeout of 20 blocks in the starting profile. Closing clears the tallies. A validator changes its vote at one height only where every earlier round holding its first vote closed below the threshold, and the chain checks that record. The committed head only rises.
- [ ] **CHN-019** `P1`: Verify in test: Every validator votes for the lowest checkpoint above the committed head, so the target holds still until it commits. A vote stays current from the epoch of the committed head up to one epoch ahead.

### Test file: [cerulea-node/tests/consensus_safety_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/consensus_safety_test.rs)

- [ ] **CHN-018** `P1`: Verify in test: A round closes at its timeout of 20 blocks in the starting profile. Closing clears the tallies. A validator changes its vote at one height only where every earlier round holding its first vote closed below the threshold, and the chain checks that record. The committed head only rises.
- [ ] **CHN-019** `P1`: Verify in test: Every validator votes for the lowest checkpoint above the committed head, so the target holds still until it commits. A vote stays current from the epoch of the committed head up to one epoch ahead.

---

## [cerulea-consensus/src/engines/commit/aggregate.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/commit/aggregate.rs)

**Requirements (2):**

- [ ] **CHN-020** `P1`: Two votes one validator signed in one round are equivocation evidence. The node that catches the pair reports it. The chain checks both signatures, returns the standing of the validator to zero, records the fault and removes the seat inside one epoch.
- [ ] **CHN-021** `P1`: Vote submission carries a maximum count enforced before pool admission and a declared weight scaling with the count. The runtime justification call is bounded and priced by the vote count.

### Test file: [cerulea-consensus/src/engines/commit/aggregate_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/commit/aggregate_tests.rs)

- [ ] **CHN-020** `P1`: Verify in test: Two votes one validator signed in one round are equivocation evidence. The node that catches the pair reports it. The chain checks both signatures, returns the standing of the validator to zero, records the fault and removes the seat inside one epoch.
- [ ] **CHN-021** `P1`: Verify in test: Vote submission carries a maximum count enforced before pool admission and a declared weight scaling with the count. The runtime justification call is bounded and priced by the vote count.

### Test file: [cerulea-node/tests/consensus_property_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/consensus_property_test.rs)

- [ ] **CHN-020** `P1`: Verify in test: Two votes one validator signed in one round are equivocation evidence. The node that catches the pair reports it. The chain checks both signatures, returns the standing of the validator to zero, records the fault and removes the seat inside one epoch.
- [ ] **CHN-021** `P1`: Verify in test: Vote submission carries a maximum count enforced before pool admission and a declared weight scaling with the count. The runtime justification call is bounded and priced by the vote count.

---

## [cerulea-consensus/src/engines/commit/gossip.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/commit/gossip.rs)

**Requirements (2):**

- [ ] **CHN-022** `P1`: The propagation store holds a vote or a round timeout statement until its height commits or it falls 64 rounds behind, repeats the current and previous round to every peer, holds at most 1,024 waiting messages and carries a capacity limit with least-recently-used eviction. A refused vote costs the relaying peer nothing.
- [ ] **CHN-023** `P1`: A node that commits a block sends its justification as one commitment message. A peer that connects or reconnects receives the newest commitment and catches up from it. A block carrying a justification for an already committed checkpoint imports cleanly.

### Test file: [cerulea-consensus/src/engines/commit/gossip_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/commit/gossip_tests.rs)

- [ ] **CHN-022** `P1`: Verify in test: The propagation store holds a vote or a round timeout statement until its height commits or it falls 64 rounds behind, repeats the current and previous round to every peer, holds at most 1,024 waiting messages and carries a capacity limit with least-recently-used eviction. A refused vote costs the relaying peer nothing.
- [ ] **CHN-023** `P1`: Verify in test: A node that commits a block sends its justification as one commitment message. A peer that connects or reconnects receives the newest commitment and catches up from it. A block carrying a justification for an already committed checkpoint imports cleanly.

### Test file: [cerulea-node/tests/network_bounds_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/network_bounds_test.rs)

- [ ] **CHN-022** `P1`: Verify in test: The propagation store holds a vote or a round timeout statement until its height commits or it falls 64 rounds behind, repeats the current and previous round to every peer, holds at most 1,024 waiting messages and carries a capacity limit with least-recently-used eviction. A refused vote costs the relaying peer nothing.
- [ ] **CHN-023** `P1`: Verify in test: A node that commits a block sends its justification as one commitment message. A peer that connects or reconnects receives the newest commitment and catches up from it. A block carrying a justification for an already committed checkpoint imports cleanly.

### Test file: [cerulea-node/tests/adversarial_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/adversarial_test.rs)

- [ ] **CHN-022** `P1`: Verify in test: The propagation store holds a vote or a round timeout statement until its height commits or it falls 64 rounds behind, repeats the current and previous round to every peer, holds at most 1,024 waiting messages and carries a capacity limit with least-recently-used eviction. A refused vote costs the relaying peer nothing.
- [ ] **CHN-023** `P1`: Verify in test: A node that commits a block sends its justification as one commitment message. A peer that connects or reconnects receives the newest commitment and catches up from it. A block carrying a justification for an already committed checkpoint imports cleanly.

---

## [cerulea-consensus/src/engines/checkpoint.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/checkpoint.rs)

**Requirements (1):**

- [ ] **CHN-025** `P1`: The state cache is bounded at 128 MiB where the operator passes no figure.

### Test file: [cerulea-consensus/src/engines/checkpoint_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/engines/checkpoint_tests.rs)

- [ ] **CHN-025** `P1`: Verify in test: The state cache is bounded at 128 MiB where the operator passes no figure.

### Test file: [cerulea-node/tests/checkpoint_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/checkpoint_test.rs)

- [ ] **CHN-025** `P1`: Verify in test: The state cache is bounded at 128 MiB where the operator passes no figure.

---

## [cerulea-consensus/src/vote_aggregator.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/vote_aggregator.rs)

**Requirements (1):**

- [ ] **CHN-026** `P1`: No two conflicting blocks finalise at the same height under any partition, outage or adversarial input. The assertion runs in every multi-node test and every chaos run, and a failure halts the build.

### Test file: [cerulea-consensus/src/vote_aggregator_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-consensus/src/vote_aggregator_tests.rs)

- [ ] **CHN-026** `P1`: Verify in test: No two conflicting blocks finalise at the same height under any partition, outage or adversarial input. The assertion runs in every multi-node test and every chaos run, and a failure halts the build.

### Test file: [cerulea-node/tests/engine_agreement_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-node/tests/engine_agreement_test.rs)

- [ ] **CHN-026** `P1`: Verify in test: No two conflicting blocks finalise at the same height under any partition, outage or adversarial input. The assertion runs in every multi-node test and every chaos run, and a failure halts the build.

---

