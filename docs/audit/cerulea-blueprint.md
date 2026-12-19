# Directory Audit: `cerulea-blueprint/`

Blueprint schema, types, collections, rules, workflows, expressions, composition, and canonical codec.

- **Back to index:** [README.md](file:///C:/Users/bharat/Downloads/Cerulea/docs/audit/README.md)

---

## [cerulea-blueprint/src/lib.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/lib.rs)

**Requirements (5):**

- [ ] **BLP-001** `P1`: Cerulea holds every element a person builds in one Blueprint document with twelve sections: Types, Collections, Identities, Permissions, Rules, Actions, Workflows, Events, Views, Integrations, Governance and Economics.
- [ ] **BLP-002** `P1`: Every Blueprint element carries a declared type. The schema makes an invalid state unrepresentable. A document that fails the schema is refused with the exact location of the fault.
- [ ] **BLP-020** `P1`: Every primitive type round-trips through encoding and decoding without loss.
- [ ] **BLP-023** `P1`: The outcomes a person selected, the installed modules and the chosen links are carried inside the Blueprint, so that every disclosure level reads and writes one document. A round-trip test proves that level one, every step screen and level four read and write the same document unchanged.
- [ ] **BLP-031** `P1`: The Blueprint stays the source of truth on all three substrates. The substrate is a delivery option selected per project and, in the advanced case, per module. Moving between substrates changes a selection and redeploys with the model untouched.

### Test file: [cerulea-blueprint/src/lib_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/lib_tests.rs)

- [ ] **BLP-001** `P1`: Verify in test: Cerulea holds every element a person builds in one Blueprint document with twelve sections: Types, Collections, Identities, Permissions, Rules, Actions, Workflows, Events, Views, Integrations, Governance and Economics.
- [ ] **BLP-002** `P1`: Verify in test: Every Blueprint element carries a declared type. The schema makes an invalid state unrepresentable. A document that fails the schema is refused with the exact location of the fault.
- [ ] **BLP-020** `P1`: Verify in test: Every primitive type round-trips through encoding and decoding without loss.
- [ ] **BLP-023** `P1`: Verify in test: The outcomes a person selected, the installed modules and the chosen links are carried inside the Blueprint, so that every disclosure level reads and writes one document. A round-trip test proves that level one, every step screen and level four read and write the same document unchanged.
- [ ] **BLP-031** `P1`: Verify in test: The Blueprint stays the source of truth on all three substrates. The substrate is a delivery option selected per project and, in the advanced case, per module. Moving between substrates changes a selection and redeploys with the model untouched.

### Test file: [cerulea-blueprint/src/codec_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/codec_tests.rs)

- [ ] **BLP-001** `P1`: Verify in test: Cerulea holds every element a person builds in one Blueprint document with twelve sections: Types, Collections, Identities, Permissions, Rules, Actions, Workflows, Events, Views, Integrations, Governance and Economics.
- [ ] **BLP-002** `P1`: Verify in test: Every Blueprint element carries a declared type. The schema makes an invalid state unrepresentable. A document that fails the schema is refused with the exact location of the fault.
- [ ] **BLP-020** `P1`: Verify in test: Every primitive type round-trips through encoding and decoding without loss.
- [ ] **BLP-023** `P1`: Verify in test: The outcomes a person selected, the installed modules and the chosen links are carried inside the Blueprint, so that every disclosure level reads and writes one document. A round-trip test proves that level one, every step screen and level four read and write the same document unchanged.
- [ ] **BLP-031** `P1`: Verify in test: The Blueprint stays the source of truth on all three substrates. The substrate is a delivery option selected per project and, in the advanced case, per module. Moving between substrates changes a selection and redeploys with the model untouched.

---

## [cerulea-blueprint/src/migrate.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/migrate.rs)

**Requirements (1):**

- [ ] **BLP-003** `P1`: Every Blueprint carries a schema version. Migration between schema versions is defined, tested forward and tested in rollback.

### Test file: [cerulea-blueprint/src/migrate.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/migrate.rs)

- [ ] **BLP-003** `P1` *(tagged in test)*: Verify in test: Every Blueprint carries a schema version. Migration between schema versions is defined, tested forward and tested in rollback.

---

## [cerulea-blueprint/src/address.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/address.rs)

**Requirements (1):**

- [ ] **BLP-004** `P1`: The identifier of a Blueprint is the hash of its canonical encoding. Canonical encoding fixes field order and carries no optional whitespace. Two identical Blueprints produce one identifier. Any change produces a new identifier.

### Test file: [cerulea-blueprint/src/address_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/address_tests.rs)

- [ ] **BLP-004** `P1`: Verify in test: The identifier of a Blueprint is the hash of its canonical encoding. Canonical encoding fixes field order and carries no optional whitespace. Two identical Blueprints produce one identifier. Any change produces a new identifier.

---

## [cerulea-blueprint/src/types.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/types.rs)

**Requirements (1):**

- [ ] **BLP-005** `P1`: The Types section holds records, enumerations, sum types, lists, maps, optionals, fixed-point decimals with an explicit scale, timestamps, identities, hashes and references to other records. Floating point never appears in a Blueprint.

### Test file: [cerulea-blueprint/src/types_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/types_tests.rs)

- [ ] **BLP-005** `P1`: Verify in test: The Types section holds records, enumerations, sum types, lists, maps, optionals, fixed-point decimals with an explicit scale, timestamps, identities, hashes and references to other records. Floating point never appears in a Blueprint.

---

## [cerulea-blueprint/src/fold.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/fold.rs)

**Requirements (1):**

- [ ] **BLP-017** `P1`: The primitive set spans data construction and destruction, conditionals, pattern matching, bounded iteration through fold, effects, time, identity and error handling with compensation.

### Test file: [cerulea-blueprint/src/fold_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/fold_tests.rs)

- [ ] **BLP-017** `P1`: Verify in test: The primitive set spans data construction and destruction, conditionals, pattern matching, bounded iteration through fold, effects, time, identity and error handling with compensation.

---

## [cerulea-blueprint/src/collections.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/collections.rs)

**Requirements (1):**

- [ ] **BLP-006** `P1`: The Collections section holds, for every collection, the record type, the primary key, the secondary indexes, the privacy class, the retention rule and the purpose declaration. A collection carrying personal data without consent tracking, purpose, retention and erasure support fails validation.

### Test file: [cerulea-blueprint/src/collections_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/collections_tests.rs)

- [ ] **BLP-006** `P1`: Verify in test: The Collections section holds, for every collection, the record type, the primary key, the secondary indexes, the privacy class, the retention rule and the purpose declaration. A collection carrying personal data without consent tracking, purpose, retention and erasure support fails validation.

---

## [cerulea-blueprint/src/identities.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/identities.rs)

**Requirements (1):**

- [ ] **BLP-007** `P1`: The Identities section holds organisational units, roles, credential requirements and delegation chains with scope and expiry.

### Test file: [cerulea-blueprint/src/identities_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/identities_tests.rs)

- [ ] **BLP-007** `P1`: Verify in test: The Identities section holds organisational units, roles, credential requirements and delegation chains with scope and expiry.

---

## [cerulea-blueprint/src/permissions.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/permissions.rs)

**Requirements (1):**

- [ ] **BLP-008** `P1`: The Permissions section holds a capability matrix that resolves to field level and row level for every role against every collection and action.

### Test file: [cerulea-blueprint/src/permissions_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/permissions_tests.rs)

- [ ] **BLP-008** `P1`: Verify in test: The Permissions section holds a capability matrix that resolves to field level and row level for every role against every collection and action.

---

## [cerulea-blueprint/src/rules.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/rules.rs)

**Requirements (1):**

- [ ] **BLP-009** `P1`: The Rules section holds invariants that hold at all times and preconditions that gate specific actions. Every rule carries the plain sentence the person wrote beside its formal form.

### Test file: [cerulea-blueprint/src/rules_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/rules_tests.rs)

- [ ] **BLP-009** `P1`: Verify in test: The Rules section holds invariants that hold at all times and preconditions that gate specific actions. Every rule carries the plain sentence the person wrote beside its formal form.

### Test file: [cerulea-blueprint/src/actions_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/actions_tests.rs)

- [ ] **BLP-009** `P1`: Verify in test: The Rules section holds invariants that hold at all times and preconditions that gate specific actions. Every rule carries the plain sentence the person wrote beside its formal form.

---

## [cerulea-blueprint/src/workflows.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/workflows.rs)

**Requirements (1):**

- [ ] **BLP-010** `P1`: The Actions section holds, for every action, its parameters, preconditions, effect sequence, emitted events, transaction class and permitted roles.

### Test file: [cerulea-blueprint/src/workflows_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/workflows_tests.rs)

- [ ] **BLP-010** `P1`: Verify in test: The Actions section holds, for every action, its parameters, preconditions, effect sequence, emitted events, transaction class and permitted roles.

---

## [cerulea-blueprint/src/events.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/events.rs)

**Requirements (1):**

- [ ] **BLP-011** `P1`: The Workflows section holds states, guarded transitions, timers and deadlines. A workflow with an unreachable state or a dead-end state is reported by name.

### Test file: [cerulea-blueprint/src/lib_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/lib_tests.rs)

- [ ] **BLP-011** `P1`: Verify in test: The Workflows section holds states, guarded transitions, timers and deadlines. A workflow with an unreachable state or a dead-end state is reported by name.

---

## [cerulea-blueprint/src/interface.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/interface.rs)

**Requirements (1):**

- [ ] **BLP-012** `P1`: The Events section holds typed records written to the audit log and consumed by subscribers.

### Test file: [cerulea-blueprint/src/interface_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/interface_tests.rs)

- [ ] **BLP-012** `P1`: Verify in test: The Events section holds typed records written to the audit log and consumed by subscribers.

---

## [cerulea-blueprint/src/views.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/views.rs)

**Requirements (1):**

- [ ] **BLP-013** `P1`: The Views section holds declarative queries with projection, filter, sort, aggregate and join, and the generated interface in the same typed form as the data model.

### Test file: [cerulea-blueprint/src/views_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/views_tests.rs)

- [ ] **BLP-013** `P1`: Verify in test: The Views section holds declarative queries with projection, filter, sort, aggregate and join, and the generated interface in the same typed form as the data model.

---

## [cerulea-blueprint/src/integrations.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/integrations.rs)

**Requirements (1):**

- [ ] **BLP-014** `P1`: The Integrations section holds oracle feeds, bridge endpoints, external triggers, attestation requirements and the provider connections selected in the Integrations step, with credentials withheld from the document.

### Test file: [cerulea-blueprint/src/integrations_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/integrations_tests.rs)

- [ ] **BLP-014** `P1`: Verify in test: The Integrations section holds oracle feeds, bridge endpoints, external triggers, attestation requirements and the provider connections selected in the Integrations step, with credentials withheld from the document.

---

## [cerulea-blueprint/src/governance.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/governance.rs)

**Requirements (1):**

- [ ] **BLP-015** `P1`: The Governance section holds the upgrade authority, the quorum rules and the change process of the deployment. For a Government deployment it names every organisation whose agreement a structural change needs.

### Test file: [cerulea-blueprint/src/governance_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/governance_tests.rs)

- [ ] **BLP-015** `P1`: Verify in test: The Governance section holds the upgrade authority, the quorum rules and the change process of the deployment. For a Government deployment it names every organisation whose agreement a structural change needs.

---

## [cerulea-blueprint/src/economics.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/economics.rs)

**Requirements (1):**

- [ ] **BLP-016** `P1`: The Economics section is present where a deployment uses a unit of account and absent otherwise. Its fields describe revenue and payments in fiat currencies.

### Test file: [cerulea-blueprint/src/economics_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/economics_tests.rs)

- [ ] **BLP-016** `P1`: Verify in test: The Economics section is present where a deployment uses a unit of account and absent otherwise. Its fields describe revenue and payments in fiat currencies.

---

## [cerulea-blueprint/src/compose.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/compose.rs)

**Requirements (1):**

- [ ] **BLP-018** `P1`: A person groups any subgraph into a named reusable block with typed inputs and outputs. The block appears in the palette and composes further. A composed block behaves identically to the subgraph it replaced. A cycle in composition is detected and reported.

### Test file: [cerulea-blueprint/src/compose_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/compose_tests.rs)

- [ ] **BLP-018** `P1`: Verify in test: A person groups any subgraph into a named reusable block with typed inputs and outputs. The block appears in the palette and composes further. A composed block behaves identically to the subgraph it replaced. A cycle in composition is detected and reported.

### Test file: [cerulea-blueprint/tests/fragments.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/tests/fragments.rs)

- [ ] **BLP-018** `P1`: Verify in test: A person groups any subgraph into a named reusable block with typed inputs and outputs. The block appears in the palette and composes further. A composed block behaves identically to the subgraph it replaced. A cycle in composition is detected and reported.

---

## [cerulea-blueprint/src/expression.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/expression.rs)

**Requirements (1):**

- [ ] **BLP-019** `P1`: The expression layer is a typed formula language with live evaluation, autocomplete and inline fault reporting. The layer stays declarative and typed.

### Test file: [cerulea-blueprint/src/expression_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/expression_tests.rs)

- [ ] **BLP-019** `P1`: Verify in test: The expression layer is a typed formula language with live evaluation, autocomplete and inline fault reporting. The layer stays declarative and typed.

---

## [cerulea-blueprint/src/schema_export.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/schema_export.rs)

**Requirements (1):**

- [ ] **BLP-024** `P2`: The Blueprint schema file ships into Studio, Cerulea APIs and the chain crate, and the three copies are proven identical by a test on every merge.

### Test file: [cerulea-blueprint/src/schema_export_tests.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/src/schema_export_tests.rs)

- [ ] **BLP-024** `P2`: Verify in test: The Blueprint schema file ships into Studio, Cerulea APIs and the chain crate, and the three copies are proven identical by a test on every merge.

### Test file: [cerulea-blueprint/tests/amf_parity.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-blueprint/tests/amf_parity.rs)

- [ ] **BLP-024** `P2`: Verify in test: The Blueprint schema file ships into Studio, Cerulea APIs and the chain crate, and the three copies are proven identical by a test on every merge.

---

