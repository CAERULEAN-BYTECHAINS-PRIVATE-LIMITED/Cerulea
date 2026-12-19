#!/usr/bin/env bash
# ACC-006: A non-technical journey completes end to end across Studio and Cerulea APIs.
# Evidence: test-results/acceptance/06-non-technical-journey/

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"
acc_init "06-non-technical-journey"

PKG="$(acc_find_pnpm)"
if [ -z "$PKG" ]; then
  acc_skip "tooling" "Neither pnpm nor npm is installed."
  acc_finish
  exit 0
fi

acc_run "studio-canvas-engine" "$PKG" --prefix "$ACC_ROOT/platform/apps/frontend" test -- src/__tests__/blp023-canvas-engine.test.ts
acc_run "studio-roundtrip" "$PKG" --prefix "$ACC_ROOT/platform/apps/frontend" test -- src/__tests__/blp023-roundtrip.test.ts
acc_run "studio-deployment-manifest" "$PKG" --prefix "$ACC_ROOT/platform/apps/frontend" test -- src/__tests__/amf008-deployment-manifest.test.ts
acc_run "apis-journey" "$PKG" --prefix "$ACC_ROOT/platform/apps/apis" test -- src/apis.test.ts

acc_finish
