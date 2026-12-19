# Cerulea Enterprise & Government Self-Hosting Guide (OPS-004)

## 1. Package Contents
Every self-hosting release archive (`dist/self-hosting-<version>/`) contains:
- Container image archives (`node-<version>.tar`, `apis-<version>.tar`, `studio-<version>.tar`, `dashboard-<version>.tar`, `explorer-<version>.tar`)
- `SHA256SUMS` digest manifest
- `docker-compose.platform.yml`
- `scripts/deploy-five-machines.sh` and `scripts/validate_placement.sh`

## 2. Digest Verification (Before Loading)
Verify every image archive against `SHA256SUMS` before loading on the dedicated or air-gapped host:
```bash
sha256sum -c SHA256SUMS
```
Abort installation if any archive fails digest verification.

## 3. Loading & Starting Services
```bash
for tarfile in *.tar; do docker load -i "$tarfile"; done
docker compose -f docker-compose.platform.yml up -d
```

## 4. Dedicated Single-Customer Isolation
- Run one customer per dedicated machine (or 5-machine cluster via `scripts/deploy-five-machines.sh`).
- Bind PostgreSQL, Redis, and validator RPC ports to internal/loopback interfaces; expose only the control-plane API and generated application edge ports.
