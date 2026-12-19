# Directory Audit: `cerulea-primitives/`

Shared chain primitives: authoring, bounds, checkpoints, domain execution, equivocation, and plain-language fix sentences.

- **Back to index:** [README.md](file:///C:/Users/bharat/Downloads/Cerulea/docs/audit/README.md)

---

## [cerulea-primitives/src/domain_execution.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-primitives/src/domain_execution.rs)

**Requirements (4):**

- [ ] **CHN-001** `P1`: The Execution Engine builds a graph over pending transactions with an edge wherever two manifests intersect on a written collection and an overlapping key span. Connected components become conflict domains. A disjoint-set structure keeps the pass proportional to the transaction count.
- [ ] **CHN-002** `P1`: Ordering inside a domain runs by class descending, then arrival sequence, then transaction hash ascending. Every validator reproduces the same result from the same block.
- [ ] **CHN-003** `P1`: Domains execute in parallel across cores. The block header carries one state root per domain and a combined root. One worker and eight workers reach the same roots.
- [ ] **CHN-004** `P1`: Each transaction carries hard limits on computation, memory and storage. Exceeding a limit aborts that transaction alone.

### Test file: [cerulea-primitives/src/encoding_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-primitives/src/encoding_tests.rs)

- [ ] **CHN-001** `P1`: Verify in test: The Execution Engine builds a graph over pending transactions with an edge wherever two manifests intersect on a written collection and an overlapping key span. Connected components become conflict domains. A disjoint-set structure keeps the pass proportional to the transaction count.
- [ ] **CHN-002** `P1`: Verify in test: Ordering inside a domain runs by class descending, then arrival sequence, then transaction hash ascending. Every validator reproduces the same result from the same block.
- [ ] **CHN-003** `P1`: Verify in test: Domains execute in parallel across cores. The block header carries one state root per domain and a combined root. One worker and eight workers reach the same roots.
- [ ] **CHN-004** `P1`: Verify in test: Each transaction carries hard limits on computation, memory and storage. Exceeding a limit aborts that transaction alone.

---

## [cerulea-primitives/src/authoring.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-primitives/src/authoring.rs)

**Requirements (3):**

- [ ] **CHN-005** `P1`: Each slot, every eligible validator evaluates a verifiable random function over the slot seed and its own public key. The seed comes from the parent block hash and the slot number. The threshold scales by the Trust Score of the validator. The five lowest outputs form the committee in rank order.
- [ ] **CHN-008** `P1`: Import verifies that the named author sits in the committee for that slot, that the seal verifies against that public key and that the rank claimed matches the timing. Import checks a block against the state its parent left behind.
- [ ] **CHN-009** `P1`: Import refuses a claimed moment the local clock has yet to reach beyond an arrival allowance of 500 milliseconds. A block ahead by no more than the rank timeout waits until the moment arrives. A block further ahead is refused at once.

### Test file: [cerulea-primitives/src/encoding_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-primitives/src/encoding_tests.rs)

- [ ] **CHN-005** `P1`: Verify in test: Each slot, every eligible validator evaluates a verifiable random function over the slot seed and its own public key. The seed comes from the parent block hash and the slot number. The threshold scales by the Trust Score of the validator. The five lowest outputs form the committee in rank order.
- [ ] **CHN-008** `P1`: Verify in test: Import verifies that the named author sits in the committee for that slot, that the seal verifies against that public key and that the rank claimed matches the timing. Import checks a block against the state its parent left behind.
- [ ] **CHN-009** `P1`: Verify in test: Import refuses a claimed moment the local clock has yet to reach beyond an arrival allowance of 500 milliseconds. A block ahead by no more than the rank timeout waits until the moment arrives. A block further ahead is refused at once.

---

## [cerulea-primitives/src/equivocation.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-primitives/src/equivocation.rs)

**Requirements (2):**

- [ ] **CHN-010** `P1`: Block production begins only where the local validator key matches the scheduled author at the claimed rank. A node without the key produces no block.
- [ ] **CHN-043** `P1`: Proven misconduct returns standing to zero. Rebuilding takes the months that accumulation took.

### Test file: [cerulea-primitives/src/encoding_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-primitives/src/encoding_tests.rs)

- [ ] **CHN-010** `P1`: Verify in test: Block production begins only where the local validator key matches the scheduled author at the claimed rank. A node without the key produces no block.
- [ ] **CHN-043** `P1`: Verify in test: Proven misconduct returns standing to zero. Rebuilding takes the months that accumulation took.

---

## [cerulea-primitives/src/checkpoint.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-primitives/src/checkpoint.rs)

**Requirements (1):**

- [ ] **CHN-025** `P1`: The state cache is bounded at 128 MiB where the operator passes no figure.

### Test file: [cerulea-primitives/src/encoding_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-primitives/src/encoding_tests.rs)

- [ ] **CHN-025** `P1`: Verify in test: The state cache is bounded at 128 MiB where the operator passes no figure.

---

## [cerulea-primitives/src/bounds.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-primitives/src/bounds.rs)

**Requirements (1):**

- [ ] **NFR-006** `P1`: The propagation store stays bounded under load. A test runs the store through 300 commitments and requires at most 27 held messages and a flat send rate.

### Test file: [cerulea-primitives/src/fix_sentence_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-primitives/src/fix_sentence_tests.rs)

- [ ] **NFR-006** `P1`: Verify in test: The propagation store stays bounded under load. A test runs the store through 300 commitments and requires at most 27 held messages and a flat send rate.

---

