# Cerulea Acceptance Runners (`NFR-022`)

These scripts execute the non-AI service acceptance checks and record logs under `test-results/acceptance/<criterion>/`.

## Runners

1. **`06-non-technical-journey.sh`**: Studio canvas, round-trip, deployment manifest, and Cerulea APIs journey checks.
2. **`09-generated-application.sh`**: Generated application engine, Blueprint versioning, and formula evaluation checks.
3. **`10-generated-surface.sh`**: Route manifest coverage, schema copy parity, and surface endpoint checks.
4. **`12-manifest.sh`**: Compiler Access Manifest generation and Studio manifest/schema parity checks.
5. **`13-atomic-deployment.sh`**: DCF solver validity, atomic deployment rollback tests, and optional 3-process validator verification when `CERULEA_NODE_BIN` is set.
6. **`15-security.sh`**: Guardrail forbidden-term check and `scripts/security-gate.sh`.
7. **`18-recovery.sh`**: APIs recovery/snapshot tests and `cerulea-node` `recovery_test`.
8. **`run-all.sh`**: Runs all non-AI runners above and writes `test-results/acceptance/summary.txt`.

Criterion 11 (Cerulea AI / Intelligence) is outside the scope of this non-AI runner set.
