#!/usr/bin/env bash
# Security gate. Runs on every change in every repository, no exceptions.
# Exit 0 = clean. Exit 1 = blocked.

set -uo pipefail
WORKTREE="${1:?usage: security-gate.sh <worktree>}"
cd "$WORKTREE" || exit 90
# If CHANGED_FILES is set, only judge those. Pre-existing issues are handled on their own.
SCOPED="${CHANGED_FILES:-}"
scoped_grep() {  # scoped_grep <pattern> <file-regex>
  if [ -n "$SCOPED" ]; then
    echo "$SCOPED" | grep -E "$2" 2>/dev/null | xargs -r grep -niE "$1" 2>/dev/null | head -8
  else
    grep -rniE "$1" $EXCL . 2>/dev/null | head -8
  fi
}

FAIL=0
say() { echo "[security] $*"; }

EXCL="--exclude-dir=node_modules --exclude-dir=target --exclude-dir=.git --exclude-dir=dist --exclude-dir=.next"

# 1. Committed secrets (26-pattern set per SEC-009, NFR-024).
say "scanning for secrets"
SECRET_PATTERNS='-----BEGIN (RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY|sk-ant-api[0-9]{2}-[A-Za-z0-9_-]{20,}|sk-proj-[A-Za-z0-9_-]{20,}|sk_live_[A-Za-z0-9]{20,}|rk_live_[A-Za-z0-9]{20,}|whsec_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|ASIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{36}|gho_[A-Za-z0-9]{36}|ghu_[A-Za-z0-9]{36}|ghs_[A-Za-z0-9]{36}|ghr_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{22,}|glpat-[A-Za-z0-9_-]{20,}|xox[baprs]-[0-9A-Za-z-]{10,}|AIza[0-9A-Za-z_-]{35}|[0-9]{8,10}:AA[A-Za-z0-9_-]{33}|SG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}|SK[0-9a-f]{32}|npm_[A-Za-z0-9]{36}|pypi-[A-Za-z0-9_-]{40,}|discord(app)?\.com/api/webhooks/[0-9]+/[A-Za-z0-9_-]+|postgres(ql)?://[^:]+:[^@]+@|redis://:[^@]+@|-----BEGIN ENCRYPTED PRIVATE KEY'
HITS=$(grep -rniE "$SECRET_PATTERNS" $EXCL . 2>/dev/null | head -10)
if [ -n "$HITS" ]; then
  say "BLOCKED: credential material in tree"
  echo "$HITS" | cut -c1-160
  FAIL=1
fi

# Key files by name, regardless of content.
KEYFILES=$(find . -type f \( -name "*.pem" -o -name "*.key" -o -name "secret_*" -o -name "id_rsa" -o -name "id_ed25519" -o -name ".env" \) \
  -not -path "./node_modules/*" -not -path "./target/*" -not -path "./.git/*" \
  -not -name "*.example" -not -name ".env.example" 2>/dev/null | head -10)
if [ -n "$KEYFILES" ]; then
  say "BLOCKED: key or env files committed"
  echo "$KEYFILES"
  FAIL=1
fi

# 2. Rust memory and panic safety on untrusted paths.
if [ -f Cargo.toml ]; then
  say "rust unsafe patterns"
  UNSAFE=$(grep -rn "unsafe *{" --include=*.rs $EXCL . 2>/dev/null | head -5)
  if [ -n "$UNSAFE" ]; then
    say "WARNING: unsafe blocks present, review required"
    echo "$UNSAFE" | cut -c1-140
  fi

  # unwrap/expect/panic inside pallet and consensus code is a real availability risk
  PANIC=$(scoped_grep '\.unwrap\(\)|\.expect\(|panic!\(' '^cerulea-(pallets|node)/.*\.rs$' \
    | grep -vE '(#\[cfg\(test\)\]|/tests?/|_test\.rs|mock\.rs|benchmark)' | head -8)
  if [ -n "$PANIC" ]; then
    say "BLOCKED: panic path in consensus or pallet code"
    echo "$PANIC" | cut -c1-140
    FAIL=1
  fi

  if command -v cargo-audit >/dev/null 2>&1; then
    say "cargo audit"
    cargo audit --deny warnings || { say "BLOCKED: vulnerable rust dependency"; FAIL=1; }
  fi
fi

# 3. Node dependency vulnerabilities and TS escapes.
if [ -f package.json ]; then
  say "pnpm audit"
  if ! pnpm audit --audit-level high >/dev/null 2>&1; then
    say "BLOCKED: high or critical severity npm dependency"
    pnpm audit --audit-level high 2>&1 | head -20
    FAIL=1
  fi

  ANY=$(scoped_grep ': *any\b' '\.(ts|tsx)$' | grep -v 'justified:' | head -8)
  if [ -n "$ANY" ]; then
    say "BLOCKED: untyped any without justification comment"
    echo "$ANY" | cut -c1-140
    FAIL=1
  fi

  # Obvious injection and XSS sinks.
  SINK=$(grep -rnE 'dangerouslySetInnerHTML|eval\(|new Function\(|child_process' \
    --include=*.ts --include=*.tsx $EXCL . 2>/dev/null | head -5)
  if [ -n "$SINK" ]; then
    say "BLOCKED: dangerous sink introduced"
    echo "$SINK" | cut -c1-140
    FAIL=1
  fi

  # Raw SQL string interpolation.
  SQLI=$(grep -rnE '(query|execute)\(`[^`]*\$\{' --include=*.ts $EXCL . 2>/dev/null | head -5)
  if [ -n "$SQLI" ]; then
    say "BLOCKED: interpolated SQL, use parameterized queries"
    echo "$SQLI" | cut -c1-140
    FAIL=1
  fi
fi

# 4. Wallets, keys, gas must never reach the user surface.
say "checking user-surface leakage"
LEAK=$(grep -rniE 'gas ?(price|fee|limit)|private ?key|seed ?phrase|mnemonic' \
  --include=*.tsx $EXCL ./apps 2>/dev/null | head -5)
if [ -n "$LEAK" ]; then
  say "BLOCKED: gas, key, or wallet concept exposed in UI"
  echo "$LEAK" | cut -c1-140
  FAIL=1
fi

[ "$FAIL" -eq 0 ] && { say "clean"; exit 0; }
say "GATE FAILED"
exit 1
