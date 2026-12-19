#!/usr/bin/env bash
# ACC-013: Atomic deployment stages, solver validity, and multi-process validator check.
# Evidence: test-results/acceptance/13-atomic-deployment/

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"
acc_init "13-atomic-deployment"

PKG="$(acc_find_pnpm)"
if [ -z "$PKG" ]; then
  acc_skip "tooling" "Neither pnpm nor npm is installed."
else
  acc_run "dcf-solver" "$PKG" --prefix "$ACC_ROOT/platform/apps/apis" test -- src/dcf-solver.test.ts
  acc_run "apis-deployment-rollback" "$PKG" --prefix "$ACC_ROOT/platform/apps/apis" test -- src/apis.test.ts
fi

if [ -n "${CERULEA_NODE_BIN:-}" ] && [ -x "${CERULEA_NODE_BIN}" ]; then
  acc_run "three-validator-processes" cargo test --manifest-path "$ACC_ROOT/Cargo.toml" -p cerulea-node --test acceptance_suite criterion_one_three_validator_processes_produce_and_agree_on_blocks -- --nocapture
else
  acc_skip "three-validator-processes" "Set CERULEA_NODE_BIN to a compiled cerulea-node binary to run the 3-process deployment check."
fi

acc_finish
