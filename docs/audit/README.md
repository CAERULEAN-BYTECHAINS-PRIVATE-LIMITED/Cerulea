# Cerulea SRS Directory & File-by-File Audit Kit

All **594 requirements** from the Cerulea Software Requirements Specification (Version 1.0) are split **directory by directory**, and inside each markdown file every **source file** is paired directly with its **test file(s)** and exact requirement list.

- **Printable PDF:** [Cerulea-SRS-Per-File-Audit.pdf](file:///C:/Users/bharat/Downloads/Cerulea/docs/audit/Cerulea-SRS-Per-File-Audit.pdf)

## Audit Files by Directory

| Markdown File | Repository Directory | Source Files | Primary Reqs | Files Missing Tests |
| :--- | :--- | :---: | :---: | :---: |
| [cerulea-blueprint.md](file:///C:/Users/bharat/Downloads/Cerulea/docs/audit/cerulea-blueprint.md) | `cerulea-blueprint/` | 19 | 22 | 0 |
| [cerulea-primitives.md](file:///C:/Users/bharat/Downloads/Cerulea/docs/audit/cerulea-primitives.md) | `cerulea-primitives/` | 5 | 0 | 0 |
| [cerulea-pallets.md](file:///C:/Users/bharat/Downloads/Cerulea/docs/audit/cerulea-pallets.md) | `cerulea-pallets/` | 38 | 54 | 0 |
| [cerulea-runtime.md](file:///C:/Users/bharat/Downloads/Cerulea/docs/audit/cerulea-runtime.md) | `cerulea-runtime/` | 3 | 0 | 0 |
| [cerulea-consensus.md](file:///C:/Users/bharat/Downloads/Cerulea/docs/audit/cerulea-consensus.md) | `cerulea-consensus/` | 21 | 29 | 0 |
| [cerulea-node.md](file:///C:/Users/bharat/Downloads/Cerulea/docs/audit/cerulea-node.md) | `cerulea-node/` | 8 | 41 | 0 |
| [cerulea-platform-api.md](file:///C:/Users/bharat/Downloads/Cerulea/docs/audit/cerulea-platform-api.md) | `cerulea-platform-api/` | 1 | 0 | 0 |
| [platform-apps-apis.md](file:///C:/Users/bharat/Downloads/Cerulea/docs/audit/platform-apps-apis.md) | `platform/apps/apis/` | 21 | 174 | 0 |
| [platform-apps-frontend.md](file:///C:/Users/bharat/Downloads/Cerulea/docs/audit/platform-apps-frontend.md) | `platform/apps/frontend/` | 22 | 170 | 18 |
| [platform-apps-explorer.md](file:///C:/Users/bharat/Downloads/Cerulea/docs/audit/platform-apps-explorer.md) | `platform/apps/explorer/` | 5 | 16 | 0 |
| [platform-apps-dashboard.md](file:///C:/Users/bharat/Downloads/Cerulea/docs/audit/platform-apps-dashboard.md) | `platform/apps/dashboard/` | 4 | 14 | 0 |
| [security-ops-docs.md](file:///C:/Users/bharat/Downloads/Cerulea/docs/audit/security-ops-docs.md) | `security/, scripts/, guardrails/, .github/, docs/` | 9 | 74 | 0 |

## Known Gaps Already Identified

1. **Frontend Studio test gap:** 18 of 21 audited Studio files under `platform/apps/frontend/` have no dedicated unit/component test file yet (marked `Test file: NONE FOUND` in [platform-apps-frontend.md](file:///C:/Users/bharat/Downloads/Cerulea/docs/audit/platform-apps-frontend.md)).
2. **Legacy PoS / PoI symbols still present in chain crates:**
   - [pallet-cerulea-dcf/src/lib.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-dcf/src/lib.rs): `pos_weight` (4), `poi_weight` (4), `stake_score` (33), `inference_score` (38), `update_validator_stake_score` (3), `ValidatorPoiScoreUpdated` (1), `get_consensus_weights` (1).
   - [pallet-cerulea-registry/src/lib.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-pallets/pallet-cerulea-registry/src/lib.rs): `stake_score` (1), `inference_score` (1).
   - [cerulea-runtime/src/apis.rs](file:///C:/Users/bharat/Downloads/Cerulea/cerulea-runtime/src/apis.rs): `get_consensus_weights` 2-tuple runtime API.
3. **Pending Rust verification in WSL:**
   - `CARGO_PROFILE_DEV_DEBUG=0 cargo test -j 2 -p pallet-cerulea-dcf`
   - `CARGO_PROFILE_DEV_DEBUG=0 cargo test -j 2 -p pallet-cerulea-registry`
   - `CARGO_PROFILE_DEV_DEBUG=0 cargo test -j 2 -p cerulea-runtime`
   - `CARGO_PROFILE_DEV_DEBUG=0 cargo test -j 2 -p cerulea-consensus`
   - `TMPDIR=/var/tmp CARGO_PROFILE_DEV_DEBUG=0 cargo test -j 1 -p cerulea-node --test acceptance_suite`
