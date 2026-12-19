# Directory Audit: `platform/apps/dashboard/`

Cerulea Dashboard: 15 operational panels, 2FA sign-in, in-memory session, and shared loading/error/empty states.

- **Back to index:** [README.md](file:///C:/Users/bharat/Downloads/Cerulea/docs/audit/README.md)

---

## [platform/apps/dashboard/src/lib/panels.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/dashboard/src/lib/panels.ts)

**Requirements (2):**

- [ ] **DSH-001** `P1`: Dashboard holds the fifteen panels above in that order, plus a panel index page listing them with one sentence each.
- [ ] **DSH-002** `P1`: Every panel issues a real request through Cerulea APIs and renders its result. A search for a hardcoded data array across Dashboard returns nothing.

### Test file: [platform/apps/dashboard/src/dashboard.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/dashboard/src/dashboard.test.ts)

- [ ] **DSH-001** `P1` *(tagged in test)*: Verify in test: Dashboard holds the fifteen panels above in that order, plus a panel index page listing them with one sentence each.
- [ ] **DSH-002** `P1`: Verify in test: Every panel issues a real request through Cerulea APIs and renders its result. A search for a hardcoded data array across Dashboard returns nothing.

---

## [platform/apps/dashboard/src/components/DashboardAuthProvider.tsx](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/dashboard/src/components/DashboardAuthProvider.tsx)

**Requirements (1):**

- [ ] **DSH-003** `P1`: Dashboard signs in to Cerulea APIs with the address, the password and the second factor code, holds the session in memory and gates every panel on a workspace.

### Test file: [platform/apps/dashboard/src/dashboard.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/dashboard/src/dashboard.test.ts)

- [ ] **DSH-003** `P1` *(tagged in test)*: Verify in test: Dashboard signs in to Cerulea APIs with the address, the password and the second factor code, holds the session in memory and gates every panel on a workspace.

---

## [platform/apps/dashboard/src/components/PanelViews.tsx](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/dashboard/src/components/PanelViews.tsx)

**Requirements (10):**

- [ ] **DSH-004** `P1`: Overview shows health, measured throughput, latency and the open items per deployment, each with a fix sentence.
- [ ] **DSH-005** `P1`: Networks shows every deployment with status, height, peers and region. Nodes shows process state, memory, processor time, version and peers per node.
- [ ] **DSH-006** `P1`: Validators shows set membership, standing with its parts, custody challenge history and eligibility. Consensus shows the active profile, the class thresholds from the installed manifest and recent commit weights.
- [ ] **DSH-007** `P1`: Data shows collections, record counts, growth and storage. Workflows shows settled, waiting, stalled and breached instances. Governance shows open proposals, voting status and change history.
- [ ] **DSH-008** `P1`: Interfaces shows every generated endpoint with traffic, error rate and latency percentiles from the request observatory, and the bridges section.
- [ ] **DSH-009** `P1`: Keys issues, rotates and revokes keys with scopes, limits, expiry and usage. The secret shows once with a copy control.
- [ ] **DSH-010** `P1`: Audit filters, searches and exports the event log. Security shows authentication events, denied operations and anomaly alerts.
- [ ] **DSH-011** `P1`: Versions shows Blueprint versions with their content addresses, migration history and rollback windows, and rollback acts on the real route.
- [ ] **DSH-012** `P2`: Billing shows the tier, the licence state, usage against quota, metered usage and invoices, and carries the plan, add-on, payment and invoice actions of section 3.3.14 where the owner places them in Dashboard.
- [ ] **DSH-013** `P1`: Support opens and closes requests and produces a diagnostics bundle containing logs, health figures and the current manifest, with customer records excluded and the log lines limited to the deployment.

### Test file: [platform/apps/dashboard/src/dashboard.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/dashboard/src/dashboard.test.ts)

- [ ] **DSH-004** `P1` *(tagged in test)*: Verify in test: Overview shows health, measured throughput, latency and the open items per deployment, each with a fix sentence.
- [ ] **DSH-005** `P1`: Verify in test: Networks shows every deployment with status, height, peers and region. Nodes shows process state, memory, processor time, version and peers per node.
- [ ] **DSH-006** `P1`: Verify in test: Validators shows set membership, standing with its parts, custody challenge history and eligibility. Consensus shows the active profile, the class thresholds from the installed manifest and recent commit weights.
- [ ] **DSH-007** `P1`: Verify in test: Data shows collections, record counts, growth and storage. Workflows shows settled, waiting, stalled and breached instances. Governance shows open proposals, voting status and change history.
- [ ] **DSH-008** `P1`: Verify in test: Interfaces shows every generated endpoint with traffic, error rate and latency percentiles from the request observatory, and the bridges section.
- [ ] **DSH-009** `P1`: Verify in test: Keys issues, rotates and revokes keys with scopes, limits, expiry and usage. The secret shows once with a copy control.
- [ ] **DSH-010** `P1` *(tagged in test)*: Verify in test: Audit filters, searches and exports the event log. Security shows authentication events, denied operations and anomaly alerts.
- [ ] **DSH-011** `P1`: Verify in test: Versions shows Blueprint versions with their content addresses, migration history and rollback windows, and rollback acts on the real route.
- [ ] **DSH-012** `P2`: Verify in test: Billing shows the tier, the licence state, usage against quota, metered usage and invoices, and carries the plan, add-on, payment and invoice actions of section 3.3.14 where the owner places them in Dashboard.
- [ ] **DSH-013** `P1`: Verify in test: Support opens and closes requests and produces a diagnostics bundle containing logs, health figures and the current manifest, with customer records excluded and the log lines limited to the deployment.

---

## [platform/apps/dashboard/src/components/PanelClient.tsx](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/dashboard/src/components/PanelClient.tsx)

**Requirements (1):**

- [ ] **DSH-014** `P1`: Every panel shares the loading state, the failure state with a fix sentence and Read again, and the empty state. Every Dashboard string is a message key and the content security policy carries a nonce per request.

### Test file: [platform/apps/dashboard/src/dashboard.test.ts](file:///C:/Users/bharat/Downloads/Cerulea/platform/apps/dashboard/src/dashboard.test.ts)

- [ ] **DSH-014** `P1` *(tagged in test)*: Verify in test: Every panel shares the loading state, the failure state with a fix sentence and Read again, and the empty state. Every Dashboard string is a message key and the content security policy carries a nonce per request.

---

