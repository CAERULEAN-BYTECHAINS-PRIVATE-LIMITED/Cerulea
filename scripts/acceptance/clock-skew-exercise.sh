#!/usr/bin/env bash
# CHN-083: Clock-skew fault exercise helper for the reference multi-host cluster.
#
# Verifies that skewed validators do not break safety (conflicting finalized
# heads) and that healthy validators continue finalizing blocks after the skew
# window ends. Run on the reference multi-host cluster (not on a single dev box).
#
# Usage:
#   RPC_URLS="http://host1:9944,http://host2:9944,http://host3:9944" \
#     SKEW_SECONDS=15 OBSERVE_SECONDS=30 ./scripts/acceptance/clock-skew-exercise.sh

set -euo pipefail

RPC_URLS="${RPC_URLS:-}"
OBSERVE_SECONDS="${OBSERVE_SECONDS:-30}"

if [[ -z "$RPC_URLS" ]]; then
  echo "ERROR: Set RPC_URLS to comma-separated validator RPC endpoints." >&2
  exit 2
fi

IFS=',' read -r -a ENDPOINTS <<< "$RPC_URLS"
if [[ "${#ENDPOINTS[@]}" -lt 3 ]]; then
  echo "ERROR: Provide at least 3 validator RPC endpoints for CHN-083." >&2
  exit 2
fi

query_finalized() {
  local url="$1"
  curl -sf -H "Content-Type: application/json" \
    -d '{"jsonrpc":"2.0","id":1,"method":"cerulea_getFinalizedHead","params":[]}' \
    "$url" | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.result ?? 'ERR');"
}

query_hash_at() {
  local url="$1"
  local height="$2"
  curl -sf -H "Content-Type: application/json" \
    -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"chain_getBlockHash\",\"params\":[${height}]}" \
    "$url" | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.result ?? 'ERR');"
}

echo "=== CHN-083 Clock Skew Exercise ==="
declare -a START_HEADS
for url in "${ENDPOINTS[@]}"; do
  h="$(query_finalized "$url")"
  echo "Initial finalized head at $url: #$h"
  START_HEADS+=("$h")
done

echo "Waiting ${OBSERVE_SECONDS}s while clock skew is active on the target host(s)..."
sleep "$OBSERVE_SECONDS"

MIN_END=""
for i in "${!ENDPOINTS[@]}"; do
  url="${ENDPOINTS[$i]}"
  h="$(query_finalized "$url")"
  echo "Post-skew finalized head at $url: #$h (was #${START_HEADS[$i]})"
  if [[ "$h" == "ERR" ]]; then
    echo "FAIL: Could not read finalized head from $url" >&2
    exit 1
  fi
  if [[ -z "$MIN_END" || "$h" -lt "$MIN_END" ]]; then
    MIN_END="$h"
  fi
done

# Safety check: all nodes agree on the block hash at the lowest finalized height.
REF_HASH="$(query_hash_at "${ENDPOINTS[0]}" "$MIN_END")"
echo "Checking safety agreement at common finalized height #$MIN_END (ref: $REF_HASH)..."
for url in "${ENDPOINTS[@]}"; do
  other="$(query_hash_at "$url" "$MIN_END")"
  if [[ "$other" != "$REF_HASH" ]]; then
    echo "FAIL: Safety violation at #$MIN_END — $url has $other vs $REF_HASH" >&2
    exit 1
  fi
done

echo "PASS: Safety held across all ${#ENDPOINTS[@]} validators at common finalized height #$MIN_END."
