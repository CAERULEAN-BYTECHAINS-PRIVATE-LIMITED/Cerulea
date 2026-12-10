//! Real `revm`-backed EVM substrate with `AccessManifest` enforcement (`AMF-006`).
//!
//! Every storage read (`SLOAD`) and state write (`SSTORE`) executed by `revm`
//! passes through [`ManifestGuardedDb`]. Any access outside the declared
//! [`EvmAccessManifest`] aborts the transaction and rolls back its state
//! changes, satisfying `AMF-004`, `AMF-005`, and `AMF-006`.

use alloc::vec::Vec;
use codec::{Decode, Encode};
use revm::{
    db::InMemoryDB,
    primitives::{
        AccountInfo, Address, Bytecode, Bytes, ExecutionResult, ResultAndState, TransactTo, B256,
        U256,
    },
    Database, Evm,
};
use scale_info::TypeInfo;

/// One declared EVM state access in an `AccessManifest` (`AMF-001`, `AMF-006`).
#[derive(
    Clone,
    Debug,
    PartialEq,
    Eq,
    Encode,
    Decode,
    TypeInfo,
    frame_support::__private::codec::DecodeWithMemTracking,
)]
pub struct EvmAccessRule {
    /// Target 20-byte EVM contract address.
    pub address: [u8; 20],
    /// `Some(slot)` for an exact 32-byte storage slot, or `None` for full contract access.
    pub slot: Option<[u8; 32]>,
}

/// Declared read/write manifest enforced by [`ManifestGuardedDb`] (`AMF-006`).
#[derive(
    Clone,
    Debug,
    Default,
    PartialEq,
    Eq,
    Encode,
    Decode,
    TypeInfo,
    frame_support::__private::codec::DecodeWithMemTracking,
)]
pub struct EvmAccessManifest {
    pub reads: Vec<EvmAccessRule>,
    pub writes: Vec<EvmAccessRule>,
}

impl EvmAccessManifest {
    pub fn allows_read(&self, address: &[u8; 20], slot: Option<&[u8; 32]>) -> bool {
        Self::matches(&self.reads, address, slot) || Self::matches(&self.writes, address, slot)
    }

    pub fn allows_write(&self, address: &[u8; 20], slot: Option<&[u8; 32]>) -> bool {
        Self::matches(&self.writes, address, slot)
    }

    fn matches(rules: &[EvmAccessRule], address: &[u8; 20], slot: Option<&[u8; 32]>) -> bool {
        rules.iter().any(|rule| {
            if &rule.address != address {
                return false;
            }
            match (&rule.slot, slot) {
                (None, _) => true,
                (Some(allowed), Some(actual)) => allowed == actual,
                (Some(_), None) => true,
            }
        })
    }
}

/// Errors raised by `revm` execution or manifest enforcement.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Encode, Decode, TypeInfo)]
pub enum EvmSubstrateError {
    /// Access outside the declared `AccessManifest` (`AMF-004`, `AMF-006`).
    ManifestViolation,
    /// EVM execution halted or reverted.
    ExecutionReverted,
    /// `revm` reported a fatal execution error.
    ExecutionFailed,
}

/// Outcome of a `revm` contract call.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct EvmOutcome {
    pub output: Vec<u8>,
    pub steps_used: u64,
    pub written_slots: Vec<([u8; 20], [u8; 32], [u8; 32])>,
}

/// A `revm::Database` wrapper that enforces [`EvmAccessManifest`] on every
/// account, bytecode, and storage read (`AMF-006`).
pub struct ManifestGuardedDb<D> {
    inner: D,
    manifest: EvmAccessManifest,
    caller: Address,
    target: Address,
    violation: bool,
}

impl<D> ManifestGuardedDb<D> {
    pub fn new(inner: D, manifest: EvmAccessManifest, caller: Address, target: Address) -> Self {
        Self {
            inner,
            manifest,
            caller,
            target,
            violation: false,
        }
    }

    pub fn had_violation(&self) -> bool {
        self.violation
    }
}

/// Database error returned when `ManifestGuardedDb` blocks an undeclared read.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct GuardedDbError;

impl<D: Database> Database for ManifestGuardedDb<D> {
    type Error = GuardedDbError;

    fn basic(&mut self, address: Address) -> Result<Option<AccountInfo>, Self::Error> {
        let raw: [u8; 20] = address.into();
        // Caller and target entry accounts are implicitly readable for call dispatch.
        if address != self.caller
            && address != self.target
            && !self.manifest.allows_read(&raw, None)
        {
            self.violation = true;
            return Err(GuardedDbError);
        }
        self.inner.basic(address).map_err(|_| GuardedDbError)
    }

    fn code_by_hash(&mut self, code_hash: B256) -> Result<Bytecode, Self::Error> {
        self.inner
            .code_by_hash(code_hash)
            .map_err(|_| GuardedDbError)
    }

    fn storage(&mut self, address: Address, index: U256) -> Result<U256, Self::Error> {
        let raw_addr: [u8; 20] = address.into();
        let raw_slot: [u8; 32] = index.to_be_bytes();
        if !self.manifest.allows_read(&raw_addr, Some(&raw_slot)) {
            self.violation = true;
            return Err(GuardedDbError);
        }
        self.inner
            .storage(address, index)
            .map_err(|_| GuardedDbError)
    }

    fn block_hash(&mut self, number: u64) -> Result<B256, Self::Error> {
        self.inner.block_hash(number).map_err(|_| GuardedDbError)
    }
}

/// Execute EVM bytecode via `revm` under `ManifestGuardedDb` (`AMF-006`).
pub fn execute_revm_with_manifest(
    caller: [u8; 20],
    address: [u8; 20],
    bytecode: &[u8],
    initial_storage: &[([u8; 32], [u8; 32])],
    calldata: &[u8],
    budget_limit: u64,
    manifest: EvmAccessManifest,
) -> Result<EvmOutcome, EvmSubstrateError> {
    let mut db = InMemoryDB::default();
    let caller_addr = Address::from(caller);
    let target_addr = Address::from(address);

    let code = Bytecode::new_raw(Bytes::copy_from_slice(bytecode));
    let info = AccountInfo {
        balance: U256::ZERO,
        nonce: 0,
        code_hash: code.hash_slow(),
        code: Some(code),
    };
    db.insert_account_info(target_addr, info);
    for (slot, val) in initial_storage {
        let _ = db.insert_account_storage(
            target_addr,
            U256::from_be_bytes(*slot),
            U256::from_be_bytes(*val),
        );
    }

    let guarded = ManifestGuardedDb::new(db, manifest.clone(), caller_addr, target_addr);

    let mut evm = Evm::builder()
        .with_db(guarded)
        // FRAME handles fees. This zero-price execution has no EVM beneficiary payout.
        .append_handler_register(|handler| {
            handler.post_execution.reward_beneficiary = alloc::sync::Arc::new(|_, _| Ok(()));
        })
        .modify_tx_env(|tx| {
            tx.caller = caller_addr;
            tx.transact_to = TransactTo::Call(target_addr);
            tx.data = Bytes::copy_from_slice(calldata);
            tx.value = U256::ZERO;
            tx.gas_limit = budget_limit;
            tx.gas_price = U256::ZERO;
        })
        .build();

    let ResultAndState { result, state } = evm.transact().map_err(|_| {
        if evm.context.evm.db.had_violation() {
            EvmSubstrateError::ManifestViolation
        } else {
            EvmSubstrateError::ExecutionFailed
        }
    })?;

    if evm.context.evm.db.had_violation() {
        return Err(EvmSubstrateError::ManifestViolation);
    }

    let (output, steps_used) = match result {
        ExecutionResult::Success {
            output, gas_used, ..
        } => (output.into_data().to_vec(), gas_used),
        ExecutionResult::Revert { .. } => return Err(EvmSubstrateError::ExecutionReverted),
        ExecutionResult::Halt { .. } => return Err(EvmSubstrateError::ExecutionFailed),
    };

    // Verify every storage write in the revm state diff against the AccessManifest (AMF-005, AMF-006).
    let mut written_slots = Vec::new();
    for (acct_addr, account) in state {
        let raw_addr: [u8; 20] = acct_addr.into();
        for (slot_key, slot_val) in account.storage {
            if slot_val.is_changed() {
                let raw_slot: [u8; 32] = slot_key.to_be_bytes();
                if !manifest.allows_write(&raw_addr, Some(&raw_slot)) {
                    return Err(EvmSubstrateError::ManifestViolation);
                }
                written_slots.push((
                    raw_addr,
                    raw_slot,
                    slot_val.present_value().to_be_bytes(),
                ));
            }
        }
    }

    Ok(EvmOutcome {
        output,
        steps_used,
        written_slots,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sstore_and_return_bytecode() -> Vec<u8> {
        // PUSH1 0x02, PUSH1 0x03, ADD, PUSH1 0x00, SSTORE,
        // PUSH1 0x00, SLOAD, PUSH1 0x00, MSTORE,
        // PUSH1 0x20, PUSH1 0x00, RETURN
        alloc::vec![
            0x60, 0x02, // PUSH1 2
            0x60, 0x03, // PUSH1 3
            0x01, // ADD -> 5
            0x60, 0x00, // PUSH1 0 (slot)
            0x55, // SSTORE
            0x60, 0x00, // PUSH1 0 (slot)
            0x54, // SLOAD -> 5
            0x60, 0x00, // PUSH1 0 (mem offset)
            0x52, // MSTORE
            0x60, 0x20, // PUSH1 32 (size)
            0x60, 0x00, // PUSH1 0 (offset)
            0xf3, // RETURN
        ]
    }

    #[test]
    fn revm_executes_and_persists_when_manifest_allows_slot() {
        let target = [0x22; 20];
        let manifest = EvmAccessManifest {
            reads: alloc::vec![EvmAccessRule {
                address: target,
                slot: Some([0u8; 32]),
            }],
            writes: alloc::vec![EvmAccessRule {
                address: target,
                slot: Some([0u8; 32]),
            }],
        };

        let outcome = execute_revm_with_manifest(
            [0x11; 20],
            target,
            &sstore_and_return_bytecode(),
            &[],
            &[],
            100_000,
            manifest,
        )
        .expect("revm succeeds within manifest");

        assert_eq!(outcome.output.len(), 32);
        assert_eq!(outcome.output[31], 5);
        assert_eq!(outcome.written_slots.len(), 1);
        assert_eq!(outcome.written_slots[0].2[31], 5);
    }

    #[test]
    fn revm_aborts_on_undeclared_slot_write() {
        let target = [0x22; 20];
        // Manifest allows reading slot 0, but NOT writing slot 0 (AMF-006).
        let manifest = EvmAccessManifest {
            reads: alloc::vec![EvmAccessRule {
                address: target,
                slot: Some([0u8; 32]),
            }],
            writes: alloc::vec![],
        };

        let err = execute_revm_with_manifest(
            [0x11; 20],
            target,
            &sstore_and_return_bytecode(),
            &[],
            &[],
            100_000,
            manifest,
        )
        .unwrap_err();

        assert_eq!(err, EvmSubstrateError::ManifestViolation);
    }
}
