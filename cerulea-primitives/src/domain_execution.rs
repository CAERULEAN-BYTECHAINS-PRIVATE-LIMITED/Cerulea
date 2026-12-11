//! Shared, versioned, bounded domain execution result (`CHN-003`, `CHN-004`).
//!
//! Both `cerulea-runtime` (WASM `no_std`) and `cerulea-consensus` (native `std`)
//! encode, validate, and verify [`DomainExecutionResult`] using identical bounds
//! and canonical commitment hashing.

use alloc::vec::Vec;
use codec::{Decode, Encode};
use scale_info::TypeInfo;

/// Protocol version tag mixed into every domain commitment hash.
pub const DOMAIN_RESULT_TAG_V1: &[u8] = b"cerulea.domain.result.v1";

/// Maximum transactions permitted in a single conflict domain.
pub const MAX_DOMAIN_TXS: usize = 256;

/// Maximum storage changes emitted by a single conflict domain.
pub const MAX_DOMAIN_CHANGES: usize = 512;

/// Maximum raw byte length of a storage key in [`DomainStorageChange`].
pub const MAX_CHANGE_KEY_BYTES: usize = 256;

/// Maximum raw byte length of a storage value in [`DomainStorageChange`].
pub const MAX_CHANGE_VALUE_BYTES: usize = 16 * 1024;

/// Maximum byte length of an error reason string in [`TxExecutionStatus`].
pub const MAX_ERROR_REASON_BYTES: usize = 256;

/// Maximum SCALE-encoded byte size of one complete [`DomainExecutionResult`].
pub const MAX_RESULT_ENCODED_BYTES: usize = 256 * 1024;

/// Default per-transaction compute weight limit (`ref_time`).
pub const DEFAULT_MAX_TX_COMPUTE_WEIGHT: u64 = 500_000_000_000;

/// Default per-transaction memory budget in bytes (encoded + decoded working set).
pub const DEFAULT_MAX_TX_MEMORY_BYTES: u32 = 512 * 1024;

/// Default per-transaction storage change budget in bytes (keys + values/deletions).
pub const DEFAULT_MAX_TX_STORAGE_BYTES: u32 = 64 * 1024;

/// Resource limit category that caused a transaction rejection (`CHN-004`).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Encode, Decode, TypeInfo)]
pub enum ResourceLimitKind {
    /// Post-dispatch or pre-dispatch compute weight exceeded `max_compute_weight`.
    Compute,
    /// Measured execution working-set memory exceeded `max_memory_bytes`.
    Memory,
    /// Measured storage key/value mutation bytes exceeded `max_storage_bytes`.
    Storage,
}

/// Per-transaction resource limits enforced during domain execution (`CHN-004`).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Encode, Decode, TypeInfo)]
pub struct DomainResourceLimits {
    /// Maximum computation weight (`ref_time`) per transaction.
    pub max_compute_weight: u64,
    /// Maximum measurable working-set memory in bytes per transaction.
    pub max_memory_bytes: u32,
    /// Maximum storage key/value mutation bytes per transaction.
    pub max_storage_bytes: u32,
}

impl Default for DomainResourceLimits {
    fn default() -> Self {
        Self {
            max_compute_weight: DEFAULT_MAX_TX_COMPUTE_WEIGHT,
            max_memory_bytes: DEFAULT_MAX_TX_MEMORY_BYTES,
            max_storage_bytes: DEFAULT_MAX_TX_STORAGE_BYTES,
        }
    }
}

/// Execution status of one transaction inside a conflict domain (`CHN-003`, `CHN-004`).
#[derive(Clone, Debug, PartialEq, Eq, Encode, Decode, TypeInfo)]
pub enum TxExecutionStatus {
    /// Transaction executed cleanly and its changes are included in the domain result.
    Applied,
    /// Transaction exceeded a named resource limit and was isolated/excluded.
    RejectedByLimit(ResourceLimitKind),
    /// Transaction failed dispatch or validity and its state changes were rolled back.
    Failed(Vec<u8>),
}

/// Per-transaction outcome and metered resource usage (`CHN-004`).
#[derive(Clone, Debug, PartialEq, Eq, Encode, Decode, TypeInfo)]
pub struct TxExecutionRecord {
    /// Blake2-256 hash of the canonical encoded extrinsic.
    pub tx_hash: [u8; 32],
    /// Outcome status.
    pub status: TxExecutionStatus,
    /// Actual metered computation weight (`ref_time`).
    pub compute_weight: u64,
    /// Measured working-set memory bytes.
    pub memory_bytes: u32,
    /// Measured storage mutation bytes (keys + values).
    pub storage_bytes: u32,
}

/// One bounded raw storage mutation (`value: None` marks a deletion) (`CHN-003`).
#[derive(Clone, Debug, PartialEq, Eq, Encode, Decode, TypeInfo)]
pub struct DomainStorageChange {
    /// Raw storage key bytes.
    pub key: Vec<u8>,
    /// `Some(bytes)` for insert/update, or `None` for deletion.
    pub value: Option<Vec<u8>>,
}

/// Validation failure returned when a [`DomainExecutionResult`] violates protocol bounds
/// or commitment integrity.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Encode, Decode, TypeInfo)]
pub enum DomainResultError {
    /// Transaction count exceeded [`MAX_DOMAIN_TXS`].
    TooManyTransactions,
    /// Storage change count exceeded [`MAX_DOMAIN_CHANGES`].
    TooManyChanges,
    /// A storage key exceeded [`MAX_CHANGE_KEY_BYTES`].
    KeyTooLarge,
    /// A storage value exceeded [`MAX_CHANGE_VALUE_BYTES`].
    ValueTooLarge,
    /// An error reason exceeded [`MAX_ERROR_REASON_BYTES`].
    ReasonTooLarge,
    /// Total encoded result exceeded [`MAX_RESULT_ENCODED_BYTES`].
    ResultTooLarge,
    /// Duplicate storage keys appeared inside the same domain change list.
    DuplicateStorageKey,
    /// `commitment` does not match canonical hashing of the result fields.
    CommitmentMismatch,
}

/// Versioned, bounded output of executing one conflict domain (`CHN-003`, `CHN-004`).
#[derive(Clone, Debug, PartialEq, Eq, Encode, Decode, TypeInfo)]
pub struct DomainExecutionResult {
    /// Format version (always `1` for this specification).
    pub version: u8,
    /// Canonical domain index assigned by `order_domains`.
    pub domain_index: u32,
    /// Per-transaction outcomes and metered resource usage in canonical domain order.
    pub tx_outcomes: Vec<TxExecutionRecord>,
    /// Canonical sorted, deduplicated storage changes produced by applied transactions.
    pub changes: Vec<DomainStorageChange>,
    /// Runtime state root observed after applying this domain in isolation.
    pub state_root: [u8; 32],
    /// Canonical domain commitment hash over `DOMAIN_RESULT_TAG_V1` and all fields above.
    pub commitment: [u8; 32],
}

impl DomainExecutionResult {
    /// Build a [`DomainExecutionResult`], validate all bounds, and compute its canonical commitment.
    pub fn build(
        domain_index: u32,
        tx_outcomes: Vec<TxExecutionRecord>,
        changes: Vec<DomainStorageChange>,
        state_root: [u8; 32],
    ) -> Result<Self, DomainResultError> {
        let mut res = Self {
            version: 1,
            domain_index,
            tx_outcomes,
            changes,
            state_root,
            commitment: [0u8; 32],
        };
        res.commitment = res.compute_commitment();
        res.validate_bounds()?;
        Ok(res)
    }

    /// Compute the canonical Blake2-256 commitment over all result fields.
    pub fn compute_commitment(&self) -> [u8; 32] {
        let mut preimage = Vec::new();
        preimage.extend_from_slice(DOMAIN_RESULT_TAG_V1);
        preimage.push(self.version);
        preimage.extend_from_slice(&self.domain_index.to_le_bytes());
        self.tx_outcomes.encode_to(&mut preimage);
        self.changes.encode_to(&mut preimage);
        preimage.extend_from_slice(&self.state_root);
        sp_core::hashing::blake2_256(&preimage)
    }

    /// Validate all protocol size/count bounds, key uniqueness, and commitment integrity.
    pub fn validate(&self) -> Result<(), DomainResultError> {
        self.validate_bounds()?;
        if self.commitment != self.compute_commitment() {
            return Err(DomainResultError::CommitmentMismatch);
        }
        Ok(())
    }

    fn validate_bounds(&self) -> Result<(), DomainResultError> {
        if self.tx_outcomes.len() > MAX_DOMAIN_TXS {
            return Err(DomainResultError::TooManyTransactions);
        }
        if self.changes.len() > MAX_DOMAIN_CHANGES {
            return Err(DomainResultError::TooManyChanges);
        }
        for rec in &self.tx_outcomes {
            if let TxExecutionStatus::Failed(reason) = &rec.status {
                if reason.len() > MAX_ERROR_REASON_BYTES {
                    return Err(DomainResultError::ReasonTooLarge);
                }
            }
        }
        for (i, ch) in self.changes.iter().enumerate() {
            if ch.key.len() > MAX_CHANGE_KEY_BYTES {
                return Err(DomainResultError::KeyTooLarge);
            }
            if let Some(val) = &ch.value {
                if val.len() > MAX_CHANGE_VALUE_BYTES {
                    return Err(DomainResultError::ValueTooLarge);
                }
            }
            for other in &self.changes[i + 1..] {
                if ch.key == other.key {
                    return Err(DomainResultError::DuplicateStorageKey);
                }
            }
        }
        if self.encoded_size() > MAX_RESULT_ENCODED_BYTES {
            return Err(DomainResultError::ResultTooLarge);
        }
        Ok(())
    }
}
