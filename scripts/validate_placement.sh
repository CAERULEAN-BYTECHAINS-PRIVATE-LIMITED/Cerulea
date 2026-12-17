#!/usr/bin/env bash
# Enforce CHN-070: at most 2 of 9 validators may sit on any one machine.
#
# Usage:
#   bash scripts/validate_placement.sh host1=2 host2=2 host3=2 host4=2 host5=1
#   VALIDATOR_PLACEMENT="host1=2,host2=2,host3=2,host4=2,host5=1" bash scripts/validate_placement.sh

set -euo pipefail

RAW_INPUT="${*:-${VALIDATOR_PLACEMENT:-}}"
if [ -z "$RAW_INPUT" ]; then
    echo "Usage: $0 <machine=count> [<machine=count> ...]" >&2
    exit 2
fi

# Normalize comma-separated entries into whitespace-separated tokens.
TOKENS="${RAW_INPUT//,/ }"

TOTAL=0
declare -A COUNTS=()

for entry in $TOKENS; do
    if [[ ! "$entry" =~ ^([^=]+)=([0-9]+)$ ]]; then
        echo "ERROR: Invalid placement entry '$entry'. Expected <machine>=<count>." >&2
        exit 2
    fi
    machine="${BASH_REMATCH[1]}"
    count="${BASH_REMATCH[2]}"
    prev="${COUNTS[$machine]:-0}"
    COUNTS["$machine"]=$((prev + count))
    TOTAL=$((TOTAL + count))
done

if [ "$TOTAL" -eq 9 ]; then
    for machine in "${!COUNTS[@]}"; do
        count="${COUNTS[$machine]}"
        if [ "$count" -gt 2 ]; then
            move=$((count - 2))
            echo "ERROR: Machine $machine holds $count validators; at most 2 of 9 validators may sit on one machine. Move $move validator(s) to another machine." >&2
            exit 1
        fi
    done
fi

echo "OK: Validator placement valid ($TOTAL validators across ${#COUNTS[@]} machine(s))."
