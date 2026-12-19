// Library interface for cerulea-node
// This allows tests and the binary to access internal modules

// The instrumented coverage build proves the runtime call type can move
// between threads one level deeper than the default limit admits, and the
// limit of 256 still overflowed. The limit here only bounds that proof at
// compile time.
#![recursion_limit = "1024"]

pub mod benchmarking;
pub mod block_tracker;
pub mod chain_spec;
pub mod command;
pub mod custody_answer;
pub mod fork_detection;
pub mod node_command;
pub use cerulea_consensus::lifecycle_tracer;
pub mod logging;
pub mod platform_rpc;
pub mod reserved_peers;
pub mod rpc;
pub mod service;
pub use pallet_cerulea_logic::evm_substrate;
pub use pallet_cerulea_logic::wasm_substrate;

/// An in-process network of validator nodes for the engine tests.
///
/// The harness runs the real engines. The integration tests under `tests/`
/// build a network, run slots and assert on what the engines decide.
#[cfg(any(test, feature = "test-harness"))]
pub mod test_harness;

/// The parametrised multi-node harness carrying stated faults.
///
/// The module runs the same engines as the healthy harness under node loss,
/// network delay, storage exhaustion and clock skew.
#[cfg(any(test, feature = "test-harness"))]
pub mod fault_harness;

/// The development Blockchain the node tests share.
#[cfg(test)]
mod chain_fixture_tests;

/// The node interface methods against the real client.
#[cfg(test)]
mod rpc_client_tests;

/// The platform reading surface against the real client.
#[cfg(test)]
mod platform_rpc_client_tests;

/// The import queue and the proposer factory against the real client.
#[cfg(test)]
mod consensus_client_tests;

/// The block authoring tracker against the real client.
#[cfg(test)]
mod block_tracker_client_tests;

/// The node subcommands through the shared entry point.
#[cfg(test)]
mod command_tests;

/// The partial and the full service on real chains.
#[cfg(test)]
mod service_tests;
