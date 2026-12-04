# pramaan.cerulea.io — live deployment state

Updated 2026-12-04.

## What is live right now

`https://pramaan.cerulea.io` serves the Cerulea PRAMAAN application (repository
CAERULEAN-BYTECHAINS-PRIVATE-LIMITED/Cerulea-PRAMAAN, branch `main`). Every write is a
finalized extrinsic on the Cerulea validator hosted on Railway; the application keeps a
SQLite read model that it rebuilds from the chain at boot. The earlier address
`cbc-pramaan.cerulea.io` redirects (308) to the new one.

```
Vercel project cerulea-pramaan-edge (holds both domains, instant TLS, vercel.json rewrite)
    -> https://cerulea-pramaan-production.up.railway.app   Railway service cerulea-pramaan (Next.js app, volume /app/data)
    -> wss://cbc-alice-production.up.railway.app           Railway service cbc-alice (solo Cerulea validator, volume /data)
```

- The domain sits on Vercel deliberately: Railway's certificate issuance for the custom
  domain stayed at "validating ownership" for over an hour despite propagated DNS, while
  Vercel issues instantly. The edge project is a one-file `vercel.json` in the local
  folder `CBC-PRAMAAN/edge/` that proxies every path to the Railway app (cookies and
  headers pass through) and sends `no-store` on everything but static assets. Both
  domains are project domains, so `vercel deploy --prod --yes` is the whole deploy.
  Deployment protection on that project must stay OFF (it answers 302 to Vercel SSO).
- The former web app in this repository (`apps/web`, Vercel project
  `cerulea-pramaan-legacy`) is not aliased to any domain and is not part of the live path.
- Access control: browsers get an access-code prompt; machines send `x-api-key`. Values
  live in the Railway service variables `PRAMAAN_DEMO_PASSWORD`, `PRAMAAN_API_KEYS`,
  `PRAMAAN_SESSION_SECRET` on `cerulea-pramaan`.
- Application variables on `cerulea-pramaan`: `CHAIN_WS_ENDPOINT`, `PRAMAAN_LEDGER_SURI`
  (`//Alice`), `PRAMAAN_LEDGER_NAMESPACE` (`cerulea-pramaan`), `PRAMAAN_LEDGER_START_BLOCK`
  (`0`). At boot the application checks that the oldest block it mirrors is still on the
  node. If it is not (the node came back on a fresh volume), it copies its read model to
  `/app/data/chain-before-reset-<time>.db`, empties it, and rebuilds or re-seeds from
  the chain the node serves. No manual step is needed after a chain reset.

## Railway (project CBC-PRAMAAN, environment production)

The project itself still carries the old name: renaming it needs the dashboard
(Project settings) or a logged-in CLI.

- Service `cbc-alice` (id 1bc99a92-3ab9-4b82-a7bf-ea7607be4f2a) is the only node that
  matters. It builds `Dockerfile.release` from this repository (branch `pramaan-poc`) and
  is configured only through variables read by `docker-entrypoint.sh`: `NODE_ROLE=solo`,
  `STATE_PRUNING=100000`, `BLOCKS_PRUNING=archive`. Start-command overrides are not used:
  Railway's redeploy-from-image path ignores them.
- Volume `cbc-alice-data` (5 GB, the plan's maximum) is mounted at **/data**.
- `cbc-bob` and `cbc-charlie` exist but have no volume and no successful build.

### The validator's disk fills about every 60 days

The node authors about two blocks a second whether or not there is anything to record.
Headers, justifications and lookups cost roughly 470 bytes a block, about 80 MB a day,
so a 5 GB volume is full in about two months regardless of `STATE_PRUNING`. History:

| Volume | Attached | Full | What happened |
| --- | --- | --- | --- |
| first | July 2026 | 2026-09-14 | Deleted on 2026-09-16, chain re-seeded. |
| second (`cbc-alice-data-full-2026-11-17`) | 2026-09-16 | 2026-11-17 | Node stopped; nobody noticed for 17 days. Detached on 2026-12-04 and kept, not deleted. |
| third (`cbc-alice-data`) | 2026-12-04 | expect **early February 2027** | Current. |

When a volume is full the node crashes at start with `Column families not opened`
(RocksDB cannot write) and the site reports `"connected": false`.

Recovery (about five minutes, nothing to run by hand):

1. Detach the full volume from `cbc-alice` (keep or delete it).
2. Create a new 5 GB volume mounted at `/data` on `cbc-alice`; the service redeploys and
   starts a fresh chain.
3. Restart `cerulea-pramaan` (or wait for its next deploy). It detects the new chain,
   keeps a copy of the old read model and seeds the reference data (about 30 seconds).

Records written to the previous chain are not on the new one. They remain on the
detached volume and in the read-model copy.

Ways to stop the cycle, none done yet: a larger volume (needs Railway's Pro plan), or
have the node skip empty blocks while idle (a consensus change in `cerulea-node`; the
200 ms cadence is a stated product commitment, so the block time itself was left alone).

## Node binary comes from GitHub Actions; Railway only assembles the image

`.github/workflows/node-image.yml` builds the Dockerfile on every push to `pramaan-poc`
or `develop` that touches the node, pushes the image to GHCR (private: the org policy
blocks public packages and Railway's plan cannot use registry credentials), and also
publishes the `cerulea-node` binary as a public release asset on the rolling release
`node-<branch>` (immutable `cerulea-node-<sha>` assets alongside). `Dockerfile.release`
downloads that asset onto debian-slim, which is what the Railway service `cbc-alice`
builds, in about 35 seconds. A failed GitHub build never touches the running node; a
Railway build only fails if the release asset is missing. Rust builds of this repository
on Railway's own builder die silently about 40 minutes in, which is why it never builds
from source.

## Monitoring

`.github/workflows/uptime.yml` (default branch `develop`) checks the live domain and the
Railway RPC and fails when either is unreachable. It failed on every run from
2026-11-17 to 2026-12-04 without anyone acting on it, and GitHub had throttled the
schedule to about one run a day. Treat it as a record, not as an alarm.

## Retired

- The interim WSL-plus-ngrok host described in earlier revisions is gone: the WSL distro
  on that machine is corrupted and the ngrok URL is dead.
- `scripts/bootstrap/fund-personas.ts` and `scripts/seed-ministries/seed.ts` belonged to
  the former web app in `apps/web`. The live application seeds itself.
