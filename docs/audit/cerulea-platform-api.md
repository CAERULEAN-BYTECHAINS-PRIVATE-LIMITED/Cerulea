# Directory Audit: `cerulea-platform-api/`

Rust runtime-to-node platform API bridge and state readers.

- **Back to index:** [README.md](file:///C:/Users/bharat/Downloads/Cerulea/docs/audit/README.md)

---

## [cerulea-platform-api/src/lib.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-platform-api/src/lib.rs)

**Requirements (4):**

- [ ] **BLP-025** `P1`: The schema module holds registered types and collections for a deployment, each versioned and content addressed, with the version history per collection and the migration maps between versions.
- [ ] **BLP-026** `P1`: The state module holds a generic double map keyed by collection identifier and record key, storing values in the canonical binary encoding. Every write validates against the registered schema before committing. A write failing validation aborts the transaction.
- [ ] **BLP-028** `P1`: Every record carries a proof of inclusion, so any single record proves its own presence without revealing the rest of the state.
- [ ] **CHN-075** `P1`: The transaction pool is rate limited. Every network-reachable path is bounded in size and priced by cost.

### Test file: [cerulea-platform-api/src/tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-platform-api/src/tests.rs)

- [ ] **BLP-025** `P1`: Verify in test: The schema module holds registered types and collections for a deployment, each versioned and content addressed, with the version history per collection and the migration maps between versions.
- [ ] **BLP-026** `P1`: Verify in test: The state module holds a generic double map keyed by collection identifier and record key, storing values in the canonical binary encoding. Every write validates against the registered schema before committing. A write failing validation aborts the transaction.
- [ ] **BLP-028** `P1`: Verify in test: Every record carries a proof of inclusion, so any single record proves its own presence without revealing the rest of the state.
- [ ] **CHN-075** `P1`: Verify in test: The transaction pool is rate limited. Every network-reachable path is bounded in size and priced by cost.

### Test file: [cerulea-platform-api/src/tests_reader.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-platform-api/src/tests_reader.rs)

- [ ] **BLP-025** `P1`: Verify in test: The schema module holds registered types and collections for a deployment, each versioned and content addressed, with the version history per collection and the migration maps between versions.
- [ ] **BLP-026** `P1`: Verify in test: The state module holds a generic double map keyed by collection identifier and record key, storing values in the canonical binary encoding. Every write validates against the registered schema before committing. A write failing validation aborts the transaction.
- [ ] **BLP-028** `P1`: Verify in test: Every record carries a proof of inclusion, so any single record proves its own presence without revealing the rest of the state.
- [ ] **CHN-075** `P1`: Verify in test: The transaction pool is rate limited. Every network-reachable path is bounded in size and priced by cost.

---

