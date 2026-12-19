#!/usr/bin/env bash
# ACC-010: The generated surface works and route coverage matches the route manifest.
# Evidence: test-results/acceptance/10-generated-surface/

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"
acc_init "10-generated-surface"

PKG="$(acc_find_pnpm)"
if [ -z "$PKG" ]; then
  acc_skip "tooling" "Neither pnpm nor npm is installed."
  acc_finish
  exit 0
fi

acc_run "route-coverage" "$PKG" --prefix "$ACC_ROOT/platform/apps/apis" test -- src/routes-coverage.test.ts
acc_run "schema-copy" "$PKG" --prefix "$ACC_ROOT/platform/apps/apis" test -- src/schema-copy.test.ts
acc_run "surface-endpoints" "$PKG" --prefix "$ACC_ROOT/platform/apps/apis" test -- src/apis.test.ts

acc_finish
