#!/usr/bin/env bash
# Shared helpers for Cerulea service acceptance runners (NFR-022).
# Writes evidence logs under test-results/acceptance/<criterion>/.

set -euo pipefail

ACC_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ACC_EVIDENCE_BASE="${ACC_EVIDENCE_DIR:-$ACC_ROOT/test-results/acceptance}"

acc_init() {
  local criterion="$1"
  ACC_CRITERION="$criterion"
  ACC_OUT="$ACC_EVIDENCE_BASE/$criterion"
  mkdir -p "$ACC_OUT"
  ACC_FAILURES=0
  ACC_SKIPS=0
  ACC_PASSES=0
  echo "=== Acceptance: $criterion ==="
  echo "Evidence dir: $ACC_OUT"
  echo "Started: $(date -u '+%Y-%m-%dT%H:%M:%SZ')"
}

acc_run() {
  local label="$1"
  local logfile="$ACC_OUT/${label}.log"
  shift
  echo "[RUN] $label: $*"
  if "$@" >"$logfile" 2>&1; then
    echo "[PASS] $label (log: $logfile)"
    ACC_PASSES=$((ACC_PASSES + 1))
  else
    local rc=$?
    echo "[FAIL] $label (exit $rc, log: $logfile)"
    ACC_FAILURES=$((ACC_FAILURES + 1))
  fi
}

acc_skip() {
  local label="$1"
  local reason="$2"
  local logfile="$ACC_OUT/${label}.log"
  echo "SKIPPED: $reason" >"$logfile"
  echo "[SKIP] $label: $reason"
  ACC_SKIPS=$((ACC_SKIPS + 1))
}

acc_finish() {
  local summary="$ACC_OUT/summary.txt"
  {
    echo "criterion=$ACC_CRITERION"
    echo "passed=$ACC_PASSES"
    echo "failed=$ACC_FAILURES"
    echo "skipped=$ACC_SKIPS"
    echo "finished=$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
  } >"$summary"
  echo "=== Summary ($ACC_CRITERION): passed=$ACC_PASSES failed=$ACC_FAILURES skipped=$ACC_SKIPS ==="
  if [ "$ACC_FAILURES" -gt 0 ]; then
    exit 1
  fi
}

acc_find_pnpm() {
  if command -v pnpm >/dev/null 2>&1; then
    echo "pnpm"
  elif command -v npm >/dev/null 2>&1; then
    echo "npm"
  else
    echo ""
  fi
}
