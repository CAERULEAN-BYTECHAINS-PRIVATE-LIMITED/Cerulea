# Cerulea Module Requirements Catalogue

Generated from `cerulea-studio/apps/frontend/src/data/modules.seed.json` and `cerulea-studio/apps/frontend/src/data/module-entity-presets.json` (matching SRS Appendix B production counts).

## Summary Counts

| Group | Count | Notes |
|---|---|---|
| Total raw seed entries | **278** | Matches SRS Appendix B (`278 entries`) |
| Distinct module IDs | **271** | Matches SRS Appendix B (`271 distinct`) |
| Duplicate module IDs | **7** | Listed at the bottom of this document |
| dApps division modules | **155** | `projectType: "dapp"` across 37 categories |
| Enterprise division modules (tagged) | **7** | `division: "enterprise"` (matches SRS Appendix B) |
| Government division modules (tagged) | **7** | `division: "govt"` (matches SRS Appendix B) |
| Shared private-chain & consortium modules | **102** | Available to Enterprise & Government chains across 40 categories |

---

## 1. dApps Division (155 Modules)

### analytics-obs (2)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `analytics` | Analytics | Events, funnels, and metric dashboards. | - | - | `retentionDays` |
| `audit-export` | Audit Evidence Export | Export logs and reports for audits. | `audit-logs` | - | `bundleFormat` |

### comms-engagement (7)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `ab-testing` | A/B Testing | Run experiments and measure impact. | `analytics` | - | `defaultSplitPercent` |
| `chat` | Chat and Messaging | Direct messages and channels with moderation. | - | - | `maxMembersPerChannel`, `moderationLevel` |
| `emails` | Transactional Emails | Receipts, alerts, and passwordless codes. | - | - | `fromAddress`, `templateEngine` |
| `feature-flags` | Feature Flags | Roll out changes safely to segments. | - | - | `segments` |
| `notifications` | Notifications | In-app and push notifications for key events. | - | - | `inApp`, `push` |
| `referrals` | Referrals | Referral links and reward accounting. | - | - | `cooldownDays`, `maxRewardsPerUser` |
| `social-feed` | Social Feed | Activity feeds and lightweight posts. | - | - | `allowReplies`, `allowReactions` |

### Compliance & Safety (3)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `content-moderation` | Content Moderation | Filter or review risky user content. | - | - | `action` |
| `fraud-risk` | Fraud & Risk Engine | Risk scores and rules for payments and actions. | - | - | `threshold` |
| `kyc-providers` | KYC Provider Adapters | Pluggable KYC workflows with multiple providers. | `kyc` | - | `provider` |

### compliance-safety (5)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `aml-screening` | AML Screening | Screen users and addresses for sanctions risk. | - | - | `provider`, `recheckIntervalDays` |
| `audit-logs` | Audit Logs | Tamper-evident logs for sensitive actions. | - | - | `retentionDays` |
| `fraud-rules` | Fraud Rules | Heuristics and velocity checks for abuse. | - | - | `rulePreset` |
| `rate-limit` | Rate Limit | Per-user and per-route quotas and throttles. | - | - | `defaultRps`, `burst` |
| `terms-consent` | Terms and Consent | Collect and track user consent versions. | - | - | `currentVersion`, `requireReacceptOnMajor` |

### Content & Media (2)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `media-transcode` | Media Transcoding | Optimize images/video and generate variants. | `asset-storage` | - | `videoProfiles` |
| `seo-manager` | SEO Manager | Sitemaps, meta tags, and canonical URLs. | - | - | `autoSitemap` |

### content-ui (4)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `cms-pages` | CMS Pages | Editable marketing and help pages. | - | - | `allowCustomBlocks` |
| `i18n` | Internationalization | Translate UI and content for multiple locales. | - | - | `defaultLocale`, `supportedLocales` |
| `media-library` | Media Library | Upload and manage images, audio, and files. | - | - | `maxFileMb`, `storage` |
| `theme-branding` | Theme and Branding | Logos, colors, and components theming. | - | - | `brandName` |

### Coordination & Work (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `bounty-board` | Bounty Board | Create tasks with escrowed rewards and reviews. | `escrow-settlement` | - | `autoExpireDays` |

### DAOs & Governance (3)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `dao-multisig-safe` | DAO Multisig (Safe-compatible) | Treasury control with threshold approvals. | `treasury` | - | `threshold`, `owners` |
| `governance-forum` | Governance Forum & Discussions | Debate and draft proposals with rich threads. | - | - | `moderation` |
| `timelock-governor` | Timelock Governor | Queue, delay, and execute approved proposals safely. | `proposals`, `voting` | - | `minDelaySeconds` |

### Data & Logic (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `search-index` | Search Index | Full-text search with incremental indexing. | - | - | `engine` |

### data-logic (7)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `cache` | Cache | Low latency reads and rate limiting helpers. | - | - | `ttlSeconds` |
| `event-bus` | Event Bus | Publish and subscribe to app events. | - | - | `ordering` |
| `logic-editor` | Logic and Actions Editor | Visual flows for triggers, actions, and checks. | - | - | `maxStepsPerFlow`, `allowCustomCode` |
| `onchain-data` | On-chain Data Models | Reusable storage patterns and mappers. | - | - | `structures` |
| `oracles` | External Data Oracles | Bring off-chain data into deterministic logic. | - | - | `maxAgeSeconds`, `acceptedDeviationPercent` |
| `search-fulltext` | Full-text Search | Search indexes for content and profiles. | - | - | `engine` |
| `subgraph-indexer` | Subgraph Indexer | Index contract events into queryable views. | - | - | `endpoint`, `entities` |

### defi-finance (7)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `amm` | Automated Market Maker | Simple swaps with constant product pools. | `erc20` | - | `feeBps`, `allowedPairs` |
| `lending-borrowing` | Lending and Borrowing | Over-collateralized loans with interest. | `erc20`, `oracles` | - | `reserveFactorBps`, `collateralAssets`, `borrowAssets` |
| `liquid-staking` | Liquid Staking | Stake assets and receive transferable receipt tokens. | `erc20`, `oracles` | - | `rewardAprPercent`, `exitDelayHours` |
| `perps-lite` | Perpetuals (Lite) | Basic perpetual futures with capped risk. | `oracles`, `treasury` | - | `maxLeverage`, `maxOpenInterestUsd` |
| `price-portfolio` | Price and Portfolio | Price feeds, holdings, and charts for users. | `oracles` | - | `defaultQuote`, `historyDays` |
| `stablecoin-treasury` | Stablecoin Treasury | Manage stable reserves and policy actions. | `treasury` | - | `targetReserveRatio`, `rebalanceIntervalHours` |
| `vault-strategies` | Vault Strategies | Plug-in strategies for ERC-4626 vaults. | `erc4626` | - | `allowedStrategies`, `maxAllocationPerStrategyPct` |

### DevEx (10)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `dev-sandbox` | Developer Sandbox | Local playground with mocks and inspectors. | `job-queue` | - | - |
| `dev-wallet` | Developer Wallet | Ephemeral wallet with funded test accounts. | `local-chain-devnet` | - | - |
| `developer-portal` | Developer Portal & API Keys | Issue API keys and docs for partners. | - | - | `rotateDays` |
| `error-tracking` | Error Tracking (SaaS Adapter) | Client/server error capture and tracing. | - | - | `provider` |
| `job-queue` | Job Queue | Background processing with retries and DLQ. | - | - | `concurrency` |
| `local-chain-devnet` | Local Chain Devnet | One-click Anvil/Hardhat node with funded accounts. | - | - | `chainId`, `prefundEth` |
| `maps-geo` | Maps & Geolocation | Map rendering and reverse geocoding helpers. | - | - | `provider` |
| `mock-oracle` | Mock Oracle Feeds (Dev) | Deterministic or randomizable feeds for tests. | `local-chain-devnet` | - | `mode` |
| `scheduler` | Scheduler (Cron/Delayed Jobs) | Run recurring or delayed jobs. | `job-queue` | - | `tz` |
| `test-data-factory` | Test Data Factory | Generate repeatable seed data and fixtures. | `job-queue` | - | `preset` |

### education-credentials (2)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `academic-credential-registry` | Academic Credential Registry | Open Badges 3.0 and W3C VC-EDU compliant credential registry for degrees, diplomas, transcripts, and micro-credentials with employer verification portal. | `did-vc-ledger` | - | `credentialTypes`, `openBadgesVersion`, `abcCompatible` |
| `skill-passport` | Skill Passport | Portable, cumulative skill and certification profile aggregating credentials from multiple issuers into a single verified learner identity. | `did-vc-ledger` | - | `nsdcCompatible`, `maxIssuers`, `selectiveDisclosure` |

### financial-services (5)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `cap-table-mgr` | Cap Table Manager | Startup equity structure management: founders, investors, ESOPs, convertibles, and waterfall modelling with token-ready export. | `erc20` | - | `instrumentTypes`, `waterfallEnabled`, `tokenExportEnabled` |
| `insurance-policy-ledger` | Insurance Policy Ledger | Full insurance policy lifecycle: issuance, endorsements, renewals, claims intake, TPA routing, and settlement with on-chain audit trail. | `audit-logs`, `kyc` | - | `productTypes`, `tpaEnabled`, `irdaiDataStructure` |
| `microfinance-group-ledger` | Microfinance Group Ledger | SHG and JLG group formation, member KYC linkage, joint liability records, repayment tracking, and credit history anchoring for PMJDY-aligned inclusion. | `kyc-utility-registry` | - | `groupTypes`, `maxGroupSize`, `creditHistoryEnabled` |
| `regulatory-reporting` | Regulatory Reporting Engine | Generate structured regulatory filings (RBI, SEBI, IRDAI, GSTN) from on-chain data with submission receipt anchoring. | `audit-logs` | - | `regulators`, `outputFormats`, `autoAnchorReceipt` |
| `reinsurance-treaty` | Reinsurance Treaty Ledger | Treaty and facultative reinsurance agreement anchoring with bordereau submission, loss event data sharing, and settlement waterfall. | `insurance-policy-ledger`, `treasury` | - | `treatyType`, `bordereauFrequency` |

### Funding & Grants (3)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `grants-manager` | Grants Manager | Applications, reviews, milestones, and payouts. | `treasury` | - | `reviewersPerApp` |
| `quadratic-funding` | Quadratic Funding | Crowd-matching rounds with sybil resistance hooks. | `treasury` | - | `matchingPool` |
| `rpgf-allocator` | Retroactive Public Goods Funding | Score-driven allocations for past impact. | `treasury` | - | `evaluatorCount` |

### governance-treasury (3)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `proposals` | Proposals | Author, discuss, and queue actions for votes. | - | - | `discussionWindowDays`, `minSponsorshipWeight` |
| `treasury` | Treasury | Budgets, ledgers, and payouts for the protocol. | - | - | `baseCurrency`, `requireDualApproval`, `reportingIntervalDays` |
| `voting` | On-chain Voting | Token or membership voting with quorum and delays. | - | - | `votingToken`, `quorumPercent`, `passThresholdPercent`, `votingPeriodDays`, `timelockDays` |

### government-civic (5)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `cbdc-distribution` | CBDC Distribution Engine | Two-tier CBDC architecture with central bank issuance, commercial bank distribution, and programmable money policy enforcement. | `core-banking-accounts` | - | `model`, `maxRetailWalletInr`, `programmableRestrictions` |
| `court-filing-registry` | Court Filing & Case Registry | Structured case record management with filing sequence, party credentials, document anchoring, and judgment versioning. | `evidence-chain`, `did-vc-ledger` | - | `courtType`, `caseNumberScheme`, `njdgCompatible` |
| `electoral-roll-verifier` | Electoral Roll Verifier | Read-only voter eligibility verification with zero-knowledge proof presentation; no personal data exposed to verifying party. | `zk-proof-verifier`, `did-vc-ledger` | - | `constituencyScope`, `offlineVerifiable` |
| `eprocurement-workflow` | e-Procurement Workflow | End-to-end tender lifecycle: notice publication, bid submission, evaluation, award, and contract execution with full audit trail. | `audit-logs`, `evidence-chain` | - | `gemCompatible`, `sealedBidding`, `evaluationCriteria` |
| `welfare-disbursement` | Welfare Scheme Disbursement | Targeted benefit transfer with eligibility verification, duplicate detection, beneficiary identity linkage, and utilisation tracking. | `kyc-utility-registry` | - | `schemeType`, `duplicateCheckEnabled`, `aadhaarLinkage` |

### healthcare-life-sciences (5)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `clinical-trial-registry` | Clinical Trial Registry | Immutable trial protocol registration, participant enrollment records, and result data anchoring for regulatory submission. | `audit-logs`, `evidence-chain` | - | `ctriCompatible`, `phases`, `adverseEventSeverityLevels` |
| `drug-serial-ledger` | Drug Serialization Ledger | Track pharmaceutical unit-level serial numbers from manufacturer to patient dispensing with DAVA/CDSCO format support. | `traceability-ledger` | - | `barcodeFormat`, `custodyLevels`, `cdscoBatchUpload` |
| `health-record-anchor` | Health Record Anchor | Hash and timestamp clinical documents with issuing clinician credential and ABHA health ID linkage. | `provenance-notary`, `patient-consent` | - | `docTypes`, `abdmEnabled`, `prescriptionExpiryDays` |
| `patient-consent` | Patient Consent Manager | Granular, revocable patient consent for health record access by provider type and purpose. | `did-vc-ledger` | - | `recordCategories`, `defaultGrantDays`, `requireProviderCredential` |
| `vaccination-cert` | Vaccination Certificate Issuer | Issue WHO DDCC-compliant vaccination certificates with QR codes verifiable cross-border and offline. | `did-vc-ledger` | - | `schema`, `offlineVerifiable`, `maxDoses` |

### identity-access (8)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `device-trust` | Device & Session Trust | Bind sessions to trusted devices; manage active sessions. | `wallet-auth` | - | `maxDevicesPerUser`, `deviceBinding`, `sessionIdleTimeoutMins` |
| `kyc` | KYC / Identity Verification | Verify user identity and gate restricted features. | `wallet-auth` | - | `provider`, `level`, `recheckIntervalDays` |
| `org-accounts` | Organization Accounts | Team workspaces, members, and shared resources. | `wallet-auth` | - | `maxMembersDefault`, `inviteOnly`, `billingRequired` |
| `profiles` | User Profiles | Public profiles with avatars and basic metadata. | - | - | `avatarStorage`, `reservedHandles` |
| `rbac` | Role-Based Access Control | Roles and permissions for routes, actions, and data. | `wallet-auth` | - | `defaultRoles`, `adminWallets`, `policyMode` |
| `session-keys` | Session Keys | Scoped, time-limited keys for safer frequent actions. | - | - | `defaultTtlMins`, `scopes`, `maxActivePerUser` |
| `social-login` | Social Login | Web2 sign-in with optional custodial wallet. | - | - | `providers`, `custodial` |
| `wallet-auth` | Wallet Authentication | Sign in with a crypto wallet; optional server session. | - | - | `mode`, `sessionTtlMins`, `allowedWalletsPattern` |

### industrial-supply-chain (5)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `bom-ledger` | Bill of Materials Ledger | Hierarchical component tree with version control, revision anchoring, and cross-reference to supplier and serial number records. | `onchain-data` | - | `maxDepth`, `revisionScheme`, `partNumberFormat` |
| `hazmat-manifest` | Hazardous Material Manifest | Digital MSDS and ADR/IATA dangerous goods manifest with carrier credential verification and incident reporting. | `did-vc-ledger` | - | `transportModes`, `defaultRegulation` |
| `industrial-iot-oracle` | Industrial IoT Sensor Oracle | Configurable sensor data anchor for industrial equipment with threshold alerting and calibration certificate anchoring. | `oracles` | - | `sensorTypes`, `alertingEnabled`, `calibrationExpiryAlertDays` |
| `recall-hub` | Recall Coordination Hub | Multi-party product recall orchestration with affected batch identification, downstream customer alerting, and regulator notification workflow. | `quality-recall-ledger` | - | `regulatoryBodies`, `acknowledgmentDeadlineHours`, `autoNotifyOnRecall` |
| `warehouse-receipt-mgr` | Warehouse Receipt Manager | Digitise, issue, transfer, and retire negotiable warehouse receipts with WDRA-compliant commodity grade, quantity, and custodian verification. | `did-vc-ledger`, `erc721` | - | `commodityCategories`, `wdraCompliant`, `partialReleaseEnabled` |

### integrations (14)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `chainlink-adapter` | Chainlink Adapter | Price and data feeds through Chainlink. | - | - | `network`, `feeds` |
| `chainswitch-adapter` | CoinSwitch Adapter | On-ramp option for India via CoinSwitch. | - | - | `apiKeySecret` |
| `discord-bot-adapter` | Discord Bot Adapter | Discord bot for commands and alerts. | - | - | `botTokenSecret` |
| `ens-adapter` | ENS Adapter | Resolve and display ENS names and avatars. | - | - | `resolveAvatars` |
| `ipfs-pinning-adapter` | IPFS Pinning Adapter | Pin and retrieve content via a provider. | - | - | `provider`, `apiKeySecret` |
| `ramp-adapter` | Ramp Adapter | Another on-ramp option via Ramp. | - | - | `apiKeySecret` |
| `razorpay-adapter` | Razorpay Adapter | UPI and cards in India via Razorpay. | - | - | `keyIdSecret`, `keySecretSecret` |
| `secrets-local-vault` | Secrets (Local Vault) | Store API keys locally in development. | - | - | - |
| `sendgrid-adapter` | SendGrid Adapter | Send emails through SendGrid. | - | - | `apiKeySecret`, `fromAddress` |
| `ses-adapter` | SES Adapter | Send emails through Amazon SES. | - | - | `region`, `accessKeySecret`, `secretKeySecret` |
| `stripe-adapter` | Stripe Adapter | Card and fiat flows through Stripe. | - | - | `secretKeySecret`, `webhookSecret` |
| `telegram-bot-adapter` | Telegram Bot Adapter | Telegram bot for commands and alerts. | - | - | `botTokenSecret` |
| `transak-adapter` | Transak Adapter | Global on-ramp through Transak. | - | - | `apiKeySecret` |
| `twilio-adapter` | Twilio Adapter | SMS and one time codes via Twilio. | - | - | `accountSidSecret`, `authTokenSecret`, `fromNumber` |

### Integrations (3)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `document-signing` | Document Signing | Capture signatures for agreements and workflows. | - | - | `provider` |
| `webhooks-inbound` | Inbound Webhooks | Receive and validate partner/webhook events. | - | - | `hmacSecret` |
| `webhooks-outbound` | Outbound Webhooks | Deliver signed event webhooks to partners. | - | - | `maxRetries` |

### legal-professional (3)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `arbitration-vault` | Arbitration Evidence Vault | Neutral, tamper-proof document submission and custody for arbitration and mediation proceedings with arbitrator-credentialed sign-off. | `evidence-chain` | - | `institution`, `maxArbitrators`, `sealedSubmissions` |
| `ip-rights-registry` | IP Rights Registry | Register patents, trademarks, copyrights, and trade secrets with ownership history, licensing terms, and royalty distribution rules. | `provenance-notary`, `did-vc-ledger` | - | `ipTypes`, `jurisdictions`, `maxOwners` |
| `smart-legal-contract` | Smart Legal Contract Engine | Clause-by-clause legal contract authoring with on-chain obligation tracking, event triggers, and breach notification. | `document-signing`, `audit-logs` | - | `clauseTypes`, `autoTriggerEnabled`, `maxParties` |

### media-gaming (2)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `gaming-marketplace` | Gaming Asset Marketplace | In-game asset marketplace with listing, bidding, instant sale, cross-game asset transfer, and configurable platform fee and creator royalty. | `erc721` | - | `platformFeeBps`, `bidEscrowEnabled`, `crossGameTransfer` |
| `music-rights-registry` | Music Rights Registry | Structured registry for song ownership splits with ISRC linkage, PRO reporting, and sample clearance chains. | `royalty-clearing` | - | `proAffiliations`, `isrcEnabled`, `sampleClearanceTracking` |

### Messaging & Realtime (2)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `push-adapters` | Push Notifications (FCM/APNs) | Adapters for mobile/web push notifications. | `notifications` | - | `provider` |
| `realtime-pubsub` | Realtime Pub/Sub | Broadcast updates via WebSocket or SSE. | - | - | `transport` |

### nft-and-media (8)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `dynamic-nft` | Dynamic NFT | On-chain updates to traits or media. | `erc721` | - | `updateAuthority`, `maxUpdatesPerToken` |
| `multichain-nft-sync` | Multi-chain NFT Sync | Mirror and track NFTs across networks. | `erc721` | - | `primaryChain`, `mirrorChains` |
| `nft-metadata-pipeline` | NFT Metadata Pipeline | Image processing, JSON metadata, and upload. | - | - | `imageMaxSizePx`, `outputFormat`, `storage` |
| `nft-mint` | NFT Minting | Phased drops, allowlists, limits, and royalties. | `erc721` | - | `priceEth`, `maxPerWallet`, `totalSupply`, `allowlistEnabled`, `phases` |
| `nft-rarity-engine` | NFT Rarity Engine | Trait frequencies and rarity scoring. | `nft-metadata-pipeline` | - | `scoringMethod` |
| `nft-rentals-delegation` | NFT Rentals and Delegation | Time-limited access without transferring ownership. | `erc721` | - | `maxRentalDays`, `allowSubdelegation` |
| `nft-reveal-randomization` | NFT Reveal and Randomization | Delayed reveal with provable randomness. | `erc721` | - | `revealAt`, `randomnessSource` |
| `royalties` | Royalty Standard | EIP-2981 royalties for creators. | `erc721` | - | `percent`, `payoutAddress` |

### Payments (2)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `payments-router` | Payment Method Router | Route cards, UPI, netbanking across gateways. | - | - | `routePolicy` |
| `payouts` | Payouts & Settlements | Automate vendor/creator payouts with schedules. | - | - | `batchWindowMinutes` |

### Privacy & Cryptography (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `zk-proof-verifier` | ZK Proof Verifier | On-chain verification of user-supplied proofs. | - | - | `curve` |

### Privacy & Identity (2)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `private-payments-shielded` | Private Payments (Shielded Pools) | Shielded transfers with view keys and compliance hooks. | `erc20`, `wallet-auth` | - | `requireViewKeyForWithdraw`, `minWithdrawalDelaySec` |
| `zk-credentials-kit` | ZK Credentials Kit | Verify claims without revealing raw identity data. | - | - | `proofSystem`, `credentialTTLDays` |

### real-estate (3)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `mortgage-lien-mgr` | Mortgage & Lien Manager | Mortgage creation, lien registration, partial release, and satisfaction with bank credential and property title linkage. | `land-title-registry` | - | `mortgageTypes`, `cersaiCompatible`, `partialReleaseEnabled` |
| `rental-agreement-engine` | Rental Agreement Engine | Lease creation, deposit escrow, rent collection scheduling, renewal options, and exit condition enforcement with landlord and tenant credential binding. | `escrow-settlement` | - | `leaseTypes`, `noticePeriodDays`, `rentEscalationEnabled` |
| `stamp-duty-oracle` | Stamp Duty & Registration Oracle | State-specific stamp duty calculation with guidance value integration, online payment confirmation, and sub-registrar office handshake. | `oracles`, `land-title-registry` | - | `states`, `autoCalculation`, `igrHandshake` |

### Storage (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `asset-storage` | Asset Storage (S3/Local) | Store files with signed upload/download. | - | - | `provider` |

### sustainability-carbon (2)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `biodiversity-credits` | Biodiversity Credit Registry | Issue, transfer, and retire biodiversity credits for verified land conservation and ecosystem restoration with satellite evidence anchoring. | `oracles` | - | `methodology`, `retirementEnabled`, `satelliteEvidenceRequired` |
| `esg-reporting-ledger` | ESG Reporting Ledger | Structured ESG data collection across Scope 1, 2, and 3 emissions with third-party verifier sign-off and BRSR-compatible report generation. | `audit-logs` | - | `frameworks`, `emissionScopes`, `thirdPartyVerification` |

### telecom-iot (3)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `esim-sim-registry` | eSIM & SIM Registry | Operator-permissioned registry for SIM/eSIM identity, subscriber binding, portability events, and fraud flag sharing. | `did-vc-ledger`, `kyb-registry` | - | `mnpEnabled`, `fraudFlagSharing`, `esimProfiles` |
| `iot-device-registry` | IoT Device Registry | Provisioning, identity, firmware versioning, and access credential lifecycle management for large IoT device fleets. | `device-attestation` | - | `maxFleetSize`, `firmwareUpdatePolicy`, `credentialRotationDays` |
| `m2m-micropayment` | M2M Micropayment Channel | Trustless machine-to-machine payment channels for autonomous IoT transactions without human approval per transaction. | `state-channels` | - | `maxSpendPerDevicePerDay`, `settlementTrigger`, `settlementIntervalHours` |

### tokens-assets (10)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `airdrop-merkle` | Merkle Airdrops | Efficient token or NFT airdrops using proofs. | - | - | `claimWindowDays`, `perAddressCap` |
| `badges-achievements` | Badges and Achievements | Gamified badges for milestones and contributions. | - | - | `storageMode`, `autoAwardRules` |
| `buyback-burn` | Buyback and Burn | Automated buybacks and token burns. | `treasury`, `erc20` | - | `intervalDays`, `maxSpendPerInterval` |
| `erc1155` | ERC-1155 Multi-Token | Batch friendly multi token standard. | - | - | `uriTemplate`, `defaultSupplyPerId` |
| `erc20` | ERC-20 Token | Fungible token for payments, rewards, and fees. | - | - | `name`, `symbol`, `decimals`, `initialSupply` |
| `erc4626` | ERC-4626 Vault | Tokenized vault shares for strategies. | `erc20` | - | `underlyingSymbol`, `withdrawalFeeBps` |
| `erc721` | ERC-721 NFT | Non fungible tokens for unique assets. | - | - | `name`, `symbol`, `baseUri` |
| `soulbound-token` | Soulbound Token | Non transferable tokens linked to identities. | - | - | `issuerRole`, `revocable` |
| `token-bridge` | Token Bridge | Abstraction for bridging tokens across chains. | `erc20` | - | `supportedChains`, `provider` |
| `token-vesting` | Token Vesting | Linear and cliff schedules for token grants. | `erc20` | - | `cliffMonths`, `durationMonths`, `revocable` |

### UI Kits (4)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `audit-logs-ui` | Audit Logs UI | Filterable audit trail viewer for admins. | `audit-logs` | - | - |
| `explorer-widgets` | Explorer Widgets (UI) | Embeddable lists for blocks, txs, addresses, and logs. | - | - | `pageSize` |
| `notifications-center-ui` | Notifications Center UI | In-app inbox with filters, read states, and toasts. | `notifications` | - | `showCategories`, `maxItems` |
| `staking-dashboard-ui` | Staking Dashboard UI | Delegation flows, validator tables, and rewards views. | `staking` | - | `showAPR`, `defaultSort` |

### Wallets & Accounts (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `aa-session-keys` | AA Session Keys | Short-lived session keys with spend and scope limits. | `wallet-auth` | - | `defaultTTLMinutes`, `maxSpendPerSession` |

### wallets-payments (6)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `discounts-coupons` | Discounts and Coupons | Promo codes, limited time offers, and bundles. | - | - | `maxRedemptionsPerUser`, `validityDays`, `stackable` |
| `fiat-offramp` | Fiat Off-Ramp | Let users cash out to bank accounts or wallets. | `kyc` | - | `settlementTPlusDays`, `minWithdrawal`, `dailyCap` |
| `fiat-onramp` | Fiat On-Ramp | Convert local currency to crypto inside the app. | - | - | `defaultCurrency`, `minAmount`, `providers` |
| `gasless-relayer` | Gasless Relayer | Sponsor transaction gas for better onboarding. | - | - | `maxTxPerUserPerDay`, `sponsoredMethods`, `budgetEthPerDay` |
| `invoices-billing` | Invoices and Billing | Invoices, receipts, and tax friendly records. | - | - | `invoicePrefix`, `defaultTaxPercent`, `legalEntityName` |
| `upi-payments` | UPI Payments | Unified Payments Interface support for India. | - | - | `requireVpaValidation`, `timeoutSecs` |

---

## 2. Enterprise Division (7 Tagged Modules)

These modules carry `division: "enterprise"` in `modules.seed.json`.

### compliance (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `ent-kyc-aml` | KYC/AML Compliance | Regulated onboarding with identity checks and sanctions screening. | `genesis` | - | - |

### integration (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `ent-erp-connector` | ERP Connector | Sync data with SAP, Oracle, or NetSuite so the chain fits your existing stack. | `genesis` | - | - |

### registry (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `ent-document-registry` | Document & Asset Registry | A tamper-proof registry for enterprise documents and assets. | `genesis` | - | - |

### security (3)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `ent-audit` | Audit-Grade Logging | Legal-grade, exportable, long-retention audit trails for every action. | `genesis` | - | - |
| `ent-rbac` | RBAC & Approval Workflows | Granular roles, custom permissions, and multi-step approvals for sensitive actions. | `genesis` | - | - |
| `ent-sso` | SSO / SCIM Gateway | SAML single sign-on with automated user provisioning and de-provisioning. | `genesis` | - | - |

### workflow (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `ent-workflow` | Workflow Engine | Automate multi-step business processes with on-chain state and approvals. | `genesis` | - | - |

---

## 3. Government Division (7 Tagged Modules)

These modules carry `division: "govt"` in `modules.seed.json`.

### exploration-ui (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `govt-transparency-portal` | Public Transparency Portal | A citizen-facing explorer for public records and spending - trust through visibility. | `rpc` | - | - |

### identity (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `govt-identity` | Citizen Identity (Aadhaar/DigiLocker) | Verify citizens against national ID (Aadhaar / DigiLocker) and bind records to real people. | `genesis` | - | - |

### integration (2)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `govt-esign` | eSign / Digital Signature | Legally-binding digital signatures on on-chain records and approvals. | `genesis` | - | - |
| `govt-interdept` | Inter-Department Connector | Permissioned data exchange between departments without exposing everything. | `genesis` | - | - |

### registry (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `govt-records-registry` | Public Records Registry | Tamper-proof registry for land, certificates, and licences - independently verifiable. | `genesis` | - | - |

### security (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `govt-legal-audit` | Legal-Grade Audit Trail | An immutable, evidence-admissible record of every action for oversight and courts. | `genesis` | - | - |

### workflow (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `govt-grievance` | Grievance & RTI Workflow | Track citizen grievances and RTI requests end-to-end with accountability at each step. | `genesis` | - | - |

---

## 4. Shared Private-Chain & Consortium Modules (102 Modules)

These modules have no division tag and `projectType` set to private-chain/shared. They are selectable inside Enterprise and Government private-chain deployments.

### access-control (2)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `kyb-registry` | On-chain KYB Registry | Know Your Business registry for entity onboarding: CIN, GSTIN, director credentials, and beneficial ownership with revocation and update workflows. | `did-vc-ledger` | - | `requiredFields`, `sanctionsScreening`, `updateApprovalRequired` |
| `tx-access-policy` | Transaction Access Policy | Define which addresses or roles can submit which transaction types to the chain; enforce at the mempool level. | `node-permissioning` | - | `defaultPolicy`, `governanceRequired`, `emergencyOverrideMultisig` |

### Agriculture (2)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `farm-subsidy-ledger` | Farm Subsidy Ledger | Eligibility, disbursement, and auditability for farm programs. | `stf` | - | - |
| `produce-grades` | Produce Grades & Certificates | Grade attestations and certificates for lots/batches. | `stf` | - | - |

### apis-devex (5)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `contract-verification` | Contract Verification | Verify contract sources for transparency. | - | - | `repository` |
| `faucet` | Faucet | Fund test accounts with small amounts. | `tokenomics` | - | `maxPerAddressPerDay`, `captcha` |
| `graphql-gateway` | GraphQL Gateway | Unified GraphQL schema for chain reads. | - | - | `playground` |
| `rpc` | RPC API | Expose JSON-RPC endpoints for clients and tools. | - | - | `publicMethods`, `privateMethods`, `rateLimitRps` |
| `ws-subscriptions` | WebSocket Subscriptions | Subscribe to new blocks, logs, and events. | - | - | `maxSubscribers` |

### Capital Markets (2)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `fund-admin` | Fund Administration | NAV calc, subscriptions/redemptions, investor registry. | `stf` | - | - |
| `securities-lifecycle` | Securities Lifecycle | Issuance, transfers, and corporate actions with restrictions. | `stf` | - | - |

### Commerce & Loyalty (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `loyalty-ledger` | Loyalty & Rewards Ledger | Coalition-ready earn/burn with transfers and expiries. | `stf` | - | - |

### Compliance (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `compliance-attestations` | Compliance Attestations | Policy attestations with reviews and expiries. | `stf` | - | - |

### Core Architecture (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `mempool-policy` | Mempool Policy | Configurable acceptance policies for pending txs. | `evm-config`, `fees` | - | `minGasPriceGwei`, `replaceByFee` |

### core-protocol (6)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `consensus` | Consensus Engine | Select and tune the network consensus. | - | - | `type`, `blockTimeMs` |
| `evm-config` | EVM parameters | Chain ID, precompiles, and protocol flags. | - | - | `chainId`, `enableBerlin`, `enableLondon` |
| `p2p` | P2P Networking | Peer discovery and message propagation. | - | - | `maxPeers`, `gossipMaxSizeKb` |
| `randomness-beacon` | Randomness Beacon | Network randomness for draws and assignments. | - | - | `source`, `minConfirmations` |
| `stf` | State Transition Function | Rules that apply transactions to state. | - | - | `customTxTypes` |
| `upgrade-manager` | Upgrade Manager | Plan and execute protocol upgrades safely. | - | - | `strategy`, `noticePeriodDays` |

### economics-staking (6)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `commission-curves` | Validator Commission Curves | Commission schedules for validator earnings. | `validators` | - | `minCommissionBps`, `maxCommissionBps`, `curveType` |
| `delegation-lockups` | Delegation Lockups | Lock periods and early exit penalties. | `validators` | - | `lockupDays`, `earlyExitPenaltyBps` |
| `fees` | Transaction Fee Model | Base gas, burn share, and priority fees. | - | - | `baseGasPriceGwei`, `burnPercent`, `priorityFeeCapGwei` |
| `slashing-conditions` | Slashing Conditions | Define and enforce slashing events. | `validators` | - | `downtimeWindowBlocks`, `downtimeThresholdPercent`, `doubleSignPenaltyBps`, `jailDurationHours` |
| `tokenomics` | Native Tokenomics | set up supply, issuance, and rewards. | - | - | `supplyType`, `initialSupply`, `annualInflationPercent`, `rewardSplit` |
| `validators` | Validators and Staking | Validator set, staking rules, and rewards. | - | - | `validatorSetType`, `minStakeAmount`, `unbondingDays` |

### Energy & Environment (4)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `carbon-credits-registry` | Carbon Credits MRV & Registry | Credits with MRV attestations and retirement tracking. | `stf` | - | - |
| `energy-meter-oracle` | Energy Meter Oracle | Attested meter readings for generation and consumption. | `rpc` | - | `acceptedIssuers` |
| `microgrid-settlement` | Microgrid Settlement | Clearing and settlement for local energy markets. | `fees`, `stf` | - | `settlementPeriodSec` |
| `recs-registry` | Renewable Energy Certificates Registry | Issue, transfer, and retire RECs with auditable lineage. | `stf` | - | - |

### Enterprise (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `itam-asset-inventory` | IT Asset Inventory | Hardware/software inventory with lifecycle events. | `stf` | - | - |

### Enterprise Finance (2)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `expense-manager` | Expense Manager | Expense submission, approval, and reimbursement flows. | `stf` | - | - |
| `payroll-ledger` | Payroll Ledger | Payroll cycles, benefits accruals, and payouts. | `stf` | - | - |

### execution-tooling (3)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `precompiles-manager` | Precompiles Manager | Enable or set up EVM precompiles. | `evm-config` | - | `enabledPrecompiles` |
| `tracing-debug-rpc` | Tracing and Debug RPC | Expose tracing and debug endpoints. | `rpc` | - | `enable`, `samplingPercent` |
| `txpool-controls` | Transaction Pool Controls | Limits and policies for pending transactions. | `evm-config` | - | `maxPendingPerAccount`, `globalMaxPending`, `minGasPriceGwei` |

### exploration-ui (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `explorer` | Block Explorer | Transactions, blocks, and addresses UI. | - | - | `enableAddressLabels` |

### Finance & Settlement (3)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `core-banking-accounts` | Core Banking Accounts | Retail/commercial accounts with double-entry postings. | `stf`, `fees` | - | `currency`, `allowOverdraft` |
| `escrow-settlement` | Escrow & Conditional Settlement | Conditional holds, release rules, and dispute flows. | `fees`, `stf` | - | `defaultLockSeconds` |
| `rtgs-settlement` | RTGS Settlement | Real-time gross/net settlement with queues and windows. | `fees`, `evm-config` | - | `windowSeconds`, `minLiquidityBufferPct` |

### Governance (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `chain-params-governance` | Chain Parameters & Governance | Managed updates to fees, limits, and protocol params. | `consensus` | - | `changeTimelockSeconds`, `minApprovalQuorumPct` |

### Identity & Registry (8)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `civil-registry` | Civil Registry | Verifiable civil records with access logs. | `stf` | - | - |
| `did-vc-ledger` | DID/VC Ledger | Decentralized identifiers and verifiable credentials. | `rpc` | - | `didMethod` |
| `evidence-chain` | Evidence Chain | Immutable evidence/events with attachments. | `stf` | - | - |
| `kyc-utility-registry` | KYC/AML Utility Registry | Shared identity attestations with expiry and revocation. | `stf` | - | - |
| `land-title-registry` | Land Title Registry | Parcel ownership, liens, and transfers. | `stf` | - | - |
| `number-registry` | Number Allocation Registry | Phone/ID number allocation and transfers. | `stf` | - | - |
| `provenance-notary` | Provenance Notary | Hash/timestamp anchor and verification. | `stf` | - | - |
| `spectrum-registry` | Spectrum Registry | Allocations and leases for spectrum bands. | `stf` | - | - |

### Insurance (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `parametric-insurance` | Parametric Insurance | Trigger-based payouts keyed to oracle events. | `fees`, `stf` | - | `cooldownSeconds` |

### interop-bridges (3)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `ibc-relayer` | IBC-style Relayer | Relayer for channel-based cross-chain messages. | - | - | `channels`, `timeoutMs` |
| `native-bridge` | Native Bridge | Built-in token or message bridge between chains. | - | - | `counterpartChains`, `confirmationsRequired` |
| `oracle-bridge-adapter` | Oracle Bridge Adapter | Adapter to ingest external oracle data. | - | - | `provider`, `pollIntervalSec` |

### Markets (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `otc-rfq-ledger` | OTC / RFQ Ledger | Quote requests, responses, and fills with audit logs. | `fees` | - | - |

### Media & IP (2)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `ad-measurement` | Ad Measurement & Anti-Fraud | Attested impressions/conversions and fraud signals. | `rpc` | - | - |
| `royalty-clearing` | Royalty Clearing | Splits, accruals, and payout schedules for rights. | `fees`, `stf` | - | - |

### MEV & Mempool (2)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `mev-relay-adapter` | MEV Relay Adapter | Connects to external MEV relays/builders. | `pbs-engine` | - | `relays` |
| `pbs-engine` | PBS / Block Builder Engine | Proposer-Builder Separation integration. | `evm-config`, `mempool-policy` | - | - |

### Mobility (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `roaming-clearing` | Roaming & Clearing | Multi-operator trip/session clearing & settlement. | `fees`, `stf` | - | - |

### Networking & APIs (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `api-gateway` | API Gateway | Front-door for RPC/REST with auth, quotas, and routing. | `rpc` | - | `requireApiKey`, `burst`, `ratePerSecond` |

### networking-security (4)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `nat-traversal` | NAT Traversal | UPnP/STUN-like helpers for peer connectivity. | - | - | `enableUpnp`, `stunServers` |
| `node-permissioning` | Node Permissioning | Allowlist nodes that can join and exchange traffic. | - | - | `allowedNodeKeys` |
| `p2p-tls` | P2P TLS | Encrypt peer traffic and authenticate identities. | - | - | `caBundleSecret`, `certificateSecret`, `privateKeySecret` |
| `sentry-nodes` | Sentry Nodes | Protect validators behind public sentry layers. | - | - | `sentriesPerValidator` |

### Observability & Ops (2)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `indexer-sink` | Indexer Sink | Streams chain events/blocks to a searchable store. | `rpc` | - | `sinkType`, `batchSize` |
| `metrics-monitoring` | Metrics & Monitoring | Collect and visualize node and chain health metrics. | `rpc` | - | `exporterPort`, `enableAlerts` |

### observability-ops (5)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `alerts-paging` | Alerts & Paging | Alert rules and escalation to on-call. | `metrics-dashboards` | - | `defaultChannel`, `quietHours` |
| `backups-restore` | Backups & Restore | Schedule backups and test restores routinely. | - | - | `backupIntervalHours`, `maxGenerations` |
| `health-probes` | Health & Readiness Probes | Endpoints for liveness and readiness checks. | - | - | `livenessIntervalSec`, `readinessIntervalSec` |
| `log-shipping` | Log Shipping | Forward structured logs to a central store. | - | - | `endpoint`, `retentionDays` |
| `metrics-dashboards` | Metrics & Dashboards | Collect metrics and render Grafana dashboards. | - | - | `scrapeIntervalSec` |

### ops-compliance (2)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `chain-audit-export` | Chain Audit Export | Scheduled or on-demand export of all chain transactions in regulator-specified formats with cryptographic completeness proof. | `audit-logs` | - | `exportFormats`, `scheduledExport`, `exportIntervalDays`, `completenessProof` |
| `emergency-brake` | Governance Emergency Brake | Consortium-controlled circuit breaker to pause specific contract functions or transaction types within minutes of an exploit or regulatory order. | `upgrade-manager` | - | `requiredSigners`, `totalSigners`, `autoExpiryHours`, `pauseTargets` |

### Payments (2)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `payments-rails` | Payments Rails | Merchant acquiring: RTP, refunds, chargebacks, routing. | `fees`, `stf` | - | - |
| `state-channels` | State Channels | Off-chain updates with on-chain opens/closes. | `fees` | - | `challengeWindowSec` |

### Privacy (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `fhe-executor` | FHE Executor | Execute encrypted-state jobs with FHE. | `evm-config` | - | `keyProvider` |

### Retail (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `warranty-returns` | Warranty & Returns | Receipts, warranties, and RA flows with audits. | `stf` | - | - |

### Rollups & Interop (9)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `bridge-contracts-l1l2` | Bridge Contracts (L1↔L2) | Gateway contracts for messages and assets across layers. | - | - | - |
| `da-adapter-celestia` | DA Adapter (Celestia) | Publishes and samples data on Celestia. | `rollup-batcher` | - | - |
| `da-adapter-eth` | DA Adapter (Ethereum calldata / blobs) | Publishes batch data to Ethereum (calldata/blobs). | `rollup-batcher` | - | `useBlobs` |
| `rollup-batcher` | Rollup Batcher | Builds batch commitments and posts data/proofs. | `rpc` | - | `targetBatchBytes`, `postIntervalSeconds` |
| `rollup-fault-proofs` | Fault/Fraud Proofs (Optimistic) | Challenge protocol for optimistic rollups. | `bridge-contracts-l1l2` | - | `challengeWindowSec`, `bondAmount` |
| `rollup-prover` | Rollup Prover (ZK) | Generates validity proofs for L2 state transitions. | `rollup-batcher` | - | `proverType`, `parallelWorkers` |
| `rollup-sequencer` | Rollup Sequencer | Orders txs and produces L2 blocks/batches. | `evm-config`, `rpc` | - | `maxBlockTxs`, `priorityFeePolicy` |
| `shared-sequencer-adapter` | Shared Sequencer Adapter | Connects to a neutral shared sequencing layer. | `rollup-sequencer` | - | - |
| `xchain-messaging` | Cross-Chain Messaging | Route verified messages between chains. | `rpc` | - | `attesterSet` |

### Sector Ledgers (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `device-attestation` | Device Attestation | Identify devices and attest telemetry or state. | `stf` | - | `keyAlgorithm`, `maxBatch` |

### Security & Compliance (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `privacy-compliance` | Privacy & Compliance Guard | Policy hooks to restrict or redact sensitive flows. | `api-gateway` | - | `redactFields`, `denyPatterns` |

### security-compliance (3)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `kms-signing` | KMS / HSM Signing | Sign with managed keys instead of local files. | - | - | `provider`, `keyAlias` |
| `private-tx` | Permissioned Private Transactions | Submit encrypted or restricted payloads. | `rpc` | - | `policyMode`, `auditTrail` |
| `secrets-manager-adapter` | Secrets Manager Adapter | Fetch production secrets from a managed store. | - | - | `provider`, `prefix` |

### state-genesis (1)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `genesis` | Genesis builder | Initial state, accounts, and allocations. | - | - | `prefundedAccounts`, `allocations` |

### state-management (2)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `state-pruning-snapshots` | State Pruning & Snapshots | Control historic state retention and periodic snapshots. | - | - | `retainBlocks`, `snapshotIntervalBlocks`, `snapshotRetention` |
| `state-sync` | State Sync | Fast sync from recent snapshots or checkpoints. | `state-pruning-snapshots` | - | `checkpointUrl`, `maxConcurrentChunks` |

### Supply Chain (4)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `cold-chain-monitoring` | Cold-Chain Monitoring | Condition telemetry with threshold alerts and audits. | `traceability-ledger` | - | - |
| `port-customs-events` | Port & Customs Events | Milestone events for ports, customs, and carriers. | `stf` | - | - |
| `quality-recall-ledger` | Quality & Recall Ledger | Nonconformance, CAPA, and recall coordination. | `traceability-ledger` | - | - |
| `traceability-ledger` | Traceability Ledger | Batch lineage and custody events across a supply network. | `stf` | - | - |

### Trade & Commerce (2)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `procurement-ledger` | Procurement Ledger | RFPs, bids, POs, GRNs with immutable audit logs. | `stf` | - | - |
| `trade-finance-docs` | Trade Finance Documents | LCs, eBL, invoices with tracked approvals and status. | `stf` | - | - |

### Wallets & Accounts (2)

| Module ID | Title | Requirement | Depends On | Entity Presets | Key Parameters |
|---|---|---|---|---|---|
| `aa-policy-wallet` | Account Abstraction Policy Wallet | Programmable wallets with policy enforcement. | `evm-config` | - | `dailyLimit` |
| `mpc-wallet-kit` | MPC Wallet Kit | Multiparty key mgmt and signing flows. | `api-gateway` | - | `threshold`, `participants` |

---

## 5. Runtime Platform Modules (SRS Section 3.5.9, Pages 48-50)

These 16 generic on-chain runtime modules form the base execution layer underneath every Blueprint deployment.

| Module | Responsibility | Required Operations |
|---|---|---|
| `Schema` | Registry of types and collections per deployment | Register type, register collection, propose migration, apply migration, retire collection |
| `State` | Universal typed store for every record | Insert, update, delete, read, range read, proof of inclusion |
| `Collections` | Privacy classes and record visibility | Set class, distribute key, rotate key, revoke access, verify commitment |
| `Identity` | Accounts, units, roles, credentials, delegation | Register account, create unit, assign role, attest credential, delegate, revoke |
| `Permission` | Capability resolution at field and row level | Grant, revoke, resolve, simulate as role |
| `Logic` | Blueprint interpreter, metered and bounded | Install Blueprint, execute action, evaluate expression, evaluate view |
| `Workflow` | Long-running processes with compensation | Start instance, attempt transition, fire timer, escalate deadline, compensate |
| `Rules` | Invariant and precondition evaluation | Register rule, evaluate, explain failure |
| `Governance` | Change process of a deployment | Propose, vote, tally, execute, cancel |
| `Evolution` | Version transition for schema and logic | Plan migration, dry run, apply, verify, roll back within window |
| `Bridge` | Cross-network messaging with proof verification | Register endpoint, send message, submit proof, verify, execute, cancel expired |
| `Oracle` | External data ingress with attestation | Register feed, submit value, dispute, resolve, read current |
| `Relayer` | Submission on behalf of a person | Submit on behalf, check quota, throttle, report usage |
| `Tier` | Entitlement gating on chain | Verify licence, check entitlement, record usage, suspend, resume |
| `Audit` | Typed append-only event log | Emit, query, subscribe, export |
| `Operator` | Bounded Cerulea operator role | Upgrade, downgrade, verify licence, suspend, push update |

---

## 6. Duplicate Module IDs in `modules.seed.json`

The raw seed file contains **7 duplicate IDs** (`278` total entries -> `271` distinct IDs):

| Module ID | Occurrences |
|---|---|
| `upi-payments` | 2 |
| `token-vesting` | 2 |
| `oracles` | 2 |
| `feature-flags` | 2 |
| `cms-pages` | 2 |
| `i18n` | 2 |
| `faucet` | 2 |
