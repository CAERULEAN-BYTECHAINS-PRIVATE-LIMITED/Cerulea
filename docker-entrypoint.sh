#!/bin/bash
set -e

# NODE_ROLE must be explicitly set to: alice | bob | charlie
# No default — fail loudly rather than silently start a second Alice.
NODE_ROLE="${NODE_ROLE:?ERROR: NODE_ROLE must be set to alice, bob, or charlie}"

BASE_PATH="/data"
NETWORK_KEY_PATH="${NODE_KEY_FILE:-$BASE_PATH/chains/cerulea_local/network/secret_ed25519}"
P2P_PORT="${P2P_PORT:-30333}"
# Render sets PORT to tell its proxy which port to forward to.
# We use it as the RPC port so both are in sync.
RPC_PORT="${PORT:-${RPC_PORT:-9944}}"
PROMETHEUS_PORT="${PROMETHEUS_PORT:-9615}"

# Keep the network identity on this validator's persistent data mount.
case "$NODE_ROLE" in alice|bob|charlie) ;; *) echo "Invalid NODE_ROLE" >&2; exit 1 ;; esac
if [ ! -f "$NETWORK_KEY_PATH" ]; then
    mkdir -p "$(dirname "$NETWORK_KEY_PATH")"
    (umask 077; cerulea-node key generate-node-key --file "$NETWORK_KEY_PATH")
fi

if [ "$NODE_ROLE" = alice ]; then
    ALICE_PEER_ID=$(cerulea-node key inspect-node-key --file "$NETWORK_KEY_PATH")
    if [ -n "${CERULEA_PEER_ID_FILE:-}" ] && [ -n "$ALICE_PEER_ID" ]; then
        peer_file=$(mktemp "${CERULEA_PEER_ID_FILE}.XXXXXX")
        printf '%s\n' "$ALICE_PEER_ID" > "$peer_file"
        chmod 644 "$peer_file"
        mv "$peer_file" "$CERULEA_PEER_ID_FILE"
    fi
elif [ -z "${ALICE_PEER_ID:-}" ]; then
    peer_file=${CERULEA_PEER_ID_FILE:?Supply ALICE_PEER_ID or a shared public peer ID file}
    for ((attempt=0; attempt<15; attempt++)); do
        [ -s "$peer_file" ] && break
        sleep 2
    done
    ALICE_PEER_ID=$(cat "$peer_file")
fi

if [ -z "$ALICE_PEER_ID" ]; then
    echo "ERROR: Could not derive Alice's peer ID."
    exit 1
fi

# Alice's hostname — matches the Render service name or docker-compose service name
ALICE_HOST="${ALICE_HOST:-cbc-alice}"
ALICE_BOOTNODE="/dns/${ALICE_HOST}/tcp/30333/p2p/${ALICE_PEER_ID}"

echo "======================================================"
echo "  NODE_ROLE      : $NODE_ROLE"
echo "  BASE_PATH      : $BASE_PATH"
echo "  RPC_PORT       : $RPC_PORT"
echo "  P2P_PORT       : $P2P_PORT"
echo "  ALICE_PEER_ID  : $ALICE_PEER_ID"
echo "  ALICE_BOOTNODE : $ALICE_BOOTNODE"
echo "======================================================"

# Base args shared by all nodes — bind RPC locally with named origin unless configured (SEC-024, CHN-071)
RPC_CORS="${CERULEA_RPC_CORS_ORIGINS:-http://127.0.0.1:3000}"
BASE_ARGS=(
    --base-path "$BASE_PATH"
    --chain local
    --node-key-file "$NETWORK_KEY_PATH"
    --port "$P2P_PORT"
    --rpc-port "$RPC_PORT"
    --prometheus-port "$PROMETHEUS_PORT"
    --rpc-cors "$RPC_CORS"
    --validator
)

case "$NODE_ROLE" in
    alice)
        echo "Starting Alice (bootnode + public RPC)..."
        exec cerulea-node \
            "${BASE_ARGS[@]}" \
            --alice \
            --name Alice
        ;;

    bob)
        echo "Starting Bob -> $ALICE_BOOTNODE"
        exec cerulea-node \
            "${BASE_ARGS[@]}" \
            --bob \
            --name Bob \
            --bootnodes "$ALICE_BOOTNODE"
        ;;

    charlie)
        echo "Starting Charlie -> $ALICE_BOOTNODE"
        exec cerulea-node \
            "${BASE_ARGS[@]}" \
            --charlie \
            --name Charlie \
            --bootnodes "$ALICE_BOOTNODE"
        ;;

    *)
        echo "ERROR: Unknown NODE_ROLE '$NODE_ROLE'. Must be alice, bob, or charlie."
        exit 1
        ;;
esac
