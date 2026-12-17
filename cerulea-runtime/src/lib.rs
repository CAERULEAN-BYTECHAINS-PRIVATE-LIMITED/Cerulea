// This attribute ensures that the runtime is compiled without the standard library (`no_std`)
// when the `std` feature is not enabled. This is required for Substrate runtimes to run in a
// WebAssembly (Wasm) environment.
#![cfg_attr(not(feature = "std"), no_std)]
// The runtime now composes sixteen platform modules beside the engine
// modules. The macro that builds the runtime needs a deeper expansion
// budget than the default to cover them.
#![recursion_limit = "512"]

// Include the Wasm binary generated during the build process when the `std` feature is enabled.
// This binary is used for native execution of the runtime.
#[cfg(feature = "std")]
include!(concat!(env!("OUT_DIR"), "/wasm_binary.rs"));

// Declare runtime modules (pallets) and other components.
pub mod apis; // Runtime APIs exposed to the outside world.
#[cfg(feature = "runtime-benchmarks")]
mod benchmarks; // Benchmarking logic for runtime performance.
pub mod configs; // Settings settings for the runtime.

extern crate alloc; // Import the `alloc` crate for heap-allocated data structures in `no_std` environments.
use alloc::vec::Vec; // Import the `Vec` type for dynamic arrays.

use sp_runtime::{
    generic, impl_opaque_keys,
    traits::{BlakeTwo256, ConstU32, IdentifyAccount, Verify},
    MultiAddress, MultiSignature,
};

/// The Cerulea commit key type identifier.
/// Every validator signs a commitment with an ed25519 key held under this
/// identifier.
pub mod cerulea_key_crypto {
    use sp_application_crypto::{app_crypto, ed25519, KeyTypeId};
    /// Key type ID for Cerulea the validator registry consensus keys.
    pub const KEY_TYPE: KeyTypeId = KeyTypeId(*b"cerk");
    app_crypto!(ed25519, KEY_TYPE);
}

/// The Cerulea the validator registry public key type used in SessionKeys and for validator identification.
pub type DcfPublic = cerulea_key_crypto::Public;
#[cfg(feature = "std")]
use sp_version::NativeVersion; // Used for native runtime versioning.
use sp_version::RuntimeVersion; // Defines the runtime version.

pub use cerulea_blueprint::{actions as blueprint_actions, collections as blueprint_collections, types as blueprint_types};
pub use frame_system::Call as SystemCall; // Expose the `frame_system` pallet's call type.
pub use pallet_timestamp::Call as TimestampCall; // Expose the `pallet_timestamp` pallet's call type.
#[cfg(any(feature = "std", test))]
pub use sp_runtime::BuildStorage; // Utility for building storage during tests or native execution.

pub mod genesis_config_presets; // Preset settingss for the genesis block.
pub mod platform_api; // The runtime side of the platform interfaces.

// Test and benchmarking modules
#[cfg(test)]
pub mod mock; // Mock runtime for testing

#[cfg(test)]
pub mod tests; // Runtime integration tests with API unit tests

#[cfg(test)]
pub mod platform_tests; // The platform module wiring and the platform runtime interfaces

#[cfg(test)]
mod platform_api_tests; // The platform runtime interfaces against real runtime state

#[cfg(test)]
mod apis_tests; // The runtime interfaces the node calls, against real runtime state

#[cfg(test)]
mod workflow_tests; // The workflow adapter and the workflow reads, against real runtime state

#[cfg(test)]
mod domain_execution_tests; // Bounded CHN-003/004 domain execution tests against real runtime state

#[cfg(feature = "runtime-benchmarks")]
pub mod benchmark_tests; // Benchmarking tests

/// Opaque types hide the shape of the runtime data structures.
/// External tools read these types to reach the runtime without holding the
/// exact implementation.
pub mod opaque {
    use super::*;
    use sp_runtime::{
        generic,
        traits::{BlakeTwo256, Hash as HashT},
    };

    pub use sp_runtime::OpaqueExtrinsic as UncheckedExtrinsic; // Opaque extrinsic type.

    /// Opaque block header type. This hides the specifics of the header structure.
    pub type Header = generic::Header<BlockNumber, BlakeTwo256>;
    /// Opaque block type. This hides the specifics of the block structure.
    pub type Block = generic::Block<Header, UncheckedExtrinsic>;
    /// Opaque block identifier type. Used to identify blocks.
    pub type BlockId = generic::BlockId<Block>;
    /// Opaque block hash type. Represents the hash of a block.
    pub type Hash = <BlakeTwo256 as HashT>::Output;
}

// Define the session keys used for consensus mechanisms like POS and POI.
impl_opaque_keys! {
    pub struct SessionKeys {
        pub dcf: DcfPublic, // the framework pallet consensus key using ed25519
    }
}

// Define the runtime version. This is critical for ensuring compatibility between the native
// runtime and the Wasm runtime. It also helps tools like Polkadot-JS Apps to interact with the chain.
#[sp_version::runtime_version]
pub const VERSION: RuntimeVersion = RuntimeVersion {
    spec_name: alloc::borrow::Cow::Borrowed("cerulea-runtime"), // Name of the runtime specification.
    impl_name: alloc::borrow::Cow::Borrowed("cerulea-runtime"), // Name of the runtime implementation.
    authoring_version: 1,                                       // Version of the authoring logic.
    spec_version: 102,                // Version of the runtime specification.
    impl_version: 1,                  // Version of the runtime implementation.
    apis: apis::RUNTIME_API_VERSIONS, // Runtime APIs exposed by this runtime.
    transaction_version: 1,           // Version of the transaction format.
    system_version: 1,                // Version of the system logic.
};

mod block_times {
    /// Defines the average expected block time in milliseconds for the framework pallet consensus
    pub const MILLI_SECS_PER_BLOCK: u64 = 6000;

    // The slot duration is the minimum time between blocks
    pub const SLOT_DURATION: u64 = MILLI_SECS_PER_BLOCK;

    /// The least the block timestamp rises from one block to the next, in
    /// milliseconds.
    ///
    /// The author of each block sets its timestamp from its own clock and the
    /// chain lifts it to the parent timestamp plus this period where the
    /// clock reads less. The Authoring Engine gives each rank a window of
    /// 1,500 milliseconds and the network produces about one block a window,
    /// so the period stays well under the real cadence. Chain time then
    /// follows the clocks of the authors. A period above the cadence pushed
    /// every block ahead and chain time ran away from the wall clock.
    pub const MINIMUM_TIMESTAMP_PERIOD: u64 = 500;
}
pub use block_times::*;

// Constants for time measurement in terms of blocks.
pub const MINUTES: BlockNumber = 60_000 / (MILLI_SECS_PER_BLOCK as BlockNumber);
pub const HOURS: BlockNumber = MINUTES * 60;
pub const DAYS: BlockNumber = HOURS * 24;

// Constants for blockchain parameters.
pub const BLOCK_HASH_COUNT: BlockNumber = 2400; // Number of recent blocks to store in the block hash map.

/// The unit of account the runtime reckons in. One unit carries 10^12
/// subunits.
///
/// Cerulea operates with no token. Nothing is issued, held, traded or paid
/// here. The figure is the internal balance unit the framework crates ask for.
pub const ACCOUNTING_UNIT: Balance = 1_000_000_000_000;

// Define the native runtime version for native execution.
#[cfg(feature = "std")]
pub fn native_version() -> NativeVersion {
    NativeVersion {
        runtime_version: VERSION,
        can_author_with: Default::default(),
    }
}

// Type aliases for commonly used types in the runtime.
pub type Signature = MultiSignature; // Signature type for transactions.
pub type AccountId = <<Signature as Verify>::Signer as IdentifyAccount>::AccountId; // Account identifier.
pub type Balance = u128; // Balance type.
pub type Nonce = u32; // Nonce type for transactions.
pub type Hash = sp_core::H256; // Hash type.
pub type BlockNumber = u32; // Block number type.
pub type Address = MultiAddress<AccountId, ()>; // Address type for accounts.
pub type Header = generic::Header<BlockNumber, BlakeTwo256>; // Block header type.
pub type Block = generic::Block<Header, UncheckedExtrinsic>; // Block type.
pub type SignedBlock = generic::SignedBlock<Block>; // Signed block type.
pub type BlockId = generic::BlockId<Block>; // Block identifier type.

// Define the transaction extensions used in the runtime.
pub type TxExtension = (
    frame_system::CheckNonZeroSender<Runtime>,
    frame_system::CheckSpecVersion<Runtime>,
    frame_system::CheckTxVersion<Runtime>,
    frame_system::CheckGenesis<Runtime>,
    frame_system::CheckEra<Runtime>,
    frame_system::CheckNonce<Runtime>,
    frame_system::CheckWeight<Runtime>,
    pallet_transaction_payment::ChargeTransactionPayment<Runtime>,
    frame_metadata_hash_extension::CheckMetadataHash<Runtime>,
    frame_system::WeightReclaim<Runtime>,
);

// Define the unchecked extrinsic type for the runtime.
pub type UncheckedExtrinsic =
    generic::UncheckedExtrinsic<Address, RuntimeCall, Signature, TxExtension>;

// Define the payload being signed in transactions.
pub type SignedPayload = generic::SignedPayload<RuntimeCall, TxExtension>;

#[allow(unused_parens)]
type Migrations = ();

// Define the executive type, which handles dispatching calls to the appropriate pallets.
pub type Executive = frame_executive::Executive<
    Runtime,
    Block,
    frame_system::ChainContext<Runtime>,
    Runtime,
    AllPalletsWithSystem,
    Migrations,
>;

// Define the runtime by composing the FRAME pallets.
#[frame_support::runtime]
mod runtime {
    #[runtime::runtime]
    #[runtime::derive(
        RuntimeCall,
        RuntimeEvent,
        RuntimeError,
        RuntimeOrigin,
        RuntimeFreezeReason,
        RuntimeHoldReason,
        RuntimeSlashReason,
        RuntimeLockId,
        RuntimeTask,
        RuntimeViewFunction
    )]
    pub struct Runtime;

    #[runtime::pallet_index(0)]
    pub type System = frame_system;

    #[runtime::pallet_index(1)]
    pub type Timestamp = pallet_timestamp;

    #[runtime::pallet_index(3)]
    pub type TransactionPayment = pallet_transaction_payment;

    #[runtime::pallet_index(8)]
    pub type Dcf = pallet_cerulea_dcf::Pallet<Runtime>;

    // The validator registry pallet. The Admission Engine lives here.
    #[runtime::pallet_index(10)]
    pub type Registry = pallet_cerulea_registry::Pallet<Runtime>;

    #[runtime::pallet_index(11)]
    pub type Schema = pallet_cerulea_schema::Pallet<Runtime>;

    #[runtime::pallet_index(12)]
    pub type State = pallet_cerulea_state::Pallet<Runtime>;

    #[runtime::pallet_index(13)]
    pub type Collections = pallet_cerulea_collections::Pallet<Runtime>;

    #[runtime::pallet_index(14)]
    pub type Identity = pallet_cerulea_identity::Pallet<Runtime>;

    #[runtime::pallet_index(15)]
    pub type Permission = pallet_cerulea_permission::Pallet<Runtime>;

    #[runtime::pallet_index(16)]
    pub type Logic = pallet_cerulea_logic::Pallet<Runtime>;

    #[runtime::pallet_index(17)]
    pub type Workflow = pallet_cerulea_workflow::Pallet<Runtime>;

    #[runtime::pallet_index(18)]
    pub type Rules = pallet_cerulea_rules::Pallet<Runtime>;

    #[runtime::pallet_index(19)]
    pub type Governance = pallet_cerulea_governance::Pallet<Runtime>;

    #[runtime::pallet_index(20)]
    pub type Evolution = pallet_cerulea_evolution::Pallet<Runtime>;

    #[runtime::pallet_index(21)]
    pub type Bridge = pallet_cerulea_bridge::Pallet<Runtime>;

    #[runtime::pallet_index(22)]
    pub type Oracle = pallet_cerulea_oracle::Pallet<Runtime>;

    #[runtime::pallet_index(24)]
    pub type Tier = pallet_cerulea_tier::Pallet<Runtime>;

    #[runtime::pallet_index(23)]
    pub type Relayer = pallet_cerulea_relayer::Pallet<Runtime>;

    #[runtime::pallet_index(26)]
    pub type Operator = pallet_cerulea_operator::Pallet<Runtime>;

    #[runtime::pallet_index(25)]
    pub type Audit = pallet_cerulea_audit::Pallet<Runtime>;

    #[runtime::pallet_index(27)]
    pub type Custody = pallet_cerulea_custody::Pallet<Runtime>;

    #[runtime::pallet_index(28)]
    pub type Contracts = pallet_contracts;
}
use sp_runtime::traits::parameter_types;

parameter_types! {
    // Validator parameters
    pub const MinValidatorScore: u32 = 50;
    pub const MinActiveValidators: u32 = 3;
    pub const MaxValidators: u32 = 100;
    pub const ValidatorScoreDecay: u32 = 10;
    pub const MaxValidatorScore: u64 = 100;

    // Block authorship parameters
    pub const BlockAuthorshipBoost: u64 = 10;
    pub const MissedBlockPenalty: u64 = 5;

    pub const MaxEpochHistory: u32 = 24;

    // Performance thresholds
    pub const MinPerformanceScore: u64 = 30;
    pub const HighPerformanceScore: u64 = 80;
    pub const MinParticipationRate: u32 = 50;
    pub const HighParticipationRate: u32 = 90;
    pub const MaxMissedBlocks: u32 = 10;
    pub const MaxMissedBlocksHigh: u32 = 2;
    pub const HealthyValidatorScore: u64 = 50;
    pub const HealthyParticipationRate: u32 = 80;
    pub const HealthyMissedBlocksMax: u32 = 5;

    // Score calculation thresholds
    pub const ScoreChangeThreshold: u64 = 1000;
    pub const ScoreChangePercentage: u32 = 10;
    pub const ScoreImprovementThreshold: u64 = 1000;
    pub const ScoreImprovementPercentage: u32 = 10;

    // Contribution balance thresholds
    pub const MaxPosContribution: u32 = 90;
    pub const MaxPoiContribution: u32 = 90;
    pub const ImbalanceWarningThreshold: u32 = 85;

    // Block processing intervals
    pub const LeaveRequestCheckInterval: u32 = 10;
    pub const MetricsUpdateInterval: u32 = 10;
    pub const ScoreRefreshInterval: u32 = 50;
    pub const DetailedLoggingInterval: u32 = 100;
    pub const ImbalanceCheckInterval: u32 = 500;

    // Validator set limits
    pub const TopValidatorsDisplayCount: u32 = 5;
    pub const HealthCheckSampleSize: u32 = 5;

    // Percentage constants
    pub const FullPercentage: u32 = 100;
    pub const HighPerformancePercentage: u32 = 80;
    pub const TopPerformerPercentage: u32 = 20;

    // Misbehavior reporting
    pub const MaxEvidenceLength: u32 = 1000;
    pub const MisbehaviorSlashThreshold: u32 = 3;
}

// Runtime parameters

parameter_types! {
    pub const FinalityThreshold: sp_runtime::Perbill = sp_runtime::Perbill::from_percent(67);
    pub const FinalityCheckpointInterval: u32 = 10;
    pub const VoteRetentionRounds: u32 = 20;
}

/// The penalty for two votes one validator signed in one round.
///
/// The Standing Engine returns the standing of the validator to zero, records
/// the reset and removes the seat.
pub struct StandingEnginePenalty;

impl pallet_cerulea_registry::VoteEquivocationPenalty<AccountId> for StandingEnginePenalty {
    fn penalise(validator: &AccountId) -> u32 {
        pallet_cerulea_dcf::Pallet::<Runtime>::penalise_vote_equivocation(validator)
    }
}

pub struct StandingEngineProvider;

impl pallet_cerulea_registry::StandingScoreProvider<AccountId> for StandingEngineProvider {
    fn standing_share(validator: &AccountId) -> Option<sp_runtime::Perbill> {
        pallet_cerulea_dcf::Pallet::<Runtime>::standing_share_opt(validator)
    }
}

pub struct DcfDomainAssuranceProvider;

impl pallet_cerulea_registry::DomainAssuranceProvider for DcfDomainAssuranceProvider {
    fn domain_threshold(classes: &[u8], total_weight: u128) -> Option<u128> {
        let tx_classes: Vec<pallet_cerulea_dcf::engines::assurance::TransactionClass> = classes
            .iter()
            .map(|c| match c {
                0 => pallet_cerulea_dcf::engines::assurance::TransactionClass::Routine,
                1 => pallet_cerulea_dcf::engines::assurance::TransactionClass::Financial,
                2 => pallet_cerulea_dcf::engines::assurance::TransactionClass::Structural,
                _ => pallet_cerulea_dcf::engines::assurance::TransactionClass::Constitutional,
            })
            .collect();
        pallet_cerulea_dcf::Pallet::<Runtime>::domain_assurance(tx_classes, total_weight)
            .ok()
            .map(|d| d.required_weight)
    }
}

impl pallet_cerulea_registry::Config for Runtime {
    type RuntimeEvent = RuntimeEvent;
    type Balance = Balance;
    type LeaveCooldown = ConstU32<1000>;
    type MinValidatorScore = MinValidatorScore;
    type VotePenalty = StandingEnginePenalty;
    type StandingProvider = StandingEngineProvider;
    type EpochLength = ConstU32<100>;
    type DomainAssurance = DcfDomainAssuranceProvider;
    type Signature = Signature;
    type Signer = <Signature as Verify>::Signer;
    type FinalityThreshold = FinalityThreshold;
    type FinalityCheckpointInterval = FinalityCheckpointInterval;
    type VoteRetentionRounds = VoteRetentionRounds;
    type MaxValidators = ConstU32<100>;
    type MaxInactiveEpochs = ConstU32<5>;
    type UnderperformanceCheckInterval = ConstU32<50>;
    type MaxValidatorHistorySize = ConstU32<100>;
    type MaxValidatorNameSize = ConstU32<32>;
}
