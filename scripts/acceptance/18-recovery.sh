#!/usr/bin/env bash
# ACC-018: Backup, restoration, and exit-export recovery checks.
# Evidence: test-results/acceptance/18-recovery/

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"
acc_init "18-recovery"

PKG="$(acc_find_pnpm)"
if [ -z "$PKG" ]; then
  acc_skip "apis-recovery" "Neither pnpm nor npm is installed."
else
  acc_run "apis-recovery" "$PKG" --prefix "$ACC_ROOT/platform/apps/apis" test -- src/apis.test.ts
fi

if command -v cargo >/dev/null 2>&1; then
  acc_run "chain-recovery" cargo test --manifest-path "$ACC_ROOT/Cargo.toml" -p cerulea-node --test recovery_test
else
  acc_skip "chain-recovery" "cargo is not installed."
fi

acc_finish
