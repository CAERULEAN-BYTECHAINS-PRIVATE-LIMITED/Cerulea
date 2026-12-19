#!/usr/bin/env bash
# Runs all non-AI service acceptance runners under scripts/acceptance/ (NFR-022).
# Criterion 11 (Cerulea AI / Intelligence) is intentionally excluded from this runner.

set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
SUMMARY="$ROOT/test-results/acceptance/summary.txt"
mkdir -p "$(dirname "$SUMMARY")"

RUNNERS=(
  "06-non-technical-journey.sh"
  "09-generated-application.sh"
  "10-generated-surface.sh"
  "12-manifest.sh"
  "13-atomic-deployment.sh"
  "15-security.sh"
  "18-recovery.sh"
)

FAILED=0
: >"$SUMMARY"
for runner in "${RUNNERS[@]}"; do
  echo ""
  echo ">>> Running $runner"
  if bash "$HERE/$runner"; then
    echo "PASS $runner" | tee -a "$SUMMARY"
  else
    echo "FAIL $runner" | tee -a "$SUMMARY"
    FAILED=$((FAILED + 1))
  fi
done

echo ""
echo "Acceptance summary written to $SUMMARY"
if [ "$FAILED" -gt 0 ]; then
  echo "$FAILED runner(s) failed."
  exit 1
fi
echo "All non-AI acceptance runners passed."
