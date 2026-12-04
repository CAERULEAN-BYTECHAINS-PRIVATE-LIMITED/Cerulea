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
  is configured only through variables read by `docker-entrypoint.sh`. `NODE_ROLE=solo`
  is the one that counts. `STATE_PRUNING=100000` and `BLOCKS_PRUNING=archive` are set but
  the solo role does not read them: it always runs `--state-pruning archive
  --blocks-pruning archive`. Leave it that way; a node refuses to open an existing
  database under a different state-pruning mode. Start-command overrides are not used:
  Railway's redeploy-from-image path ignores them.
- Volume `cbc-alice-data` (5 GB, the plan's maximum) is mounted at **/data**.
- `cbc-bob` and `cbc-charlie` exist but have no volume and no successful build.

### The validator's disk: what fills it, and what bounds it

A node that authors on every tick writes a block about every 0.52 s (measured; the code
sets `min_block_time: 500`, not 200) whether or not there is anything to record: about
150,000 to 160,000 blocks a day. Each block costs disk even when it is empty.

Measured on 2026-12-04 with the node built from this branch, solo, `--dev`, archive, idle
for 15 minutes (1,761 blocks), database flushed to SST files afterwards:

| Per block | Bytes |
| --- | --- |
| Written to the RocksDB write-ahead log | 6,794 |
| Kept after flush (Snappy-compressed SST files) | 3,829 |
| of which state trie nodes (archive state) | 3,261 |
| of which header, body, justification, hash lookups | 568 |

The state column keeps 241 MB in memory before it flushes, and the write-ahead log is
kept until it does, so a young volume grows at the write-ahead-log rate: the live volume
grew 62 MB in its second hour (about 9 KB a block). Over days the rate settles near
3.8 KB a block, about 0.6 GB a day. **A 5 GB volume under an always-authoring archive
node is full in about eight days**, not two months.

The two months in earlier revisions of this page (48 and 62 days for the first two
volumes, "470 bytes a block") is what the non-state columns alone cost: 568 bytes a
block is 85 to 90 MB a day. That is the rate of a node whose state is pruned. The image
on this branch runs the solo role with archive state and grows seven times faster.
Which of the two the earlier deployments actually ran cannot be recovered from the
rewritten branch history; the measurements above are of what is deployed now.

| Volume | Attached | Full | What happened |
| --- | --- | --- | --- |
| first | July 2026 | 2026-09-14 | Deleted on 2026-09-16, chain re-seeded. |
| second (`cbc-alice-data-full-2026-11-17`) | 2026-09-16 | 2026-11-17 | Node stopped; nobody noticed for 17 days. Detached on 2026-12-04 and kept, not deleted. |
| third (`cbc-alice-data`) | 2026-12-04 | was heading for about 2026-12-11 | Current. Authored on every tick for its first 2 h 47 min (17,530 blocks, 0.22 GB); idle authoring since 11:22 UTC that day. |

When a volume is full the node crashes at start with `Column families not opened`
(RocksDB cannot write) and the site reports `"connected": false`.

#### Idle authoring: the node stops writing blocks that record nothing

Live on `cbc-alice` since 2026-12-04 11:22 UTC (commit 3fa6e71, deployment
cce3a7f6-4198-42ee-8711-a68494d9ba87): the node authored #17531 at start, went to rest,
and authored #17532 as the idle heartbeat exactly 600 seconds later. A head that does not
move for up to ten minutes is therefore normal; the deploy log line to look for is
`DCF: nothing to record, authoring at rest at #N`.

`cerulea-node --skip-empty-blocks [--idle-heartbeat-secs N]` (off by default; the
entrypoint turns it on for the solo role). With it the node authors a block only for:

- a waiting transaction (anything that is not the author's timestamp or a DVF finality
  justification);
- the finality justification of a block that carried transactions, so the runtime's own
  finalized head (`dvf.finalizedBlockNumber`) covers every record on the chain;
- the first block after every start;
- an idle heartbeat, one block after N seconds without any (default 600, 0 turns it
  off), so the chain's clock and its block-counted timers keep moving.

The justification of a block that carried only a justification does not get a block of
its own (otherwise the chain would never rest: every block's justification is itself an
extrinsic). It waits in the pool and is included in the next block authored for another
reason. The block it justifies is finalized in the node immediately all the same.

The `min_block_time` gate runs first and is unchanged, so the cadence under load is what
it was. The code is `cerulea-node/src/cerulea-consensus/src/idle.rs` (the decision) and
`DcfConsensus::block_is_wanted` in `dcf.rs` (the loop); tests are in
`cerulea-node/src/cerulea-consensus/tests/idle_authoring.rs`.

Measured side by side on 2026-12-04, same machine, node before and after the change:

| | Authoring on every tick | `--skip-empty-blocks` |
| --- | --- | --- |
| Blocks in 15 idle minutes | 1,761 | 2 (start, one heartbeat) |
| Database after those 15 minutes (flushed) | 7.52 MB | 0.79 MB (the genesis state) |
| Disk per idle day at the live block rate | about 600 MB | about 0.55 MB (144 heartbeat blocks) |
| Blocks authored for 5 separate records | 35 | 10 (record, then its justification) |
| Record to finality, separate records | 344 to 347 ms typical | 76 to 151 ms |
| 300 records at 20 a second: blocks, interval between them | 35, 522 ms median | 35, 512 ms median |
| Application seed (54 records), integrity check | 32.2 s, valid | 25.5 s, valid |
| Disk per block | 3.8 KB | 3.8 KB (unchanged; there are just far fewer) |

After the change the disk grows with what is recorded, not with time: about 7.7 KB plus
the record itself for a record that arrives alone (two blocks), less per record when
they arrive together (200 records fit in one block). An idle year costs about 0.2 GB.

Things that follow from blocks no longer being a clock:

- A record that arrives on an idle chain gets its block within one loop tick (100 ms)
  instead of waiting for the next 500 ms slot, which is why finality got faster.
- Everything the runtime counts in blocks (DCF epochs of 100 blocks, unbonding and leave
  periods) advances with activity plus the heartbeat. On an idle chain an epoch lasts
  about 17 hours at the default heartbeat instead of a minute.
- The application's rebuild scans the chain from block 0. It scanned the 59 blocks of a
  freshly seeded chain in 0.2 s; under every-tick authoring the same scan grows by
  150,000 blocks a day.
- The node log says when it changes state: `DCF: nothing to record, authoring at rest at
  #N` and `DCF: authoring resumes after #N: <reason>`.
- Exercised on the solo role only. For `alice`, `bob`, `charlie` it is off unless
  `SKIP_EMPTY_BLOCKS=1` is set, and three validators at rest have not been tested.

Variables on `cbc-alice` (all optional): `SKIP_EMPTY_BLOCKS` (`1` for solo, `0`
otherwise; set `0` to go back to a block on every tick), `IDLE_HEARTBEAT_SECS` (600).
The entrypoint passes the flags only to a binary that lists them in `--help`, and says
so in its start banner (`IDLE AUTHORING : ...`), because the image can be assembled with
a node binary one build older than the script.

How a node change reaches the live validator (done this way on 2026-12-04):

1. Push to `pramaan-poc`. Railway rebuilds at once with the node binary the previous
   GitHub build published, so the node restarts on the old binary. (For this change the
   new entrypoint saw a binary without the flags, printed a warning and started it
   exactly as before.)
2. Wait for the `node-image` workflow of that push to finish and publish the new binary.
   A change to Rust sources took 64 minutes.
3. Rebuild `cbc-alice` so the image downloads it: set the service variable
   `NODE_BINARY_VERSION` to the commit sha. It is a build argument of
   `Dockerfile.release` whose only purpose is to defeat the cached download layer, and
   setting it triggers the rebuild (25 seconds). The variable is now set to
   `3fa6e718f5bee39afeb6c140fd39f661c4071d95`; change it again for the next node build.
4. Check the deploy log for `IDLE AUTHORING : --skip-empty-blocks --idle-heartbeat-secs
   600`, then `authoring at rest`. The chain and the volume carry over; the database
   stays archive.

The `CI`, `Security Gate` and `CI Readiness Tests` workflows fail on every commit of
this branch (formatting check, frontend typecheck, the security script) and did before
this change; only `node-image` matters for the deployment.

#### What was tried and rejected

- `--blocks-pruning <n>` (accepted values: `archive`, `archive-canonical`, or a number
  of finalized blocks to keep). It removes bodies and justifications only; headers and
  hash lookups stay for good. Measured with 256: 3,673 bytes a block instead of 3,829,
  and `chain_getBlock` returns `null` for pruned blocks. The application re-reads its
  extrinsics by block hash and rebuilds from block 0, so it would break, for a 4% saving.
- State pruning would remove the largest part (3.3 of 3.8 KB a block) and still leave
  about 88 MB a day, the two-month cycle. It also needs a fresh database.
- A larger volume needs Railway's Pro plan and only moves the date.

#### If a volume fills anyway

Recovery (about five minutes, nothing to run by hand):

1. Detach the full volume from `cbc-alice` (keep or delete it).
2. Create a new 5 GB volume mounted at `/data` on `cbc-alice`; the service redeploys and
   starts a fresh chain.
3. Restart `cerulea-pramaan` (or wait for its next deploy). It detects the new chain,
   keeps a copy of the old read model and seeds the reference data (about 30 seconds).

Records written to the previous chain are not on the new one. They remain on the
detached volume and in the read-model copy.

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
