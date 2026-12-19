#!/usr/bin/env bash
# Reproducible multi-architecture container build, cosign signing, and self-hosting archive export (OPS-003, OPS-004).
set -euo pipefail

VERSION="${CERULEA_VERSION:-$(git rev-parse --short HEAD 2>/dev/null || echo 'dev')}"
REGISTRY="${CERULEA_REGISTRY:-cerulea}"
PLATFORMS="${CERULEA_PLATFORMS:-linux/amd64,linux/arm64}"
OUT_DIR="${CERULEA_ARCHIVE_DIR:-./dist/self-hosting-${VERSION}}"
SIGN_IMAGES="${CERULEA_COSIGN_SIGN:-false}"
EXPORT_ARCHIVES="${CERULEA_EXPORT_ARCHIVES:-true}"
SOURCE_DATE_EPOCH="${SOURCE_DATE_EPOCH:-$(git log -1 --format=%ct 2>/dev/null || echo 1700000000)}"

mkdir -p "$OUT_DIR"

SERVICES=(
  "node:Dockerfile:."
  "apis:platform/apps/apis/Dockerfile:platform"
  "studio:platform/apps/frontend/Dockerfile:platform"
  "dashboard:platform/apps/dashboard/Dockerfile:platform"
  "explorer:platform/apps/explorer/Dockerfile:platform"
)

for spec in "${SERVICES[@]}"; do
  IFS=':' read -r name dockerfile context <<< "$spec"
  image="${REGISTRY}/${name}:${VERSION}"
  echo "Building reproducible multi-arch image: ${image} (${PLATFORMS})"
  if [ -f "$dockerfile" ]; then
    docker buildx build \
      --platform "$PLATFORMS" \
      --build-arg SOURCE_DATE_EPOCH="$SOURCE_DATE_EPOCH" \
      --file "$dockerfile" \
      --tag "$image" \
      ${PUSH_FLAG:-} \
      "$context"
  else
    echo "INFO: Dockerfile ${dockerfile} not present in workspace; skipping build for ${name}."
  fi

  if [ "$SIGN_IMAGES" = "true" ] && command -v cosign >/dev/null 2>&1; then
    cosign sign --yes "$image"
  fi

  if [ "$EXPORT_ARCHIVES" = "true" ] && docker image inspect "$image" >/dev/null 2>&1; then
    archive="${OUT_DIR}/${name}-${VERSION}.tar"
    docker save -o "$archive" "$image"
  fi
done

if ls "${OUT_DIR}"/*.tar >/dev/null 2>&1; then
  (cd "$OUT_DIR" && sha256sum *.tar > SHA256SUMS)
  echo "Self-hosting image archives and SHA256SUMS written to ${OUT_DIR}"
fi
