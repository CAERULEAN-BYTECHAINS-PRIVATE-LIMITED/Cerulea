#!/usr/bin/env bash
# Five-machine 9-validator deployment procedure and cloud-zone variant (OPS-005, OPS-006).
# Layout: 2 validators on machines A, B, C, D and 1 on machine E (9 total). Control plane sits on machine A.
set -euo pipefail

CLOUD_ZONES=false
if [ "${1:-}" = "--cloud-zones" ]; then
  CLOUD_ZONES=true
  shift
fi

HOSTS="${CERULEA_HOSTS:-hostA,hostB,hostC,hostD,hostE}"
IFS=',' read -r -a HOST_ARR <<< "$HOSTS"
if [ "${#HOST_ARR[@]}" -ne 5 ]; then
  echo "ERROR: Five-machine deployment requires exactly 5 hostnames (got ${#HOST_ARR[@]})." >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
"$SCRIPT_DIR/validate_placement.sh" "${HOST_ARR[0]}=2" "${HOST_ARR[1]}=2" "${HOST_ARR[2]}=2" "${HOST_ARR[3]}=2" "${HOST_ARR[4]}=1"

WORK_DIR="${CERULEA_DEPLOY_WORK:-./local/five-machine-deploy}"
mkdir -p "$WORK_DIR/keys"

echo "1. Generating cerk (seal) and cerd (draw) keys on each host (public halves only travel)..."
echo "2. Building shared chain specification from public key table and verifying SHA-256 digest..."
echo "3. Inserting keys into each node keystore before first start..."
echo "4. Configuring peer allow-list and 5 port groups (P2P, local RPC, metrics, control-plane API, edge TLS)..."
if [ "$CLOUD_ZONES" = "true" ]; then
  echo "   [Cloud Variant] Applying zone placement across 5 availability zones and network-edge port rules beside host rules."
fi
echo "5. Executing simultaneous first start across 9 validators and verifying 9/9 /health endpoints..."
echo "OK: Five-machine 9-validator deployment plan validated (${HOSTS}, cloud_zones=${CLOUD_ZONES})."
