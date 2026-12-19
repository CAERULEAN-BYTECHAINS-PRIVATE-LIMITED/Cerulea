#!/usr/bin/env bash
# ACC-015: Security controls and forbidden-term guardrails pass.
# Evidence: test-results/acceptance/15-security/

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"
acc_init "15-security"

acc_run "term-check" bash "$ACC_ROOT/scripts/term-check.sh" "$ACC_ROOT"

if [ -f "$ACC_ROOT/scripts/security-gate.sh" ]; then
  acc_run "security-gate" bash "$ACC_ROOT/scripts/security-gate.sh"
else
  acc_skip "security-gate" "scripts/security-gate.sh not present."
fi

acc_finish
