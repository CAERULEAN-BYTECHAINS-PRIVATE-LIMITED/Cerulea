# Directory Audit: `platform/apps/explorer/`

Cerulea Explorer: host-based theming, live blocks/transactions/records/validators/governance browsing, and browser-side proof verification.

- **Back to index:** [README.md](file:///C:/Users/bharat/Downloads/Cerulea/docs/audit/README.md)

---

## [platform/apps/explorer/src/middleware.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/explorer/src/middleware.ts)

**Requirements (1):**

- [ ] **EXP-001** `P1`: Explorer is one application that serves one network per instance, themed by host through the same token set the generated application engine uses. Colour, type, logo and domain change per customer without a code change.

### Test file: [platform/apps/explorer/src/explorer.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/explorer/src/explorer.test.ts)

- [ ] **EXP-001** `P1`: Verify in test: Explorer is one application that serves one network per instance, themed by host through the same token set the generated application engine uses. Colour, type, logo and domain change per customer without a code change.

---

## [platform/apps/explorer/src/components/ExplorerClient.tsx](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/explorer/src/components/ExplorerClient.tsx)

**Requirements (12):**

- [ ] **EXP-002** `P1`: The navigation holds Overview, Blocks, Transactions, Records, Accounts, Contracts, Validators, Governance and Verify, in the production order and look.
- [ ] **EXP-003** `P1`: The masthead search classifies a block number, a block hash, a transaction hash, a record key and an account, and opens the matching page.
- [ ] **EXP-004** `P1`: The chain home shows the stats bar with measured figures for latest block, average block interval, total transactions, validators and rate, refreshed on an interval, and the latest blocks and latest transactions with new-item banners. Live updates arrive through a Cerulea APIs stream.
- [ ] **EXP-007** `P1`: Records browsing lists collections, the records of a collection and one record with its collection, key, current value where the privacy class permits, version history and inclusion proof. A record in an encrypted collection shows its commitment and never its content.
- [ ] **EXP-008** `P1`: A validator page shows identity, standing, the component breakdown, uptime, authored blocks, missed slots, participation, custody challenge history and penalty record. No commission and no stake appear.
- [ ] **EXP-009** `P1`: Governance browsing shows proposals, votes, outcomes and executed changes.
- [ ] **EXP-011** `P1`: An account page lists the transactions and roles of an account. No balance, no staking figure, no transfer code and no wallet control appear anywhere in Explorer. No page submits a transaction.
- [ ] **EXP-012** `P2`: Contract pages show deployments on the WebAssembly and Ethereum Virtual Machine substrates with real artefacts. A read or write call that answers a fixed sentence never ships.
- [ ] **EXP-013** `P1`: Bridge messages appear beside transactions with endpoints, commitments, parties, nonces and anchors, never a payload. A private chain holds a publication switch for them.
- [ ] **EXP-014** `P1`: Every Explorer string is a message key. Explorer ships a not-found page, a content security policy per request and the shared failure state with a fix sentence and retry.
- [ ] **EXP-015** `P2`: An index serves search by hash, transactions by actor and account history before the public-access chain launches, so a long live chain is served without a scan.
- [ ] **EXP-016** `P1`: Every Explorer surface renders against a live chain. No demonstration data module and no seeded sample row exists.

### Test file: [platform/apps/explorer/src/explorer.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/explorer/src/explorer.test.ts)

- [ ] **EXP-002** `P1`: Verify in test: The navigation holds Overview, Blocks, Transactions, Records, Accounts, Contracts, Validators, Governance and Verify, in the production order and look.
- [ ] **EXP-003** `P1` *(tagged in test)*: Verify in test: The masthead search classifies a block number, a block hash, a transaction hash, a record key and an account, and opens the matching page.
- [ ] **EXP-004** `P1`: Verify in test: The chain home shows the stats bar with measured figures for latest block, average block interval, total transactions, validators and rate, refreshed on an interval, and the latest blocks and latest transactions with new-item banners. Live updates arrive through a Cerulea APIs stream.
- [ ] **EXP-007** `P1`: Verify in test: Records browsing lists collections, the records of a collection and one record with its collection, key, current value where the privacy class permits, version history and inclusion proof. A record in an encrypted collection shows its commitment and never its content.
- [ ] **EXP-008** `P1`: Verify in test: A validator page shows identity, standing, the component breakdown, uptime, authored blocks, missed slots, participation, custody challenge history and penalty record. No commission and no stake appear.
- [ ] **EXP-009** `P1`: Verify in test: Governance browsing shows proposals, votes, outcomes and executed changes.
- [ ] **EXP-011** `P1`: Verify in test: An account page lists the transactions and roles of an account. No balance, no staking figure, no transfer code and no wallet control appear anywhere in Explorer. No page submits a transaction.
- [ ] **EXP-012** `P2`: Verify in test: Contract pages show deployments on the WebAssembly and Ethereum Virtual Machine substrates with real artefacts. A read or write call that answers a fixed sentence never ships.
- [ ] **EXP-013** `P1`: Verify in test: Bridge messages appear beside transactions with endpoints, commitments, parties, nonces and anchors, never a payload. A private chain holds a publication switch for them.
- [ ] **EXP-014** `P1` *(tagged in test)*: Verify in test: Every Explorer string is a message key. Explorer ships a not-found page, a content security policy per request and the shared failure state with a fix sentence and retry.
- [ ] **EXP-015** `P2`: Verify in test: An index serves search by hash, transactions by actor and account history before the public-access chain launches, so a long live chain is served without a scan.
- [ ] **EXP-016** `P1`: Verify in test: Every Explorer surface renders against a live chain. No demonstration data module and no seeded sample row exists.

---

## [platform/apps/explorer/src/app/blocks/[height]/page.tsx](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/explorer/src/app/blocks/[height]/page.tsx)

**Requirements (1):**

- [ ] **EXP-005** `P1`: A block page shows height, hash, author, slot rank, committee, timestamp, domain roots, transaction count and commit weight.

### Test file: [platform/apps/explorer/src/explorer.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/explorer/src/explorer.test.ts)

- [ ] **EXP-005** `P1`: Verify in test: A block page shows height, hash, author, slot rank, committee, timestamp, domain roots, transaction count and commit weight.

---

## [platform/apps/explorer/src/app/transactions/[hash]/page.tsx](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/explorer/src/app/transactions/[hash]/page.tsx)

**Requirements (1):**

- [ ] **EXP-006** `P1`: The transactions list offers actor, action, block and status filters and pages backwards from a block position. A transaction page shows hash, actor, action, class, domain, status, inclusion proof and linked events. No value and no fee appear.

### Test file: [platform/apps/explorer/src/explorer.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/explorer/src/explorer.test.ts)

- [ ] **EXP-006** `P1`: Verify in test: The transactions list offers actor, action, block and status filters and pages backwards from a block position. A transaction page shows hash, actor, action, class, domain, status, inclusion proof and linked events. No value and no fee appear.

---

## [platform/apps/explorer/src/lib/verify.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/explorer/src/lib/verify.ts)

**Requirements (1):**

- [ ] **EXP-010** `P1`: The verification tool accepts a record and a proof and confirms inclusion independently in the browser. Contract source verification returns only with a real compile.

### Test file: [platform/apps/explorer/src/explorer.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/explorer/src/explorer.test.ts)

- [ ] **EXP-010** `P1` *(tagged in test)*: Verify in test: The verification tool accepts a record and a proof and confirms inclusion independently in the browser. Contract source verification returns only with a real compile.

---

