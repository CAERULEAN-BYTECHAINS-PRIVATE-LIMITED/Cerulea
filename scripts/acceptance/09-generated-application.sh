#!/usr/bin/env bash
# ACC-009: The generated application works (schema, formulas, versioning, app engine).
# Evidence: test-results/acceptance/09-generated-application/

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"
acc_init "09-generated-application"

PKG="$(acc_find_pnpm)"
if [ -z "$PKG" ]; then
  acc_skip "tooling" "Neither pnpm nor npm is installed."
  acc_finish
  exit 0
fi

acc_run "apis-app-engine" "$PKG" --prefix "$ACC_ROOT/platform/apps/apis" test -- src/apis.test.ts
acc_run "apis-versioning" "$PKG" --prefix "$ACC_ROOT/platform/apps/apis" test -- src/blp021-versioning.test.ts
acc_run "apis-formulas" "$PKG" --prefix "$ACC_ROOT/platform/apps/apis" test -- src/formula-blp019.test.ts

acc_finish
