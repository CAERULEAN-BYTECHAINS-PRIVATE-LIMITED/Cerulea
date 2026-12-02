# Frontend & Studio SRS Gap Audit (Section 3.3 & Platform Alignment)

**Target:** `platform/apps/frontend`  
**Reference:** *Cerulea Software Requirements Specification, Version 1.0* (primarily §2.7, §3.1–§3.4, §3.6–§3.8, Appendices B–E)

---

## 1. Executive Summary

The frontend (`platform/apps/frontend`) has the visual shell, NextAuth login, SQLite persistence, and initial read-only `cerulea-node` RPC wiring (`src/lib/cerulea-node.ts`, `/api/node/rpc`, `/api/chain/blocks`, `/dashboard/nodes`, `/dashboard/state`, `/dashboard/governance`, `/dashboard/audit`, and `step6.tsx`).

However, when tallied against **SRS Section 3.3 (`STU-001`–`STU-168`)** and **§2.7 / §3.1 / §3.4**, there are **structural architectural mismatches** and **missing features** that fall into two buckets:
1. **Architecture & Vocabulary Mismatches** (token/gas/PoA/slashing/code-editor remnants, `test@cerulea.app` bypass, Gemini API instead of self-hosted Cerulea AI, direct SQLite/Stripe/bcrypt in frontend instead of Cerulea APIs).
2. **Missing Studio, Manifest, Simulation & Dashboard Capabilities** (divisions `/dapps`, `/enterprise`, `/govt`, 220px Studio sidebar, 4 disclosure levels, commented-out Step 5 UI Builder, Deployment Manifest, Access Manifest chips, 5-question DCF profile solver, and 15-panel Dashboard without stub arrays).

---

## 2. Detailed Gap Analysis (Tallied Against SRS)

### 2.1 Divisions, Gates & Pricing (`§3.3.1`, `§3.3.14`, `STU-001`–`STU-012`, `STU-145`–`STU-149`)
| Requirement | Current Frontend State | Gap |
|---|---|---|
| `STU-001`–`STU-005` | `middleware.ts` checks `studio.*` / `control.*` hosts only; `src/app/` has no `dapps/`, `enterprise/`, or `govt/` routes | Missing division chooser at Studio root and `/dapps`, `/enterprise`, `/govt` path rewrites + type locking |
| `STU-009` | `middleware.ts` & `api/subscriptions/route.ts` still bypass gates via `isTestAccount` (`test@cerulea.app`) | Must remove fixed test account bypasses; only Cerulea operator role passes gates |
| `STU-012` | No `/explorer` route on main host | Add `/explorer` entry / route to Cerulea Explorer |
| `STU-145`–`STU-148` | `PricingPage.tsx` shows 3 plans in INR (`₹14,999`, `₹55,000`, `Custom`) | Must reflect the 7 USD tiers (`$40/$30/$60`, `$6k/$18k/$30k`, `$12k`), 35 add-ons, and `/dashboard/billing` |

### 2.2 Entry by Intent & Step 1 Foundation (`§3.3.2`, `§3.3.4`, `STU-013`–`STU-021`, `STU-035`–`STU-042`)
| Requirement | Current Frontend State | Gap |
|---|---|---|
| `STU-015`–`STU-018` | `step0.tsx` asks `dApp` vs `Private Blockchain` + legacy question (`Connect`/`Port`) | Replace with **Describe it** (Cerulea AI proposal), **Browse it** (with 2–3 template compare matrix), and **Start fresh** (smallest valid template) |
| `STU-040`, `§2.7(1)` | `step0.tsx` exposes `consensus: 'PoA'`, `nativeToken: { symbol: 'CER', decimals: 18 }`, fee model | Remove token, decimals, gas, and external consensus fields; keep block interval, history retention, and validator count with bounds |

### 2.3 Studio Shell, Sidebar & Persistence (`§3.3.3`, `§3.3.12`, `§3.3.17`, `STU-022`–`STU-034`, `STU-124`–`STU-129`, `STU-163`–`STU-168`)
| Requirement | Current Frontend State | Gap |
|---|---|---|
| `STU-022`–`STU-026` | `StudioShell.tsx` uses a top floating `ProjectTrackBar` (`pointerEvents: 'none'`), no left sidebar, no workspace mode | Add 220px left glass sidebar (`My Projects`, `Project steps`, 6 steps with sub-steps, `Smart Contracts`, account pill) and persistent workspace mode once complete |
| `STU-031`, `STU-124`–`STU-129` | No disclosure level switcher (`Template`, `Outcomes`, `Designer`, `Blueprint`) or language switcher | Implement the 4 disclosure levels reading/writing one canonical Blueprint |
| `STU-163`–`STU-164` | `step0.tsx`, `step1.tsx`, `ProjectTrackBar.tsx`, `useAutoSave.ts` read/write `localStorage` (`cerulea.projectType`, `cerulea.step1.graph`, `draft:local:*`) | Browser storage must hold **only** theme, language, and autosave badge; all project/Blueprint state must persist via APIs with `expectedVersion` |
| `STU-023`, `StepRegistry.tsx` | `step5` (Interface Builder) is commented out in `StepRegistry.tsx`; step labels 2–5 are empty strings | Restore Step 6 sub-step structure (`Interface Builder` → `Verify & Deploy`) and name all 6 steps per `STU-023` |

### 2.4 Step 2 Blueprint & Step 3 Data Schema (`§3.3.5`–`§3.3.6`, `§3.2`, `STU-043`–`STU-073`, `AMF-007`)
| Requirement | Current Frontend State | Gap |
|---|---|---|
| `STU-044`–`STU-048` | `step1.tsx` has module spotlight & generic edges | Add **Outcomes** catalogue panel with package-manager dependency closure, conflict detection/one-action fix, and 4 distinct edge types (`Requires`, `Feeds`, `Triggers`, `Governs`) |
| `STU-052` | No 50-state undo/redo history in `step1.tsx` | Add 50-state undo/redo stack with keyboard shortcuts |
| `STU-067` | `step2.tsx` imports `CustomScriptPanel` | Remove script/code editor (`No script mode and no code editor exists anywhere in Studio`) |
| `AMF-007`, `STU-072` | Actions do not show derived Access Manifest read/write chips | Derive and render read-only `reads` / `writes` chips + 4 transaction classes (`routine`, `financial`, `structural`, `constitutional`) |
| `NFR-030`–`NFR-031` | `step2.tsx` uses `"Configuration settings..."` and `step3.tsx` uses `Gas Policy` / `Staking` | Clean all forbidden terms and `settings` vocabulary |

### 2.5 Step 4 Economics & Step 5 Integrations (`§3.3.7`–`§3.3.8`, `STU-074`–`STU-088`)
| Requirement | Current Frontend State | Gap |
|---|---|---|
| `STU-075`, `§2.7(1)` | `step3.tsx` has `Tokenomics`, `Gas Policy`, `Staking`, `slashing`, `erc20`, `cryptoTokens`, `treasury` | Remove all token/gas/staking/slashing/wallet/crypto controls; keep fiat billing, payments, compliance, and governance |
| `STU-079`–`STU-081` | `step3.tsx` uses `quorum` / `passThreshold` on a `token` model | Replace with the **5-question DCF profile solver** (`CHN-052`–`CHN-056`) outputting 3–5 valid profiles, fixed limits, and 51/67/80/90% class thresholds |
| `STU-084`, `STU-087` | `step4.tsx` includes `Coinbase Commerce` / wallet auth descriptions; no real driver test | Filter out wallet-centric providers (`STU-084`) and wire `Test connection` to local/live driver routes (`STU-087`) |

### 2.6 Step 6 Interface Builder, Verify & Deploy, & Deployment Manifest (`§3.3.9`–`§3.3.11`, `STU-089`–`STU-123`)
| Requirement | Current Frontend State | Gap |
|---|---|---|
| `STU-089`–`STU-098` | `step5.tsx` is disabled in `StepRegistry.tsx` | Re-enable & wire Interface Builder (auto-generated CRUD/approval screens, role-aware binding picker, WCAG 2.2 AA gate, offline conflict rule) |
| `STU-100`–`STU-106` | `step6.tsx` runs read-only RPC probes (`system_health`, `cerulea_simulateAsRole`, `cerulea_getRecentBlocks`) and exports a static Rust workspace (`pallet-generator.ts`) | Per SRS `§3.1` & `STU-102`–`STU-104`, the chain **interprets the 12-section Blueprint natively** (`pallet-cerulea-schema`, `pallet-cerulea-state`, `pallet-cerulea-logic`). Deployment must send real Blueprint + Access Manifests through the 7 atomic stages (`Verify`, `Provision`, `Start`, `Install`, `Publish`, `Health`, `Record`) and run real generated-traffic simulation (`STU-102`) |
| `STU-107`–`STU-123` | No Deployment Manifest view or `.docx` export | Implement 3-view (`Summary`, `Atomic`, `Comparison`) / 12-group Deployment Manifest with intent reconciliation, gap detection, and Word export |

### 2.7 Dashboard, Admin, Cerulea AI & Backend Separation (`§3.3.13`, `§3.3.15`–`§3.3.16`, `§3.4`, `§3.7`, `§3.8`)
| Requirement | Current Frontend State | Gap |
|---|---|---|
| `DSH-001`–`DSH-014`, `STU-130`–`STU-144` | 10 dashboard pages + `contracts`; `nodes`, `state`, `governance`, `audit` now probe `cerulea-node`, but `contracts`, `keys`, `integrations`, `networks`, and `admin/*` still have stub arrays (`STUB_*`, `CHAINS`, `TEST_NODES`) | Expand to all **15 panels** (`Overview`, `Networks`, `Nodes`, `Validators`, `Consensus`, `Data`, `Workflows`, `Governance`, `Interfaces`, `Keys`, `Audit`, `Security`, `Versions`, `Billing`, `Support`), remove all stub arrays (`STU-168`), and wire every panel to live API/node reads |
| `INT-001`–`INT-020`, `STU-157`–`STU-162` | `api/ceruleai/route.ts` calls external Gemini (`GEMINI_API_KEY`) and mentions `slashing`/`tokens` | Route to self-hosted Cerulea Intelligence, enforce typed cards (`diff`, `form`, `choice`, `preview`, `data`, `progress`, `artefact`) with checkpoints & one-action revert |
| `EXT-012`, `§2.7(11)`, `API-009`–`API-010` | Frontend directly imports `better-sqlite3`, `bcrypt`, `stripe`, `resend`, `@google/generative-ai`; no mandatory TOTP 2FA | Separate/proxy all DB, auth/2FA, billing, mail, compiler, and node-write operations through Cerulea APIs |

---

## 3. How to Proceed First (Recommended Execution Order)

To wire the Blockchain to the Frontend cleanly without rewriting everything at once, execute in **5 focused phases**:

### Phase 1: Canonical Blueprint & Node Bridge Contract (Foundation)
1. **Unify the Blueprint JSON payload** in `StudioContext` + `src/lib/blueprint-contract.ts` so every step (`step0`–`step5`) reads/writes the 12-section Blueprint (`Types`, `Collections`, `Identities`, `Permissions`, `Rules`, `Actions`, `Workflows`, `Events`, `Views`, `Integrations`, `Governance`, `Economics`) instead of fragmented `localStorage` keys.
2. **Add a Blueprint-to-Chain Write Bridge** (extending `src/lib/cerulea-node.ts` or a local Cerulea APIs service) that:
   - Compiles/validates the Blueprint (7-stage compiler: type check, Access Manifest derivation, transaction class resolution).
   - Submits signed extrinsics (`pallet_cerulea_schema`, `pallet_cerulea_logic`, `pallet_cerulea_permission`, `pallet_cerulea_identity`) to `cerulea-node` over WebSocket/RPC (`9944`).

### Phase 2: Fix Core Studio Compliance & Remove Contradictions
1. **Remove forbidden/non-SRS concepts**:
   - Strip `Tokenomics`, `Gas Policy`, `Staking`, `slashing`, `PoA`, `erc20`/`cryptoTokens` from `step0.tsx`, `step3.tsx`, and `api/ceruleai/route.ts`.
   - Remove `CustomScriptPanel` from `step2.tsx` (`STU-067`).
   - Remove `isTestAccount` (`test@cerulea.app`) gate bypasses (`STU-009`).
2. **Wire the DCF Profile Solver & Access Manifest Chips**:
   - Replace `step3.tsx` Governance tab with the 5-question DCF Profile Solver (`CHN-052`–`CHN-056`).
   - Show derived `reads` / `writes` Access Manifest chips on every action in `step2.tsx` (`AMF-007`).

### Phase 3: Wire Step 6 Verify, Simulation & Atomic Deployment
1. **Re-enable `step5.tsx` (Interface Builder)** in `StepRegistry.tsx` and wire its generated `Views` into the Blueprint.
2. **Add the Deployment Manifest (`STU-107`–`STU-123`)** inside Step 6 (`Summary`, `Atomic`, `Comparison` views).
3. **Wire Real Simulation & 7-Stage Deployment (`STU-102`–`STU-104`)**:
   - Send generated test transactions to the local `cerulea-node` and report measured block/inclusion/threshold metrics.
   - Replace the simulated Step 6 deployment with the real 7-stage pipeline (`Verify` → `Provision` → `Start` → `Install Blueprint` → `Publish` → `Health` → `Record`).

### Phase 4: Complete Live Dashboard (15 Panels) & Explorer Route
1. Remove all remaining `STUB_*`, `TEST_NODES`, and `CHAINS` arrays from `dashboard/*` and `admin/*`.
2. Add missing Dashboard panels (`Validators`, `Consensus`, `Workflows`, `Versions`, `Billing`, `Support`) wired to `cerulea_*` RPCs (`cerulea_getValidatorDetails`, `cerulea_getConsensusProfile`, `cerulea_getWorkflows`, `cerulea_getVersions`, `cerulea_getAuditLog`, `cerulea_getCollections`).
3. Wire `/explorer` (`STU-012`) to the live block/tx/record/proof RPCs (`cerulea_getRecentBlocks`, `cerulea_getTransaction`, `cerulea_getRecord`, `cerulea_verifyRecordProof`).

### Phase 5: Divisions, Cerulea AI Typed Cards & Security/Auth Hardening
1. Add `/dapps`, `/enterprise`, `/govt` division routes (`STU-001`–`STU-008`), 220px Studio sidebar (`STU-022`), and 4 disclosure levels (`STU-124`).
2. Upgrade Cerulea AI (`Assistant.tsx` + `/api/ceruleai`) to emit typed diff/form/choice cards with checkpoints & one-action revert (`INT-014`–`INT-017`).
3. Enforce TOTP 2FA (`API-009`–`API-010`) and run `scripts/term-check.sh` across `platform/apps/frontend` (`NFR-030`).
