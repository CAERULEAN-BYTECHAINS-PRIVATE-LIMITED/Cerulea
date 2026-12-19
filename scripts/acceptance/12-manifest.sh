#!/usr/bin/env bash
# ACC-012: The Access Manifest and deployment manifest are complete.
# Evidence: test-results/acceptance/12-manifest/

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"
acc_init "12-manifest"

PKG="$(acc_find_pnpm)"
if [ -z "$PKG" ]; then
  acc_skip "tooling" "Neither pnpm nor npm is installed."
  acc_finish
  exit 0
fi

acc_run "compiler-manifest-production" "$PKG" --prefix "$ACC_ROOT/platform/apps/apis" test -- src/compiler-amf.test.ts
acc_run "studio-manifest-views" "$PKG" --prefix "$ACC_ROOT/platform/apps/frontend" test -- src/__tests__/amf008-deployment-manifest.test.ts
acc_run "studio-schema-parity" "$PKG" --prefix "$ACC_ROOT/platform/apps/frontend" test -- src/__tests__/blp024-schema-parity.test.ts

acc_finish
