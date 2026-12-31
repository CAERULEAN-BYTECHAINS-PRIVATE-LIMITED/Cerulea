# Cerulea Node Integration Test Suite

This directory holds end-to-end, multi-node, consensus, security, recovery, and acceptance integration tests for `cerulea-node` (DCF no-token consensus, Blueprint execution, and RPC surfaces).

Single-module unit tests live beside the source files under `../src/*_tests.rs`.

## Running Tests

On WSL, `/tmp` is typically a small `tmpfs` (~3.8 GB). Linking multiple Substrate/Polkadot test binaries in parallel can fill `/tmp`, so set `TMPDIR` to a directory on `/` and limit concurrency when running integration suites:

```bash
mkdir -p ~/tmp

# Unit tests in ../src/
TMPDIR=~/tmp cargo test -p cerulea-node --lib

# A single integration test suite
TMPDIR=~/tmp cargo test -p cerulea-node --test acceptance_suite

# All integration tests with bounded parallelism
TMPDIR=~/tmp cargo test -p cerulea-node --tests -j 2

# Long-running 72-hour soak test (ignored by default)
TMPDIR=~/tmp cargo test --release -p cerulea-node --test soak_test -- --ignored --nocapture
```

## Suite Overview

### Consensus, Finality & Engine Behavior
- `consensus_safety_test.rs` — finality safety invariants and conflicting-vote rejection
- `consensus_property_test.rs` — randomized property checks over DCF consensus transitions
- `engine_agreement_test.rs` — agreement across validator engines
- `engine_determinism_test.rs` — deterministic execution across nodes
- `engine_partition_test.rs` — safety and recovery across network partitions
- `finality_from_genesis_test.rs` — finality progression starting from genesis
- `checkpoint_test.rs` — checkpoint and class-threshold finality checks
- `commitment_catch_up_test.rs` — commitment catch-up for lagging nodes
- `vote_lock_test.rs` — vote locking and round transitions
- `deterministic_authoring_test.rs` — deterministic block authoring slot selection
- `clock_skew_test.rs` — resilience under clock skew

### Security & Fault Tolerance
- `adversarial_test.rs` — adversarial peer and message scenarios
- `chaos_test.rs` — fault injection and node churn
- `eclipse_test.rs` — `DiversityPolicy` and eclipse-attack protection
- `equivocation_test.rs` — equivocation detection and reporting
- `fork_detection_test.rs`, `fork_detection_cli_test.rs` — fork detection logic and CLI output
- `access_control_test.rs`, `operator_gate_test.rs` — authorization and operator gating
- `network_bounds_test.rs` — network limit enforcement
- `recovery_test.rs` — crash and state recovery

### Multi-Node, Blueprint & Node Interfaces
- `acceptance_suite.rs` — release acceptance suite (falls back to `platform/apps/studio/src/data/modules.seed.json` if `content/modules` is absent)
- `blueprint_e2e_test.rs` — end-to-end Blueprint installation and execution
- `commit_multi_node_test.rs` — multi-node commit flow
- `multi_node_harness_test.rs`, `multi_node_integration_test.rs` — multi-node harness tests
- `dev_mode_integration_test.rs`, `deployment_spec_test.rs` — chain spec and dev mode startup
- `node_interface_test.rs`, `node_runner_test.rs` — CLI and runner interfaces
- `custody_answer_test.rs`, `custody_state_test.rs` — custody challenge and answer paths
- `relayed_write_test.rs` — relayed write execution
- `rpc_api_tests.rs` — RPC endpoint integration tests
- `log_file_management_test.rs` — log rotation and file management
- `module_coverage_test.rs` — module fragment coverage (requires external `content/modules` checkout)
- `upgrade_test.rs` — runtime upgrade behavior
- `test_infrastructure.rs` — test harness sanity checks

### Performance & Soak
- `performance_test.rs` — release-mode performance benchmark suite (nightly CI)
- `soak_test.rs` — 72-hour stability soak test (`#[ignore]` by default; weekly CI)

### Shared Helpers
- `common/` — shared test helpers
- `loopback/` — loopback multi-node helpers
- `support/` — fixture and Blueprint loading helpers

## CI Workflow Mapping

| Workflow | Targets |
|---|---|
| `.github/workflows/nightly.yml` | `performance_test` (`--release`) |
| `.github/workflows/pre-release.yml` | `recovery_test`, `acceptance_suite` |
| `.github/workflows/weekly.yml` | `adversarial_test`, `chaos_test`, `engine_partition_test`, `eclipse_test`, `equivocation_test`, `acceptance_suite`, `soak_test` (`--release`) |
