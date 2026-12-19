# Directory Audit: `cerulea-runtime/`

Runtime wiring of all pallets, runtime APIs, domain execution bridge, and genesis presets.

- **Back to index:** [README.md](file:///C:/Users/bharat/Downloads/Cerulea/docs/audit/README.md)

---

## [cerulea-runtime/src/apis.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-runtime/src/apis.rs)

**Requirements (3):**

- [ ] **CHN-038** `P1`: The Trust Score of a public-access validator is 40 percent standing accumulated through service, 30 percent measured operational performance, 20 percent custody proof and 10 percent verification sampling.
- [ ] **CHN-039** `P1`: The Trust Score of a private chain validator is 35 percent role weight, 25 percent credential attestation, 25 percent measured performance and 15 percent custody proof.
- [ ] **CHN-015** `P1`: The commit weight of a validator is its frozen Trust Score share at the epoch boundary, scaled to the commit scale. Stake enters no part of the weight. Every genesis validator starts at the same share. A set with a zero total carries an even split.

### Test file: [cerulea-runtime/src/apis_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-runtime/src/apis_tests.rs)

- [ ] **CHN-038** `P1`: Verify in test: The Trust Score of a public-access validator is 40 percent standing accumulated through service, 30 percent measured operational performance, 20 percent custody proof and 10 percent verification sampling.
- [ ] **CHN-039** `P1`: Verify in test: The Trust Score of a private chain validator is 35 percent role weight, 25 percent credential attestation, 25 percent measured performance and 15 percent custody proof.
- [ ] **CHN-015** `P1`: Verify in test: The commit weight of a validator is its frozen Trust Score share at the epoch boundary, scaled to the commit scale. Stake enters no part of the weight. Every genesis validator starts at the same share. A set with a zero total carries an even split.

### Test file: [cerulea-runtime/tests/runtime_api_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-runtime/tests/runtime_api_tests.rs)

- [ ] **CHN-038** `P1`: Verify in test: The Trust Score of a public-access validator is 40 percent standing accumulated through service, 30 percent measured operational performance, 20 percent custody proof and 10 percent verification sampling.
- [ ] **CHN-039** `P1`: Verify in test: The Trust Score of a private chain validator is 35 percent role weight, 25 percent credential attestation, 25 percent measured performance and 15 percent custody proof.
- [ ] **CHN-015** `P1`: Verify in test: The commit weight of a validator is its frozen Trust Score share at the epoch boundary, scaled to the commit scale. Stake enters no part of the weight. Every genesis validator starts at the same share. A set with a zero total carries an even split.

---

## [cerulea-runtime/src/platform_api.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-runtime/src/platform_api.rs)

**Requirements (12):**

- [ ] **BLP-025** `P1`: The schema module holds registered types and collections for a deployment, each versioned and content addressed, with the version history per collection and the migration maps between versions.
- [ ] **BLP-026** `P1`: The state module holds a generic double map keyed by collection identifier and record key, storing values in the canonical binary encoding. Every write validates against the registered schema before committing. A write failing validation aborts the transaction.
- [ ] **CHN-057** `P1`: Every write to state resolves permission first, validates against the schema, writes the record and maintains every declared index. A failure at any step aborts the whole transaction.
- [ ] **CHN-058** `P1`: A denied read or write aborts with a reason the interface presents in plain language. A delegation past its expiry resolves to denied.
- [ ] **CHN-059** `P1`: A workflow failing part way runs its compensating steps in reverse order. A rule failure returns the plain sentence the person wrote.
- [ ] **CHN-060** `P1`: Governance covers schema changes, permission changes, policy amendments, validator set changes and upgrade approval. A vote by a non-validator is refused.
- [ ] **CHN-061** `P1`: A migration rolls back cleanly inside its window. An existing integration continues to function after a version transition. A breaking plan states the break and requires the structural threshold.
- [ ] **CHN-062** `P1`: The bridge module ships one verifier per target network kind for Ethereum Virtual Machine networks and rollups, Cosmos, Solana, Polkadot, Avalanche and Bitcoin. A message whose proof fails is rejected. A message replays once and is rejected on the second attempt. A message stops being acceptable at its expiry. Every verifier fault names the fix.
- [ ] **CHN-063** `P1`: A privacy class change re-encrypts the affected records and rotates keys.
- [ ] **CHN-064** `P1`: The tier module verifies the licence while it builds the genesis, so the chain starts under a verified licence, and suspension stops block production while every record stays readable and exportable.
- [ ] **CHN-065** `P1`: Every emitted event appears in the audit log with its actor. Correction happens through a compensating event rather than a change to history.
- [ ] **CHN-066** `P1`: Three accounts administer a deployment: the account that installed the Blueprint, an active Cerulea operator of the deployment and the account holding the control plane key. The control plane key rotates signed by the current key or by the root origin.

### Test file: [cerulea-runtime/src/platform_api_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-runtime/src/platform_api_tests.rs)

- [ ] **BLP-025** `P1`: Verify in test: The schema module holds registered types and collections for a deployment, each versioned and content addressed, with the version history per collection and the migration maps between versions.
- [ ] **BLP-026** `P1`: Verify in test: The state module holds a generic double map keyed by collection identifier and record key, storing values in the canonical binary encoding. Every write validates against the registered schema before committing. A write failing validation aborts the transaction.
- [ ] **CHN-057** `P1`: Verify in test: Every write to state resolves permission first, validates against the schema, writes the record and maintains every declared index. A failure at any step aborts the whole transaction.
- [ ] **CHN-058** `P1`: Verify in test: A denied read or write aborts with a reason the interface presents in plain language. A delegation past its expiry resolves to denied.
- [ ] **CHN-059** `P1`: Verify in test: A workflow failing part way runs its compensating steps in reverse order. A rule failure returns the plain sentence the person wrote.
- [ ] **CHN-060** `P1`: Verify in test: Governance covers schema changes, permission changes, policy amendments, validator set changes and upgrade approval. A vote by a non-validator is refused.
- [ ] **CHN-061** `P1`: Verify in test: A migration rolls back cleanly inside its window. An existing integration continues to function after a version transition. A breaking plan states the break and requires the structural threshold.
- [ ] **CHN-062** `P1`: Verify in test: The bridge module ships one verifier per target network kind for Ethereum Virtual Machine networks and rollups, Cosmos, Solana, Polkadot, Avalanche and Bitcoin. A message whose proof fails is rejected. A message replays once and is rejected on the second attempt. A message stops being acceptable at its expiry. Every verifier fault names the fix.
- [ ] **CHN-063** `P1`: Verify in test: A privacy class change re-encrypts the affected records and rotates keys.
- [ ] **CHN-064** `P1`: Verify in test: The tier module verifies the licence while it builds the genesis, so the chain starts under a verified licence, and suspension stops block production while every record stays readable and exportable.
- [ ] **CHN-065** `P1`: Verify in test: Every emitted event appears in the audit log with its actor. Correction happens through a compensating event rather than a change to history.
- [ ] **CHN-066** `P1`: Verify in test: Three accounts administer a deployment: the account that installed the Blueprint, an active Cerulea operator of the deployment and the account holding the control plane key. The control plane key rotates signed by the current key or by the root origin.

### Test file: [cerulea-runtime/src/platform_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-runtime/src/platform_tests.rs)

- [ ] **BLP-025** `P1`: Verify in test: The schema module holds registered types and collections for a deployment, each versioned and content addressed, with the version history per collection and the migration maps between versions.
- [ ] **BLP-026** `P1`: Verify in test: The state module holds a generic double map keyed by collection identifier and record key, storing values in the canonical binary encoding. Every write validates against the registered schema before committing. A write failing validation aborts the transaction.
- [ ] **CHN-057** `P1`: Verify in test: Every write to state resolves permission first, validates against the schema, writes the record and maintains every declared index. A failure at any step aborts the whole transaction.
- [ ] **CHN-058** `P1`: Verify in test: A denied read or write aborts with a reason the interface presents in plain language. A delegation past its expiry resolves to denied.
- [ ] **CHN-059** `P1`: Verify in test: A workflow failing part way runs its compensating steps in reverse order. A rule failure returns the plain sentence the person wrote.
- [ ] **CHN-060** `P1`: Verify in test: Governance covers schema changes, permission changes, policy amendments, validator set changes and upgrade approval. A vote by a non-validator is refused.
- [ ] **CHN-061** `P1`: Verify in test: A migration rolls back cleanly inside its window. An existing integration continues to function after a version transition. A breaking plan states the break and requires the structural threshold.
- [ ] **CHN-062** `P1`: Verify in test: The bridge module ships one verifier per target network kind for Ethereum Virtual Machine networks and rollups, Cosmos, Solana, Polkadot, Avalanche and Bitcoin. A message whose proof fails is rejected. A message replays once and is rejected on the second attempt. A message stops being acceptable at its expiry. Every verifier fault names the fix.
- [ ] **CHN-063** `P1`: Verify in test: A privacy class change re-encrypts the affected records and rotates keys.
- [ ] **CHN-064** `P1`: Verify in test: The tier module verifies the licence while it builds the genesis, so the chain starts under a verified licence, and suspension stops block production while every record stays readable and exportable.
- [ ] **CHN-065** `P1`: Verify in test: Every emitted event appears in the audit log with its actor. Correction happens through a compensating event rather than a change to history.
- [ ] **CHN-066** `P1`: Verify in test: Three accounts administer a deployment: the account that installed the Blueprint, an active Cerulea operator of the deployment and the account holding the control plane key. The control plane key rotates signed by the current key or by the root origin.

---

## [cerulea-runtime/src/lib.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-runtime/src/lib.rs)

**Requirements (2):**

- [ ] **CHN-003** `P1`: Domains execute in parallel across cores. The block header carries one state root per domain and a combined root. One worker and eight workers reach the same roots.
- [ ] **CHN-061** `P1`: A migration rolls back cleanly inside its window. An existing integration continues to function after a version transition. A breaking plan states the break and requires the structural threshold.

### Test file: [cerulea-runtime/src/tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-runtime/src/tests.rs)

- [ ] **CHN-003** `P1`: Verify in test: Domains execute in parallel across cores. The block header carries one state root per domain and a combined root. One worker and eight workers reach the same roots.
- [ ] **CHN-061** `P1`: Verify in test: A migration rolls back cleanly inside its window. An existing integration continues to function after a version transition. A breaking plan states the break and requires the structural threshold.

### Test file: [cerulea-runtime/src/domain_execution_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-runtime/src/domain_execution_tests.rs)

- [ ] **CHN-003** `P1` *(tagged in test)*: Verify in test: Domains execute in parallel across cores. The block header carries one state root per domain and a combined root. One worker and eight workers reach the same roots.
- [ ] **CHN-061** `P1`: Verify in test: A migration rolls back cleanly inside its window. An existing integration continues to function after a version transition. A breaking plan states the break and requires the structural threshold.

### Test file: [cerulea-runtime/src/workflow_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-runtime/src/workflow_tests.rs)

- [ ] **CHN-003** `P1`: Verify in test: Domains execute in parallel across cores. The block header carries one state root per domain and a combined root. One worker and eight workers reach the same roots.
- [ ] **CHN-061** `P1`: Verify in test: A migration rolls back cleanly inside its window. An existing integration continues to function after a version transition. A breaking plan states the break and requires the structural threshold.

### Test file: [cerulea-runtime/tests/timestamp_cadence_test.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-runtime/tests/timestamp_cadence_test.rs)

- [ ] **CHN-003** `P1`: Verify in test: Domains execute in parallel across cores. The block header carries one state root per domain and a combined root. One worker and eight workers reach the same roots.
- [ ] **CHN-061** `P1`: Verify in test: A migration rolls back cleanly inside its window. An existing integration continues to function after a version transition. A breaking plan states the break and requires the structural threshold.

---

