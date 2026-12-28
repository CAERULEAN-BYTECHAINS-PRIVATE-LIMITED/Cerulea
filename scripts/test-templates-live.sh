#!/usr/bin/env bash
set -euo pipefail

SECTOR="${SECTOR:-all}"
API_URL="${API_URL:-http://localhost:4000}"
RPC_URL="${RPC_URL:-http://127.0.0.1:9944}"
SIGNER_URI="${CERULEA_BRIDGE_SIGNER_URI:-//Alice}"
SLEEP_BETWEEN_SEC="${SLEEP_BETWEEN_SEC:-2}"
BRIDGE="./target/release/cerulea-api-bridge"
CURL="curl"
command -v curl.exe >/dev/null 2>&1 && CURL="curl.exe"

if [ ! -x "$BRIDGE" ]; then
  echo "ERROR: $BRIDGE not found. Build with: cargo build --release -p cerulea-tools --bin cerulea-api-bridge"
  exit 1
fi

TMPDIR="$(mktemp -d)"
trap 'rm -rf "$TMPDIR"' EXIT

if [ "$#" -gt 0 ]; then
  TEMPLATES="$*"
else
  case "$SECTOR" in
    ent-only)
      TEMPLATES="$($CURL -s "$API_URL/v1/templates" | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.templates.filter(t => t.sector === 'enterprise').map(t => t.id).join(' '));")"
      ;;
    govt-only)
      TEMPLATES="$($CURL -s "$API_URL/v1/templates" | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.templates.filter(t => t.sector === 'govt').map(t => t.id).join(' '));")"
      ;;
    shared)
      TEMPLATES="$($CURL -s "$API_URL/v1/templates?sector=shared" | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.templates.map(t => t.id).join(' '));")"
      ;;
    dapp)
      TEMPLATES="$($CURL -s "$API_URL/v1/templates?sector=dapp" | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.templates.map(t => t.id).join(' '));")"
      ;;
    all)
      TEMPLATES="$($CURL -s "$API_URL/v1/templates" | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.templates.filter(t => t.sector !== 'dapp').map(t => t.id).join(' '));")"
      ;;
    *)
      echo "Unknown SECTOR=$SECTOR (use: dapp | ent-only | govt-only | shared | all)"
      exit 1
      ;;
  esac
fi

TOTAL=0
PASSED=0
FAILED=0

for TID in $TEMPLATES; do
  TOTAL=$((TOTAL + 1))
  BP_FILE="$TMPDIR/$TID.json"
  $CURL -s "$API_URL/v1/blueprints/canonical/$TID" \
    | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); if (!d.blueprint) process.exit(1); console.log(JSON.stringify(d.blueprint, null, 2));" \
    > "$BP_FILE"

  OUT="$(CERULEA_BRIDGE_SIGNER_URI="$SIGNER_URI" "$BRIDGE" install-blueprint --rpc "$RPC_URL" --input "$BP_FILE" --substrate native 2>&1)" && STATUS=0 || STATUS=$?
  if [ "$STATUS" -ne 0 ] && echo "$OUT" | grep -q "confirmation deadline"; then
    echo "[RETRY] $TID waiting 8s for node finality..."
    sleep 8
    OUT="$(CERULEA_BRIDGE_SIGNER_URI="$SIGNER_URI" "$BRIDGE" install-blueprint --rpc "$RPC_URL" --input "$BP_FILE" --substrate native 2>&1)" && STATUS=0 || STATUS=$?
  fi

  if [ "$STATUS" -eq 0 ] && echo "$OUT" | grep -q '"ok":true'; then
    BLOCK="$(echo "$OUT" | tail -n1 | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.blockNumber);")"
    TX="$(echo "$OUT" | tail -n1 | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.txHash.slice(0,14));")"
    echo "[PASS] $TID (block #$BLOCK, tx ${TX}...)"
    PASSED=$((PASSED + 1))
  else
    echo "[FAIL] $TID -> $(echo "$OUT" | head -n 3 | tr '\n' ' ')"
    FAILED=$((FAILED + 1))
  fi

  if [ "$SLEEP_BETWEEN_SEC" -gt 0 ]; then
    sleep "$SLEEP_BETWEEN_SEC"
  fi
done

echo ""
echo "=== Live On-Chain Results (SECTOR=$SECTOR): $PASSED/$TOTAL passed, $FAILED failed ==="
[ "$FAILED" -eq 0 ]
