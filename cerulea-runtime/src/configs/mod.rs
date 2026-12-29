// This file is part of the Cerulea Runtime.
// It defines settings settings for the runtime, including consensus parameters,
// block weights, and other system-wide constants.

// === Imports ===
// Core Substrate and FRAME support crates
use frame_support::{
    derive_impl, parameter_types,
    traits::{
        ConstU128, ConstU32, ConstU64, ConstU8, Currency, ExistenceRequirement, Imbalance,
        ReservableCurrency, SignedImbalance, WithdrawReasons,
    },
    weights::{
        constants::{RocksDbWeight, WEIGHT_REF_TIME_PER_SECOND},
        IdentityFee, Weight,
    },
};
use frame_system::limits::{BlockLength, BlockWeights};
use pallet_transaction_payment::{ConstFeeMultiplier, Multiplier, OnChargeTransaction};
use sp_runtime::{traits::One, DispatchError, DispatchResult, Perbill};
use sp_version::RuntimeVersion;

// Local runtime modules and type aliases
use super::{
    AccountId, Balance, Block, BlockNumber, Hash, Nonce, PalletInfo, Runtime, RuntimeCall,
    RuntimeEvent, RuntimeOrigin, RuntimeTask, VERSION,
};

use crate::{
    DetailedLoggingInterval,
    // Percentage constants
    FullPercentage,
    HealthCheckSampleSize,
    HealthyMissedBlocksMax,
    HealthyParticipationRate,
    HealthyValidatorScore,
    HighParticipationRate,
    HighPerformancePercentage,
    HighPerformanceScore,
    ImbalanceCheckInterval,
    ImbalanceWarningThreshold,
    // Block processing intervals
    LeaveRequestCheckInterval,
    // Misbehavior reporting
    MaxEvidenceLength,
    MaxMissedBlocks,
    MaxMissedBlocksHigh,
    MaxValidatorScore,
    MetricsUpdateInterval,
    MinActiveValidators,
    MinParticipationRate,
    // Performance thresholds
    MinPerformanceScore,
    MinValidatorScore,
    MisbehaviorSlashThreshold,
    ScoreChangePercentage,
    // Score calculation thresholds
    ScoreChangeThreshold,
    ScoreImprovementPercentage,
    ScoreImprovementThreshold,
    ScoreRefreshInterval,
    TopPerformerPercentage,
    // Validator set limits
    TopValidatorsDisplayCount,
};

// === Constants ===
const NORMAL_DISPATCH_RATIO: Perbill = Perbill::from_percent(75);

/// The bytes one block carries.
const BLOCK_LENGTH_BYTES: u32 = 5 * 1024 * 1024;

// The extrinsic body path of the shared bound table equals the normal share of
// the block length. The transaction pool check reads the block length, so one
// extrinsic body longer than the path bound fails validation before dispatch.
const _: () = assert!(
    (BLOCK_LENGTH_BYTES as usize) * 75 / 100
        == cerulea_primitives::bounds::MessagePath::ExtrinsicBody.max_bytes()
);

// === Global Runtime Parameters ===
parameter_types! {
    pub const BlockHashCount: BlockNumber = 2400;
    pub const Version: RuntimeVersion = VERSION;

    // Max compute time per block: 2s of compute for a 6s block.
    pub RuntimeBlockWeights: BlockWeights = BlockWeights::with_sensible_defaults(
        Weight::from_parts(2u64 * WEIGHT_REF_TIME_PER_SECOND, u64::MAX),
        NORMAL_DISPATCH_RATIO,
    );

    // Max block size: 5MB with 75% for normal transactions.
    pub RuntimeBlockLength: BlockLength = BlockLength::max_with_normal_ratio(BLOCK_LENGTH_BYTES, NORMAL_DISPATCH_RATIO);

    // Substrate address prefix.
    pub const SS58Prefix: u8 = 42;

    pub const MaxValidators: u32 = 100;
    // The legacy stake and inference split the framework pallet still reads on
    // its retired scoring path. The Trust Score composition in the Standing
    // Engine carries the live weighting. These two values reach no live path.
    pub const RetiredStakeSplit: u64 = 6000;
    pub const RetiredInferenceSplit: u64 = 4000;
    pub const ValidatorScoreDecay: u32 = 5;  // 5% score decay per inactive epoch
}

// === FRAME System Settings ===
#[derive_impl(frame_system::config_preludes::SolochainDefaultConfig)]
impl frame_system::Config for Runtime {
    type Block = Block;
    type BlockWeights = RuntimeBlockWeights;
    type BlockLength = RuntimeBlockLength;
    type AccountId = AccountId;
    type Nonce = Nonce;
    type Hash = Hash;
    type BlockHashCount = BlockHashCount;
    type DbWeight = RocksDbWeight;
    type Version = Version;
    type AccountData = ();
    type SS58Prefix = SS58Prefix;
    type MaxConsumers = ConstU32<16>;
}

// === Timestamping Settings ===
impl pallet_timestamp::Config for Runtime {
    type Moment = u64;
    type OnTimestampSet = ();
    // The timestamp follows the clocks of the authors. The period sits under
    // the real block cadence, so chain time stays at wall time.
    type MinimumPeriod = ConstU64<{ crate::MINIMUM_TIMESTAMP_PERIOD }>;
    type WeightInfo = ();
}

/// Zero-balance currency adapter used after removing `pallet_balances` from the runtime.
pub struct NoopCurrency;

/// Zero-value imbalance for [`NoopCurrency`].
#[derive(Default)]
pub struct NoopImbalance;

impl frame_support::traits::TryDrop for NoopImbalance {
    fn try_drop(self) -> Result<(), Self> {
        Ok(())
    }
}

impl frame_support::traits::tokens::imbalance::TryMerge for NoopImbalance {
    fn try_merge(self, _other: Self) -> Result<Self, (Self, Self)> {
        Ok(NoopImbalance)
    }
}

impl Imbalance<Balance> for NoopImbalance {
    type Opposite = NoopImbalance;
    fn zero() -> Self {
        NoopImbalance
    }
    fn drop_zero(self) -> Result<(), Self> {
        Ok(())
    }
    fn split(self, _amount: Balance) -> (Self, Self) {
        (NoopImbalance, NoopImbalance)
    }
    fn merge(self, _other: Self) -> Self {
        NoopImbalance
    }
    fn subsume(&mut self, _other: Self) {}
    fn offset(self, _other: Self::Opposite) -> frame_support::traits::SameOrOther<Self, Self::Opposite> {
        frame_support::traits::SameOrOther::None
    }
    fn peek(&self) -> Balance {
        0
    }
    fn extract(&mut self, _amount: Balance) -> Self {
        NoopImbalance
    }
}

impl Currency<AccountId> for NoopCurrency {
    type Balance = Balance;
    type PositiveImbalance = NoopImbalance;
    type NegativeImbalance = NoopImbalance;

    fn total_balance(_who: &AccountId) -> Self::Balance {
        0
    }
    fn can_slash(_who: &AccountId, _value: Self::Balance) -> bool {
        true
    }
    fn total_issuance() -> Self::Balance {
        0
    }
    fn minimum_balance() -> Self::Balance {
        0
    }
    fn burn(_amount: Self::Balance) -> Self::PositiveImbalance {
        NoopImbalance
    }
    fn issue(_amount: Self::Balance) -> Self::NegativeImbalance {
        NoopImbalance
    }
    fn free_balance(_who: &AccountId) -> Self::Balance {
        0
    }
    fn ensure_can_withdraw(
        _who: &AccountId,
        _amount: Self::Balance,
        _reasons: WithdrawReasons,
        _new_balance: Self::Balance,
    ) -> DispatchResult {
        Ok(())
    }
    fn transfer(
        _source: &AccountId,
        _dest: &AccountId,
        _value: Self::Balance,
        _existence_requirement: ExistenceRequirement,
    ) -> DispatchResult {
        Ok(())
    }
    fn slash(_who: &AccountId, _value: Self::Balance) -> (Self::NegativeImbalance, Self::Balance) {
        (NoopImbalance, 0)
    }
    fn deposit_into_existing(
        _who: &AccountId,
        _value: Self::Balance,
    ) -> Result<Self::PositiveImbalance, DispatchError> {
        Ok(NoopImbalance)
    }
    fn deposit_creating(_who: &AccountId, _value: Self::Balance) -> Self::PositiveImbalance {
        NoopImbalance
    }
    fn withdraw(
        _who: &AccountId,
        _value: Self::Balance,
        _reasons: WithdrawReasons,
        _liveness: ExistenceRequirement,
    ) -> Result<Self::NegativeImbalance, DispatchError> {
        Ok(NoopImbalance)
    }
    fn make_free_balance_be(
        _who: &AccountId,
        _balance: Self::Balance,
    ) -> SignedImbalance<Self::Balance, Self::PositiveImbalance> {
        SignedImbalance::Positive(NoopImbalance)
    }
}

impl frame_support::traits::fungible::Inspect<AccountId> for NoopCurrency {
    type Balance = Balance;
    fn total_issuance() -> Self::Balance {
        0
    }
    fn minimum_balance() -> Self::Balance {
        0
    }
    fn total_balance(_who: &AccountId) -> Self::Balance {
        0
    }
    fn balance(_who: &AccountId) -> Self::Balance {
        0
    }
    fn reducible_balance(
        _who: &AccountId,
        _preservation: frame_support::traits::tokens::Preservation,
        _force: frame_support::traits::tokens::Fortitude,
    ) -> Self::Balance {
        0
    }
    fn can_deposit(
        _who: &AccountId,
        _amount: Self::Balance,
        _provenance: frame_support::traits::tokens::Provenance,
    ) -> frame_support::traits::tokens::DepositConsequence {
        frame_support::traits::tokens::DepositConsequence::Success
    }
    fn can_withdraw(
        _who: &AccountId,
        _amount: Self::Balance,
    ) -> frame_support::traits::tokens::WithdrawConsequence<Self::Balance> {
        frame_support::traits::tokens::WithdrawConsequence::Success
    }
}

impl frame_support::traits::fungible::Unbalanced<AccountId> for NoopCurrency {
    fn handle_dust(_dust: frame_support::traits::fungible::Dust<AccountId, Self>) {}
    fn write_balance(
        _who: &AccountId,
        _amount: Self::Balance,
    ) -> Result<Option<Self::Balance>, DispatchError> {
        Ok(None)
    }
    fn set_total_issuance(_amount: Self::Balance) {}
}

impl frame_support::traits::fungible::Mutate<AccountId> for NoopCurrency {}

impl frame_support::traits::fungible::InspectHold<AccountId> for NoopCurrency {
    type Reason = super::RuntimeHoldReason;
    fn total_balance_on_hold(_who: &AccountId) -> Self::Balance {
        0
    }
    fn balance_on_hold(_reason: &Self::Reason, _who: &AccountId) -> Self::Balance {
        0
    }
}

impl frame_support::traits::fungible::UnbalancedHold<AccountId> for NoopCurrency {
    fn set_balance_on_hold(
        _reason: &Self::Reason,
        _who: &AccountId,
        _amount: Self::Balance,
    ) -> DispatchResult {
        Ok(())
    }
}

impl frame_support::traits::fungible::MutateHold<AccountId> for NoopCurrency {}

impl ReservableCurrency<AccountId> for NoopCurrency {
    fn can_reserve(_who: &AccountId, _value: Self::Balance) -> bool {
        true
    }
    fn slash_reserved(
        _who: &AccountId,
        _value: Self::Balance,
    ) -> (Self::NegativeImbalance, Self::Balance) {
        (NoopImbalance, 0)
    }
    fn reserved_balance(_who: &AccountId) -> Self::Balance {
        0
    }
    fn reserve(_who: &AccountId, _value: Self::Balance) -> DispatchResult {
        Ok(())
    }
    fn unreserve(_who: &AccountId, _value: Self::Balance) -> Self::Balance {
        0
    }
    fn repatriate_reserved(
        _slashed: &AccountId,
        _beneficiary: &AccountId,
        _value: Self::Balance,
        _status: frame_support::traits::BalanceStatus,
    ) -> Result<Self::Balance, DispatchError> {
        Ok(0)
    }
}

/// Fee-less transaction charge handler used after removing `pallet_balances`.
pub struct NoopChargeTransaction;

impl OnChargeTransaction<Runtime> for NoopChargeTransaction {
    type Balance = Balance;
    type LiquidityInfo = ();

    fn withdraw_fee(
        _who: &AccountId,
        _call: &RuntimeCall,
        _dispatch_info: &sp_runtime::traits::DispatchInfoOf<RuntimeCall>,
        _fee: Self::Balance,
        _tip: Self::Balance,
    ) -> Result<Self::LiquidityInfo, sp_runtime::transaction_validity::TransactionValidityError> {
        Ok(())
    }

    fn can_withdraw_fee(
        _who: &AccountId,
        _call: &RuntimeCall,
        _dispatch_info: &sp_runtime::traits::DispatchInfoOf<RuntimeCall>,
        _fee: Self::Balance,
        _tip: Self::Balance,
    ) -> Result<(), sp_runtime::transaction_validity::TransactionValidityError> {
        Ok(())
    }

    fn correct_and_deposit_fee(
        _who: &AccountId,
        _dispatch_info: &sp_runtime::traits::DispatchInfoOf<RuntimeCall>,
        _post_info: &sp_runtime::traits::PostDispatchInfoOf<RuntimeCall>,
        _corrected_fee: Self::Balance,
        _tip: Self::Balance,
        _already_withdrawn: Self::LiquidityInfo,
    ) -> Result<(), sp_runtime::transaction_validity::TransactionValidityError> {
        Ok(())
    }

    #[cfg(feature = "runtime-benchmarks")]
    fn endow_account(_who: &AccountId, _amount: Self::Balance) {}

    #[cfg(feature = "runtime-benchmarks")]
    fn minimum_balance() -> Self::Balance {
        0
    }
}

// === Transaction Payment Settings ===
parameter_types! {
    pub FeeMultiplier: Multiplier = Multiplier::one();
}

impl pallet_transaction_payment::Config for Runtime {
    type RuntimeEvent = RuntimeEvent;
    type OnChargeTransaction = NoopChargeTransaction;
    type OperationalFeeMultiplier = ConstU8<5>;
    type WeightToFee = IdentityFee<Balance>;
    type LengthToFee = IdentityFee<Balance>;
    type FeeMultiplierUpdate = ConstFeeMultiplier<FeeMultiplier>;
    type WeightInfo = pallet_transaction_payment::weights::SubstrateWeight<Runtime>;
}

// Legacy POI and POS pallet configs removed in favor of DCF Standing & Admission Engines.

pub struct RuntimeCustodyHistory;
impl pallet_cerulea_dcf::traits::CustodyHistoryProvider<AccountId> for RuntimeCustodyHistory {
    fn custody_counts(who: &AccountId) -> (u32, u32) {
        let rec = pallet_cerulea_custody::CustodyRecords::<Runtime>::get(who);
        (rec.settled(), rec.missed)
    }
}

// === Cerulea the framework pallet Pallet Settings ===
impl pallet_cerulea_dcf::Config for Runtime {
    type RuntimeEvent = RuntimeEvent;
    type CustodyHistory = RuntimeCustodyHistory;
    type Balance = Balance;
    type MaxValidators = MaxValidators;
    type MinActiveValidators = MinActiveValidators;
    type MinStake = ConstU128<0>;
    type ValidatorReward = ConstU128<0>;
    type LeaveCooldown = ConstU32<1000>;
    type SlashPercent = ConstU32<0>;
    type ValidatorScoreDecay = ValidatorScoreDecay;
    type MinValidatorScore = MinValidatorScore;
    type HighPerformanceScore = HighPerformanceScore;
    type TopPerformerPercentage = TopPerformerPercentage;
    type PercentagePrecision = ConstU32<10000>;
    type MaxValidatorScore = MaxValidatorScore;
    type InferenceBoostLow = ConstU64<2>;
    type InferenceBoostMedium = ConstU64<5>;
    type InferenceBoostHigh = ConstU64<10>;
    type RewardBoostDivisor = ConstU64<1000>;

    // Epoch history and scoring weights
    type MaxEpochHistory = ConstU32<24>;

    // Score decay and activity parameters
    type MaxInactiveEpochs = ConstU32<5>;
    type ScoreDecayInterval = ConstU32<10>; // every 10 blocks
    type ParticipationUpdateInterval = ConstU32<100>; // every 100 blocks
    type UnderperformanceCheckInterval = ConstU32<50>; // every 50 blocks
    type ValidatorProposalInterval = ConstU32<200>; // every 200 blocks
    type HealthMetricsInterval = ConstU32<1000>; // every 1000 blocks
    type EpochLength = ConstU32<100>; // 100 blocks per epoch

    // The governance range of the epoch length: 50 blocks to one day at six
    // second blocks.
    type MinEpochLength = ConstU32<50>;
    type MaxEpochLength = ConstU32<14_400>;

    // Block authorship rewards and penalties
    type BlockAuthorshipBoost = ConstU64<10>;
    type MissedBlockPenalty = ConstU64<5>;

    // Validator metadata limits
    type MaxValidatorNameLength = ConstU32<32>;
    type MaxValidatorWebsiteLength = ConstU32<64>;
    type MaxValidatorContactLength = ConstU32<64>;
    type MaxValidatorDescriptionLength = ConstU32<128>;
    type MaxValidatorLocationLength = ConstU32<32>;
    type MaxPerformanceHistoryLength = ConstU32<100>;
    type MaxValidatorHistoryLength = ConstU32<10>;
    type MaxCommissionRate = ConstU32<10000>; // 100.00%

    // Off-chain worker settings
    type OffchainWorkerTimeout = ConstU64<30000>; // 30 seconds
    type EstimatedBlockTime = ConstU64<6000>; // 6 seconds

    // Performance thresholds (DCF-specific ones; HighPerformanceScore and TopPerformerPercentage inherited from pos)
    type MinPerformanceScore = MinPerformanceScore;
    type MinParticipationRate = MinParticipationRate;
    type HighParticipationRate = HighParticipationRate;
    type MaxMissedBlocks = MaxMissedBlocks;
    type MaxMissedBlocksHigh = MaxMissedBlocksHigh;
    type HealthyValidatorScore = HealthyValidatorScore;
    type HealthyParticipationRate = HealthyParticipationRate;
    type HealthyMissedBlocksMax = HealthyMissedBlocksMax;

    // Score calculation thresholds
    type ScoreChangeThreshold = ScoreChangeThreshold;
    type ScoreChangePercentage = ScoreChangePercentage;
    type ScoreImprovementThreshold = ScoreImprovementThreshold;
    type ScoreImprovementPercentage = ScoreImprovementPercentage;

    // Contribution balance thresholds
    type ImbalanceWarningThreshold = ImbalanceWarningThreshold;

    // Block processing intervals
    type LeaveRequestCheckInterval = LeaveRequestCheckInterval;
    type MetricsUpdateInterval = MetricsUpdateInterval;
    type ScoreRefreshInterval = ScoreRefreshInterval;
    type DetailedLoggingInterval = DetailedLoggingInterval;
    type ImbalanceCheckInterval = ImbalanceCheckInterval;

    // Validator set limits
    type TopValidatorsDisplayCount = TopValidatorsDisplayCount;
    type HealthCheckSampleSize = HealthCheckSampleSize;

    // Percentage constants (TopPerformerPercentage is inherited from pos::Config)
    type FullPercentage = FullPercentage;
    type HighPerformancePercentage = HighPerformancePercentage;

    // Reward distribution percentages
    type BaseRewardPercentage = ConstU32<60>; // 60% of rewards go to base pool
    type PerformanceRewardPercentage = ConstU32<25>; // 25% for high performers
    type TopPerformerRewardPercentage = ConstU32<15>; // 15% for top performers

    // Misbehavior reporting settings
    type MaxEvidenceLength = MaxEvidenceLength;
    type MisbehaviorSlashThreshold = MisbehaviorSlashThreshold;

    type WeightInfo = pallet_cerulea_dcf::weights::SubstrateWeight<Runtime>;

    // Constants for hardcoded values
    type MaxValidatorHistorySize = ConstU32<10>;
    type MaxValidatorNameSize = ConstU32<32>;
    type MaxRuntimeApiBoundedVecSize = ConstU32<100>;
    type MaxProposalActionBoundedVecSize = ConstU32<100>;
    type AuthorNotActiveErrorCode = ConstU8<1>;
    type AuthorMismatchErrorCode = ConstU8<2>;

    // Trust score calculation weights
    type TrustScoreUptimeWeight = ConstU64<4000>; // 40% weight for uptime
    type TrustScoreInferenceWeight = ConstU64<4000>; // 40% weight for inference success
    type TrustScoreSlashingWeight = ConstU64<2000>; // 20% weight for slashing penalty
    type MaxTrustScore = ConstU64<10000>; // Maximum trust score (100.00%)

    // Trust score bounds and stability parameters
    type MinTrustScore = ConstU64<1000>; // Minimum trust score (10.00%)
    type MaxTrustScoreGrowthRate = ConstU32<500>; // Maximum 5% growth per epoch
    type MaxTrustScoreDecayRate = ConstU32<200>; // Maximum 2% decay per epoch
    type TrustScoreStabilityFactor = ConstU32<8000>; // 80% stability factor

    // the validator registry WeightFreezer Integration
    type WeightFreezer = pallet_cerulea_registry::Pallet<Runtime>;

    // Validator Registry
    type ValidatorRegistry = pallet_cerulea_registry::Pallet<Runtime>;
}

// === The Cerulea schema module ===
// The schema module holds the registered types and collections of every
// deployment. The record store hook stays empty until the state module
// joins the runtime.
impl pallet_cerulea_schema::Config for Runtime {
    type RuntimeEvent = RuntimeEvent;
    type WeightInfo = pallet_cerulea_schema::weights::CeruleaWeight<Runtime>;
    type Records = crate::State;
    type MaxTypesPerDeployment = ConstU32<512>;
    type MaxCollectionsPerDeployment = ConstU32<512>;
    type MaxDefinitionBytes = ConstU32<262144>;
    type MaxMigrationBytes = ConstU32<262144>;
    type MaxVersionsPerCollection = ConstU32<256>;
    type MigrationStepLimit = ConstU64<1000000>;
}

// === Cerulea Custody Engine ===
// The Custody Engine verifies continuously that every validator holds the
// complete history and serves that history on demand.

/// The validator set the Custody Engine draws its challenges against.
///
/// Every node reads the same active set from the stake pallet, so every node
/// derives the same challenge.
pub struct CustodyCandidates;

impl pallet_cerulea_custody::CustodyValidators<AccountId> for CustodyCandidates {
    fn custody_candidates() -> sp_runtime::Vec<AccountId> {
        pallet_cerulea_registry::Pallet::<Runtime>::active_validators().to_vec()
    }
}

impl pallet_cerulea_custody::Config for Runtime {
    type RuntimeEvent = RuntimeEvent;
    type Validators = CustodyCandidates;
    // The framework pallet holds the Trust Score, so the custody share lands
    // there.
    type Standing = pallet_cerulea_dcf::Pallet<Runtime>;
    // A challenge every ten blocks keeps the sampling steady while the message
    // volume stays low.
    type ChallengeInterval = ConstU32<10>;
    // Three blocks close faster than a network fetch and a proof rebuild
    // complete.
    type DeadlineBlocks = ConstU32<3>;
    type MaxRecordsPerBlock = ConstU32<1024>;
    type MaxOpenChallenges = ConstU32<64>;
}

/// Safe wrapper around `pallet_timestamp::Pallet<Runtime>` that returns
/// `Duration::ZERO` silently at genesis (`Now == 0`) instead of emitting
/// Substrate's `ERROR runtime::timestamp: ... invalid value returned: 0` log
/// during genesis build and node startup telemetry.
pub struct CeruleaTime;
impl frame_support::traits::UnixTime for CeruleaTime {
    fn now() -> core::time::Duration {
        let now_ms = crate::Timestamp::get();
        if now_ms == 0 {
            core::time::Duration::ZERO
        } else {
            core::time::Duration::from_millis(now_ms)
        }
    }
}

// === The Cerulea state module ===
// The state module is the universal typed store. Every write resolves
// permission, validates against the registered schema, writes the record
// and maintains every declared index. The permission module joins the
// runtime later, so the resolver refuses every request until it does.
impl pallet_cerulea_state::Config for Runtime {
    type RuntimeEvent = RuntimeEvent;
    type WeightInfo = pallet_cerulea_state::weights::CeruleaWeight<Runtime>;
    type Schema = crate::Schema;
    type Permissions = crate::Permission;
    type Time = CeruleaTime;
    type Privacy = RuntimeRecordPrivacy;
    type MaxRecordSize = ConstU32<65536>;
    type MaxRangeRead = ConstU32<1024>;
    type MaxRecordsPerCollection = ConstU32<1048576>;
    type MaxIndexEntries = ConstU32<4096>;
    type MaxIndexesPerCollection = ConstU32<16>;
    type MaxBucketEntries = ConstU32<256>;
    type MaxVersionHistory = ConstU32<32>;
    type MaxWatchedCollections = ConstU32<512>;
    type MaxRetentionScan = ConstU32<64>;
    type Custody = crate::Custody;
}

// === The Cerulea collections module ===
// The collections module holds the privacy class of every collection. A
// class change rewrites every record into the new form in pages and
// rotates the content key.
impl pallet_cerulea_collections::Config for Runtime {
    type RuntimeEvent = RuntimeEvent;
    type WeightInfo = pallet_cerulea_collections::weights::CeruleaWeight<Runtime>;
    type Schema = crate::Schema;
    type Records = crate::State;
    type Manager = RuntimeDeploymentManager;
    type FieldPolicy = RuntimeFieldEncryptionPolicy;
    type MaxRecordsPerPage = ConstU32<64>;
    type MaxKeyHolders = ConstU32<64>;
    type MaxWrappedKeyBytes = ConstU32<128>;
    type MaxPayloadBytes = ConstU32<65536>;
    type KeyHistoryDepth = ConstU32<2>;
}

// === The Cerulea audit module ===
// The audit module holds the typed event log of every deployment. Cerulea
// Explorer, Cerulea Dashboard and every external subscriber read the log.
// Every other platform module writes into the log through the audit trait.
// The log is append only. A correction appends a further entry naming the
// entry it corrects.
impl pallet_cerulea_audit::Config for Runtime {
    type RuntimeEvent = RuntimeEvent;
    type WeightInfo = pallet_cerulea_audit::weights::CeruleaWeight<Runtime>;
    type Time = CeruleaTime;
    type MaxPayloadBytes = ConstU32<16384>;
    type MaxEventDefinitions = ConstU32<1024>;
    type MaxSubscribedEvents = ConstU32<64>;
    type MaxReadBatch = ConstU32<512>;
}

// === The Cerulea identity module ===
pub struct RuntimeDeploymentManager;

/// Resolve a field's key-holder set from the installed content-addressed Blueprint.
pub struct RuntimeFieldEncryptionPolicy;

/// Keep all typed record writes free of private field values, including direct state calls.
pub struct RuntimeRecordPrivacy;

impl pallet_cerulea_state::RecordPrivacy for RuntimeRecordPrivacy {
    fn allows_raw_rewrite(
        deployment: &pallet_cerulea_schema::primitives::DeploymentId,
        collection: &cerulea_blueprint::types::CollectionId,
    ) -> bool {
        pallet_cerulea_logic::Installed::<Runtime>::get(deployment)
            .is_none_or(|blueprint| !blueprint.encrypted_fields.iter()
                .any(|policy| &policy.collection == collection))
    }

    fn allows_record(
        deployment: &pallet_cerulea_schema::primitives::DeploymentId,
        collection: &cerulea_blueprint::types::CollectionId,
        value: &cerulea_blueprint::types::Value,
    ) -> bool {
        let Some(blueprint) = pallet_cerulea_logic::Installed::<Runtime>::get(deployment) else {
            return true;
        };
        let mut policies = blueprint.encrypted_fields.iter().filter(|policy| &policy.collection == collection);
        let Some(first) = policies.next() else { return true };
        if !pallet_cerulea_logic::PrivateWriteContext::<Runtime>::get() { return false; }
        let cerulea_blueprint::types::Value::Record(record) = value else { return false };
        core::iter::once(first).chain(policies).all(|policy| {
            !<crate::Collections as pallet_cerulea_collections::SecureFieldStore>::rotation_pending(
                deployment, collection, &policy.field)
            && matches!(record.field(&policy.field),
                Some(cerulea_blueprint::types::Value::Optional(optional)) if optional.item.is_none())
        })
    }

    fn on_delete(
        deployment: &pallet_cerulea_schema::primitives::DeploymentId,
        collection: &cerulea_blueprint::types::CollectionId,
        key: &pallet_cerulea_schema::primitives::RecordKey,
    ) -> DispatchResult {
        if let Some(blueprint) = pallet_cerulea_logic::Installed::<Runtime>::get(deployment) {
            for policy in blueprint.encrypted_fields.iter().filter(|policy| &policy.collection == collection) {
                if <crate::Collections as pallet_cerulea_collections::SecureFieldStore>::rotation_pending(
                    deployment, collection, &policy.field) {
                    return Err(DispatchError::Other("Private field rotation is pending"));
                }
            }
            for policy in blueprint.encrypted_fields.iter().filter(|policy| &policy.collection == collection) {
                <crate::Collections as pallet_cerulea_collections::SecureFieldStore>::remove(
                    deployment, collection, &policy.field, key,
                )?;
            }
        }
        Ok(())
    }
}

impl pallet_cerulea_collections::FieldEncryptionPolicy for RuntimeFieldEncryptionPolicy {
    fn collection_declared(
        deployment: &pallet_cerulea_schema::primitives::DeploymentId,
        collection: &cerulea_blueprint::types::CollectionId,
    ) -> bool {
        pallet_cerulea_logic::Installed::<Runtime>::get(deployment).is_some_and(|blueprint|
            blueprint.encrypted_fields.iter().any(|policy| &policy.collection == collection)
                || (blueprint.meta.version.schema.minor >= 2
                    && blueprint.collections.iter().any(|entry| &entry.id == collection
                        && matches!(&entry.privacy, cerulea_blueprint::collections::PrivacyClass::Encrypted { .. }))))
    }

    fn declared(
        deployment: &pallet_cerulea_schema::primitives::DeploymentId,
        collection: &cerulea_blueprint::types::CollectionId,
        field: &pallet_cerulea_schema::primitives::BoundedName,
    ) -> bool {
        pallet_cerulea_logic::Installed::<Runtime>::get(deployment).is_some_and(|blueprint|
            blueprint.encrypted_fields.iter().any(|policy| &policy.collection == collection
                && policy.field.as_str().as_bytes() == field.as_slice()))
    }

    fn permits(
        deployment: &pallet_cerulea_schema::primitives::DeploymentId,
        collection: &cerulea_blueprint::types::CollectionId,
        field: &pallet_cerulea_schema::primitives::BoundedName,
        holders: &[pallet_cerulea_schema::primitives::BoundedName],
    ) -> bool {
        let Some(blueprint) = pallet_cerulea_logic::Installed::<Runtime>::get(deployment) else {
            return false;
        };
        blueprint.encrypted_fields.iter().any(|policy| {
            &policy.collection == collection
                && policy.field.as_str().as_bytes() == field.as_slice()
                && policy.key_holders.len() == holders.len()
                && policy.key_holders.iter().all(|role| holders.iter().any(|held|
                    held.as_slice() == role.as_str().as_bytes()))
        })
    }

    fn permits_holder(
        deployment: &pallet_cerulea_schema::primitives::DeploymentId,
        collection: &cerulea_blueprint::types::CollectionId,
        field: &pallet_cerulea_schema::primitives::BoundedName,
        holder: &pallet_cerulea_schema::primitives::BoundedName,
    ) -> bool {
        pallet_cerulea_logic::Installed::<Runtime>::get(deployment).is_some_and(|blueprint|
            blueprint.encrypted_fields.iter().any(|policy| &policy.collection == collection
                && policy.field.as_str().as_bytes() == field.as_slice()
                && policy.key_holders.iter().any(|role| role.as_str().as_bytes() == holder.as_slice())))
    }
}

impl pallet_cerulea_collections::PrivacyManager<AccountId> for RuntimeDeploymentManager {
    fn may_manage(deployment: &pallet_cerulea_schema::primitives::DeploymentId, account: &AccountId) -> bool {
        pallet_cerulea_logic::InstalledBy::<Runtime>::get(deployment).as_ref() == Some(account)
    }
}

impl pallet_cerulea_identity::DeploymentManager<AccountId> for RuntimeDeploymentManager {
    fn may_manage(deployment: &pallet_cerulea_schema::primitives::DeploymentId, account: &AccountId) -> bool {
        pallet_cerulea_logic::InstalledBy::<Runtime>::get(deployment).as_ref() == Some(account)
    }
}

// The identity module holds the accounts, the organisation tree, the role
// definitions, the credential attestations and the delegation chains of
// every deployment.
impl pallet_cerulea_identity::Config for Runtime {
    type RuntimeEvent = RuntimeEvent;
    type Manager = RuntimeDeploymentManager;
    type WeightInfo = pallet_cerulea_identity::weights::CeruleaWeight<Runtime>;
    type Time = CeruleaTime;
    type MaxUnitsPerDeployment = ConstU32<4096>;
    type MaxRolesPerDeployment = ConstU32<1024>;
    type MaxRolesPerAccount = ConstU32<64>;
    type MaxCredentialsPerRole = ConstU32<16>;
    type MaxUnitDepth = ConstU32<16>;
    type MaxTextBytes = ConstU32<256>;
    type MaxCredentialsPerAccount = ConstU32<64>;
    type MaxScopePerDelegation = ConstU32<64>;
    type MaxDelegationsPerAccount = ConstU32<128>;
    type MaxDelegationDepth = ConstU32<8>;
}

// === The Cerulea workflow module ===
// The workflow module drives the long-running processes of a deployment.
// A machine definition comes from the Workflows section of the Blueprint.
// Guards run through the metered expression evaluator of the Blueprint.
// Timers and deadlines enter one schedule held in due order, and the block
// hook runs a bounded count of steps. A failed process runs its
// compensating steps in reverse order, a bounded count per block.
// The permission module resolves every change the module makes to a
// record.
impl pallet_cerulea_workflow::Config for Runtime {
    type RuntimeEvent = RuntimeEvent;
    type WeightInfo = pallet_cerulea_workflow::weights::CeruleaWeight<Runtime>;
    type Schema = crate::Schema;
    type Records = crate::State;
    type Identities = crate::Identity;
    type Permissions = crate::Permission;
    type Guards = pallet_cerulea_workflow::MeteredGuards;
    type Actions = pallet_cerulea_workflow::QueuedActions<Runtime>;
    type Audit = crate::Audit;
    type Time = CeruleaTime;
    type MaxMachineBytes = ConstU32<262144>;
    type MaxMachinesPerDeployment = ConstU32<256>;
    type MaxStepsPerInstance = ConstU32<256>;
    type MaxTimersPerState = ConstU32<16>;
    type MaxScheduledPerBlock = ConstU32<64>;
    type MaxCompensationStepsPerBlock = ConstU32<16>;
    type MaxCompensatingInstances = ConstU32<256>;
    type GuardStepLimit = ConstU64<1000000>;
}

// === The Cerulea rules module ===
// The rules module evaluates the two kinds of condition a Blueprint
// declares. A precondition gates one action and evaluates before the
// action runs. An invariant holds over one collection and evaluates after
// every state change inside the transaction. A failed rule answers with
// the two plain sentences the person wrote beside the rule in the Studio.
impl pallet_cerulea_rules::Config for Runtime {
    type RuntimeEvent = RuntimeEvent;
    type WeightInfo = pallet_cerulea_rules::weights::CeruleaWeight<Runtime>;
    type Records = crate::State;
    type Audit = crate::Audit;
    type Time = CeruleaTime;
    type MaxRuleBytes = ConstU32<65536>;
    type MaxRulesPerDeployment = ConstU32<1024>;
    type MaxRulesPerCollection = ConstU32<64>;
    type RuleStepLimit = ConstU64<1000000>;
}

// === The Cerulea permission module ===
// The permission module holds the capability matrix. Every read and every
// write of the state module passes through resolution here.
impl pallet_cerulea_permission::Config for Runtime {
    type RuntimeEvent = RuntimeEvent;
    type Manager = RuntimeDeploymentManager;
    type WeightInfo = pallet_cerulea_permission::weights::CeruleaWeight<Runtime>;
    type Schema = crate::Schema;
    type Identity = crate::Identity;
    type MaxEntryBytes = ConstU32<65536>;
    type MaxEntriesPerPair = ConstU32<64>;
    type RowStepLimit = ConstU64<100000>;
}

// === The Cerulea governance module ===
// The governance module holds the change process of a deployed system.
// The scope covers a schema change, a permission change, a policy
// amendment, a validator set change and an upgrade approval. Each kind
// carries a class of work, and each class carries a threshold. The
// Governance section of the Blueprint raises a threshold above the floor
// of its class. The electorate is the weighted register the module keeps.
impl pallet_cerulea_governance::Config for Runtime {
    type RuntimeEvent = RuntimeEvent;
    type WeightInfo = pallet_cerulea_governance::weights::CeruleaWeight<Runtime>;
    type Roll = pallet_cerulea_governance::RegisteredElectorate<Runtime>;
    type Audit = crate::Audit;
    type Time = CeruleaTime;
    type MaxPayloadBytes = ConstU32<262144>;
    type MaxAuthorityRoles = ConstU32<64>;
    type MaxVoteSpan = ConstU64<2592000000>;
}

// === The Cerulea logic module ===
// The logic module is the Blueprint interpreter. Every operation is
// metered, deterministic and bounded.
impl pallet_cerulea_logic::Config for Runtime {
    type RuntimeEvent = RuntimeEvent;
    type WeightInfo = pallet_cerulea_logic::weights::CeruleaWeight<Runtime>;
    type Schema = crate::Schema;
    type Records = crate::State;
    type SealedFields = crate::Collections;
    type Permissions = crate::Permission;
    type Identity = crate::Identity;
    type Setup = pallet_cerulea_logic::OnChainSetup<Runtime>;
    type MaxBlueprintBytes = ConstU32<4194304>;
    type MaxPayloadBytes = ConstU32<262144>;
    type StepLimit = ConstU64<2000000>;
    type MaxRowsPerRead = ConstU32<4096>;
    type MaxEffectsPerAction = ConstU32<256>;
    type Workflows = WorkflowTransitions;
}

/// The workflow sink the logic module drives.
///
/// An action effect naming a transition moves one record to another state.
/// The adapter finds the running process of that record, names the
/// transition leading to the target state and asks the workflow module to
/// take it. The workflow module checks the role, the permission and the
/// guard before the record moves.
pub struct WorkflowTransitions;

impl pallet_cerulea_logic::TransitionSink for WorkflowTransitions {
    type AccountId = AccountId;

    fn transition(
        deployment: &pallet_cerulea_schema::primitives::DeploymentId,
        workflow: &cerulea_blueprint::types::WorkflowId,
        collection: &cerulea_blueprint::types::CollectionId,
        key: &pallet_cerulea_schema::primitives::RecordKey,
        to: &cerulea_blueprint::types::StateId,
        actor: &Self::AccountId,
    ) -> frame_support::pallet_prelude::DispatchResult {
        use pallet_cerulea_schema::primitives::name_of;
        let name = name_of(workflow.as_str()).map_err(|_| {
            sp_runtime::DispatchError::Other(
                "The workflow name runs past the limit. Shorten the workflow name in the Blueprint.",
            )
        })?;
        let machine = pallet_cerulea_workflow::Pallet::<Runtime>::machine(deployment, &name)?;
        if machine.collection != *collection {
            return Err(sp_runtime::DispatchError::Other(
                "The workflow drives another collection. Name the workflow that drives this collection.",
            ));
        }

        let mut found: Option<(u64, alloc::string::String)> = None;
        for (id, instance) in
            pallet_cerulea_workflow::Instances::<Runtime>::iter_prefix((*deployment, name.clone()))
        {
            if &instance.record != key {
                continue;
            }
            if instance.status != pallet_cerulea_workflow::InstanceStatus::Running {
                continue;
            }
            let from =
                alloc::string::String::from_utf8_lossy(instance.state.as_slice()).into_owned();
            found = Some((id, from));
            break;
        }
        let (id, from) = found.ok_or(sp_runtime::DispatchError::Other(
            "The record runs no process of that workflow. Start the process before moving the record.",
        ))?;

        let step = machine
            .transitions
            .iter()
            .find(|held| held.from.as_str() == from && held.to == *to)
            .ok_or(sp_runtime::DispatchError::Other(
                "The workflow declares no transition from the present state to that state. Name a state the present state reaches.",
            ))?;
        let transition = name_of(step.id.as_str()).map_err(|_| {
            sp_runtime::DispatchError::Other(
                "The transition name runs past the limit. Shorten the transition name in the Blueprint.",
            )
        })?;
        pallet_cerulea_workflow::Pallet::<Runtime>::take_transition(
            deployment,
            &name,
            id,
            &transition,
            actor,
        )
    }
}

// === The Cerulea evolution module ===
// The evolution module orders the version transition of a deployment. The
// module holds the version registry, the migration definitions, the
// rollback windows and the applied migration log. A plan that removes a
// field, renames a field or retypes a field breaks an existing
// integration, so such a plan applies only after the electorate approved
// it at the structural class threshold.
impl pallet_cerulea_evolution::Config for Runtime {
    type RuntimeEvent = RuntimeEvent;
    type WeightInfo = pallet_cerulea_evolution::weights::CeruleaWeight<Runtime>;
    type Schema = pallet_cerulea_evolution::SchemaBridge<Runtime>;
    type Approvals = crate::Governance;
    type Audit = crate::Audit;
    type Time = CeruleaTime;
    type MaxPlanBytes = ConstU32<262144>;
    type MaxVersionsPerDeployment = ConstU32<1024>;
    type MaxRollbackWindow = ConstU64<2592000000>;
}

// === The Cerulea oracle module ===
// The oracle module carries external data into a deployment with an
// attestation behind every value. A feed names the accounts that attest
// and the count of attestations one value collects. A value reaching that
// count opens a dispute window. A value passing the window without an
// upheld dispute becomes the current value of the feed.
impl pallet_cerulea_oracle::Config for Runtime {
    type RuntimeEvent = RuntimeEvent;
    type WeightInfo = pallet_cerulea_oracle::weights::CeruleaWeight<Runtime>;
    type Audit = crate::Audit;
    type Time = CeruleaTime;
    type MaxAttestorsPerFeed = ConstU32<64>;
    type MaxValueBytes = ConstU32<65536>;
    type MaxFeedsPerDeployment = ConstU32<256>;
    type MaxDisputeWindow = ConstU64<604800000>;
}

// === The Cerulea bridge module ===
// The bridge module carries messages between this deployment and a named
// network outside it. Seven target networks ship together. Networks
// running Ethereum Virtual Machine bytecode, Cosmos, Solana, Polkadot,
// Avalanche, Bitcoin and Layer 2 rollups. Every arriving message carries
// a proof, and the module holds one verifier per network. A message lands
// once. The replay registry declines a second attempt. An arriving
// message runs its Blueprint action through the logic module, under the
// higher of the class the message carries and the class the endpoint
// carries.
impl pallet_cerulea_bridge::Config for Runtime {
    type RuntimeEvent = RuntimeEvent;
    type WeightInfo = pallet_cerulea_bridge::weights::CeruleaWeight<Runtime>;
    type Records = crate::State;
    type Audit = crate::Audit;
    type Approvals = crate::Governance;
    type Actions = pallet_cerulea_bridge::LogicActions<Runtime>;
    type Time = CeruleaTime;
    type MaxEndpointsPerDeployment = ConstU32<64>;
    type MaxHeadersPerEndpoint = ConstU32<4096>;
    type MaxPendingPerBucket = ConstU32<512>;
    type MaxSweepPerBlock = ConstU32<64>;
    type MaxBucketsPerBlock = ConstU32<16>;
    type MaxLifetimeMillis = ConstU64<604800000>;
}

// === The Cerulea tier module ===
// The tier module gates entitlement on the Blockchain as well as in
// Cerulea APIs. The module holds the deployment tier, the enabled feature
// set, the seat count, the add-on registry and the licence attestation
// with its expiry. The control plane signs every licence with an ed25519
// key and the deployment checks the signature against the stored key.
// A lapsed licence stops block production through the production gate the
// authoring engine consults. Every existing record stays readable and
// exportable throughout.
/// The accounts that administer each deployment.
///
/// The account that installed the Blueprint administers the deployment. So
/// does an active Cerulea operator of the deployment, and so does the account
/// whose public key is the control plane key of the deployment.
pub struct RuntimeStewards;

impl pallet_cerulea_schema::stewards::DeploymentStewards<AccountId> for RuntimeStewards {
    fn installer(
        deployment: &pallet_cerulea_schema::primitives::DeploymentId,
    ) -> Option<AccountId> {
        pallet_cerulea_logic::InstalledBy::<Runtime>::get(deployment)
            .or_else(|| pallet_cerulea_schema::Stewards::<Runtime>::get(deployment))
    }

    fn is_steward(
        deployment: &pallet_cerulea_schema::primitives::DeploymentId,
        who: &AccountId,
    ) -> bool {
        if Self::installer(deployment).as_ref() == Some(who) {
            return true;
        }
        if <crate::Operator as pallet_cerulea_operator::OperatorRole>::is_operator(deployment, who)
        {
            return true;
        }
        pallet_cerulea_tier::ControlPlaneKey::<Runtime>::get(deployment)
            .map(|key| <AccountId as AsRef<[u8; 32]>>::as_ref(who) == &key)
            .unwrap_or(false)
    }
}

impl pallet_cerulea_tier::Config for Runtime {
    type RuntimeEvent = RuntimeEvent;
    type WeightInfo = pallet_cerulea_tier::weights::CeruleaWeight<Runtime>;
    type Audit = crate::Audit;
    type Stewards = RuntimeStewards;
    type Time = CeruleaTime;
    type MaxFeatures = ConstU32<256>;
    type MaxAddons = ConstU32<64>;
    type MaxWatchedDeployments = ConstU32<64>;
}

// === The Cerulea relayer module ===
// The relayer module keeps the end-user experience free of gas, wallets
// and fees. The user authorises an action by signing a short statement.
// The relayer submits and carries the cost. The Blockchain records the
// original authoriser as the actor. Metering continues internally for
// quota enforcement while the user encounters no fee. Quota is per tenant
// and rate limits apply per account and per action.
impl pallet_cerulea_relayer::Config for Runtime {
    type RuntimeEvent = RuntimeEvent;
    type WeightInfo = pallet_cerulea_relayer::weights::CeruleaWeight<Runtime>;
    type Identities = crate::Identity;
    type Entitlements = crate::Tier;
    type Stewards = RuntimeStewards;
    type Audit = crate::Audit;
    type Time = CeruleaTime;
    type UnitsPerSubmission = ConstU64<1>;
    type MaxAuthorisationSpan = ConstU64<3600000>;
}

// === The Cerulea operator module ===
// Every customer deployment carries a Cerulea operator role. The role is
// mandatory and strictly limited. The role upgrades and downgrades the
// platform version, verifies the licence, stops block production on a
// lapse and pushes platform updates. The role reads no customer record,
// writes no customer data, holds no permission over customer governance
// and alters no Blueprint.
// The limits are enforced by the permission module rather than by policy.
// Every request names the collection it reaches, and the resolver refuses
// the operator role over any customer collection. An action outside the
// scope aborts and appears in the customer audit log with the actor, the
// timestamp and the reason.
pub struct RuntimeOperatorPermissionGate;

impl pallet_cerulea_schema::PermissionGate for RuntimeOperatorPermissionGate {
    type AccountId = AccountId;

    fn resolve(
        request: &pallet_cerulea_schema::AccessRequest<'_, Self::AccountId>,
    ) -> Result<pallet_cerulea_schema::AccessGrant, pallet_cerulea_schema::AccessDenial> {
        if request.collection.as_str() == pallet_cerulea_operator::PLATFORM_SCOPE
            && <crate::Operator as pallet_cerulea_operator::OperatorRole>::is_operator(
                &request.deployment,
                request.actor,
            )
            && matches!(request.action, pallet_cerulea_schema::AccessAction::Invoke(_))
        {
            return Ok(pallet_cerulea_schema::AccessGrant::every_field(Some(
                cerulea_blueprint::types::RoleId::new("cerulea_operator"),
            )));
        }
        <crate::Permission as pallet_cerulea_schema::PermissionGate>::resolve(request)
    }
}

impl pallet_cerulea_operator::Config for Runtime {
    type RuntimeEvent = RuntimeEvent;
    type WeightInfo = pallet_cerulea_operator::weights::CeruleaWeight<Runtime>;
    type Permissions = RuntimeOperatorPermissionGate;
    type Versions = crate::Evolution;
    type Licences = crate::Tier;
    type Audit = crate::Audit;
    type Time = CeruleaTime;
}

/// Deterministic block-hash randomness source for `pallet_contracts`.
pub struct RuntimeRandomness;

impl frame_support::traits::Randomness<Hash, BlockNumber> for RuntimeRandomness {
    fn random(subject: &[u8]) -> (Hash, BlockNumber) {
        let block_number = frame_system::Pallet::<Runtime>::block_number();
        let parent_hash = frame_system::Pallet::<Runtime>::parent_hash();
        let mut input = alloc::vec::Vec::from(subject);
        input.extend_from_slice(parent_hash.as_ref());
        (Hash::from(sp_io::hashing::blake2_256(&input)), block_number)
    }
}

parameter_types! {
    pub const DepositPerItem: Balance = 0;
    pub const DepositPerByte: Balance = 0;
    pub const DefaultDepositLimit: Balance = 0;
    pub ContractsSchedule: pallet_contracts::Schedule<Runtime> = Default::default();
    pub CodeHashLockupDepositPercent: Perbill = Perbill::from_percent(0);
    pub const MaxDelegateDependencies: u32 = 32;
}

impl pallet_contracts::Config for Runtime {
    type Time = crate::Timestamp;
    type Randomness = RuntimeRandomness;
    type Currency = NoopCurrency;
    type RuntimeEvent = RuntimeEvent;
    type RuntimeCall = RuntimeCall;
    type CallFilter = frame_support::traits::Nothing;
    type DepositPerItem = DepositPerItem;
    type DepositPerByte = DepositPerByte;
    type DefaultDepositLimit = DefaultDepositLimit;
    type CallStack = [pallet_contracts::Frame<Self>; 5];
    type WeightPrice = pallet_transaction_payment::Pallet<Self>;
    type WeightInfo = pallet_contracts::weights::SubstrateWeight<Self>;
    type ChainExtension = ();
    type Schedule = ContractsSchedule;
    type AddressGenerator = pallet_contracts::DefaultAddressGenerator;
    type MaxCodeLen = ConstU32<{ 123 * 1024 }>;
    type MaxStorageKeyLen = ConstU32<128>;
    type MaxTransientStorageSize = ConstU32<{ 1024 * 1024 }>;
    type MaxDebugBufferLen = ConstU32<{ 2 * 1024 * 1024 }>;
    type UnsafeUnstableInterface = frame_support::traits::ConstBool<false>;
    type CodeHashLockupDepositPercent = CodeHashLockupDepositPercent;
    type MaxDelegateDependencies = MaxDelegateDependencies;
    type RuntimeHoldReason = super::RuntimeHoldReason;
    type Environment = ();
    type Debug = ();
    type ApiVersion = ();
    type Migrations = ();
    type Xcm = ();
    type UploadOrigin = frame_system::EnsureSigned<AccountId>;
    type InstantiateOrigin = frame_system::EnsureSigned<AccountId>;
}
