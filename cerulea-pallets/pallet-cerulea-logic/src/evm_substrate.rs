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

/// Storage slot span in an [`EvmAccessRule`] (`AMF-001`, `AMF-006`).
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
pub enum EvmSlotSpan {
    /// Exact 32-byte storage slot.
    Exact([u8; 32]),
    /// Byte prefix over the 32-byte storage slot (never widens to `Full`).
    Prefix(Vec<u8>),
    /// Full contract storage.
    Full,
}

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
    /// Declared slot span (`Exact`, `Prefix`, or `Full`).
    pub span: EvmSlotSpan,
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

    /// Account-level metadata read (`Database::basic`): allowed if any read or write rule targets `address`.
    pub fn allows_account_read(&self, address: &[u8; 20]) -> bool {
        self.reads.iter().chain(self.writes.iter()).any(|rule| &rule.address == address)
    }

    pub fn allows_write(&self, address: &[u8; 20], slot: Option<&[u8; 32]>) -> bool {
        Self::matches(&self.writes, address, slot)
    }

    /// Derive an `EvmAccessManifest` from a canonical Blueprint `AccessManifest` (`AMF-006`).
    ///
    /// Mapping:
    /// - `CollectionId` -> 20-byte EVM address `blake2_256(collection.as_bytes())[..20]`
    /// - `KeyRange::Exact(k)` -> `EvmSlotSpan::Exact(blake2_256(k))`
    /// - `KeyRange::Prefix(p)` -> `EvmSlotSpan::Prefix(p)`
    /// - `KeyRange::Full` -> `EvmSlotSpan::Full`
    pub fn from_access_manifest(manifest: &cerulea_blueprint::actions::AccessManifest) -> Self {
        Self::from_access_manifest_with_binding(manifest, None)
    }

    /// Derive an `EvmAccessManifest` from a canonical Blueprint `AccessManifest`,
    /// binding an optional `(CollectionId, deployed_address)` pair so a contract deployed
    /// at an arbitrary content-addressed `address` maps to its declared Blueprint collection (`AMF-006`).
    pub fn from_access_manifest_with_binding(
        manifest: &cerulea_blueprint::actions::AccessManifest,
        bound_collection: Option<(&cerulea_blueprint::types::CollectionId, [u8; 20])>,
    ) -> Self {
        let map_entry = |entry: &cerulea_blueprint::actions::AccessEntry| -> EvmAccessRule {
            let address = match bound_collection {
                Some((col, bound_addr)) if col == &entry.collection => bound_addr,
                _ => {
                    let col_hash =
                        sp_crypto_hashing::blake2_256(entry.collection.as_str().as_bytes());
                    let mut addr = [0u8; 20];
                    addr.copy_from_slice(&col_hash[..20]);
                    addr
                }
            };
            let span = match &entry.range {
                cerulea_blueprint::collections::KeyRange::Exact(k) => {
                    EvmSlotSpan::Exact(sp_crypto_hashing::blake2_256(k))
                }
                cerulea_blueprint::collections::KeyRange::Prefix(p) => {
                    EvmSlotSpan::Prefix(p.clone())
                }
                cerulea_blueprint::collections::KeyRange::Full => EvmSlotSpan::Full,
            };
            EvmAccessRule { address, span }
        };
        Self {
            reads: manifest.reads.iter().map(map_entry).collect(),
            writes: manifest.writes.iter().map(map_entry).collect(),
        }
    }

    fn matches(rules: &[EvmAccessRule], address: &[u8; 20], slot: Option<&[u8; 32]>) -> bool {
        rules.iter().any(|rule| {
            if &rule.address != address {
                return false;
            }
            match (&rule.span, slot) {
                (EvmSlotSpan::Full, _) => true,
                (EvmSlotSpan::Exact(allowed), Some(actual)) => allowed == actual,
                (EvmSlotSpan::Prefix(prefix), Some(actual)) => actual.starts_with(prefix),
                // Account-level state mutations (slot = None) require Full span, never a slot-level rule.
                (EvmSlotSpan::Exact(_), None) | (EvmSlotSpan::Prefix(_), None) => false,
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
            && !self.manifest.allows_account_read(&raw)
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

    // Verify every storage write and non-storage account state change in the revm diff against the AccessManifest (AMF-005, AMF-006).
    let mut written_slots = Vec::new();
    for (acct_addr, account) in state {
        let raw_addr: [u8; 20] = acct_addr.into();
        if (account.is_selfdestructed()
            || (acct_addr != caller_addr && acct_addr != target_addr && account.is_touched()))
            && !manifest.allows_write(&raw_addr, None)
        {
            return Err(EvmSubstrateError::ManifestViolation);
        }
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
                span: EvmSlotSpan::Exact([0u8; 32]),
            }],
            writes: alloc::vec![EvmAccessRule {
                address: target,
                span: EvmSlotSpan::Exact([0u8; 32]),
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
                span: EvmSlotSpan::Exact([0u8; 32]),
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

    #[test]
    fn from_access_manifest_maps_collections_and_spans_consistently() {
        use cerulea_blueprint::{
            actions::{AccessEntry, AccessManifest, TransactionClass},
            collections::KeyRange,
            types::{ActionId, CollectionId},
        };

        let orders = CollectionId::new("orders");
        let audit = CollectionId::new("audit");
        let key_exact = b"ord-1".to_vec();
        let manifest = AccessManifest {
            action: ActionId::new("settle"),
            reads: alloc::vec![AccessEntry {
                collection: orders.clone(),
                range: KeyRange::Exact(key_exact.clone()),
            }],
            writes: alloc::vec![AccessEntry {
                collection: audit.clone(),
                range: KeyRange::Full,
            }],
            class: TransactionClass::Financial,
        };

        let evm_manifest = EvmAccessManifest::from_access_manifest(&manifest);
        let mut orders_addr = [0u8; 20];
        orders_addr.copy_from_slice(&sp_crypto_hashing::blake2_256(b"orders")[..20]);
        let orders_slot = sp_crypto_hashing::blake2_256(&key_exact);
        let other_slot = sp_crypto_hashing::blake2_256(b"ord-2");

        let mut audit_addr = [0u8; 20];
        audit_addr.copy_from_slice(&sp_crypto_hashing::blake2_256(b"audit")[..20]);

        assert!(evm_manifest.allows_read(&orders_addr, Some(&orders_slot)));
        assert!(!evm_manifest.allows_read(&orders_addr, Some(&other_slot)));
        assert!(!evm_manifest.allows_write(&orders_addr, Some(&orders_slot)));
        assert!(evm_manifest.allows_write(&audit_addr, Some(&other_slot)));
        assert!(evm_manifest.allows_read(&audit_addr, Some(&other_slot)));
    }

    #[test]
    fn revm_aborts_on_undeclared_slot_read() {
        let target = [0x22; 20];
        // Bytecode reads slot 1 (SLOAD) and returns it.
        let sload_slot_1 = alloc::vec![
            0x60, 0x01, // PUSH1 1 (slot)
            0x54, // SLOAD
            0x60, 0x00, // PUSH1 0
            0x52, // MSTORE
            0x60, 0x20, // PUSH1 32
            0x60, 0x00, // PUSH1 0
            0xf3, // RETURN
        ];
        // Manifest only allows reading slot 0, not slot 1 (AMF-004, AMF-006).
        let manifest = EvmAccessManifest {
            reads: alloc::vec![EvmAccessRule {
                address: target,
                span: EvmSlotSpan::Exact([0u8; 32]),
            }],
            writes: alloc::vec![],
        };

        let err = execute_revm_with_manifest(
            [0x11; 20],
            target,
            &sload_slot_1,
            &[],
            &[],
            100_000,
            manifest,
        )
        .unwrap_err();

        assert_eq!(err, EvmSubstrateError::ManifestViolation);
    }

    #[test]
    fn revm_enforces_prefix_slot_span_strictly() {
        let target = [0x22; 20];
        let mut allowed_slot = [0u8; 32];
        allowed_slot[0] = 0xAA;
        allowed_slot[31] = 0x01;
        let mut denied_slot = [0u8; 32];
        denied_slot[0] = 0xBB;
        denied_slot[31] = 0x01;

        let manifest = EvmAccessManifest {
            reads: alloc::vec![],
            writes: alloc::vec![EvmAccessRule {
                address: target,
                span: EvmSlotSpan::Prefix(alloc::vec![0xAA]),
            }],
        };

        assert!(manifest.allows_write(&target, Some(&allowed_slot)));
        assert!(!manifest.allows_write(&target, Some(&denied_slot)));
        assert!(!manifest.allows_write(&target, None));
    }

    #[test]
    fn revm_aborts_on_undeclared_cross_contract_call_even_if_return_ignored() {
        // AMF-005 & AMF-006: Contract calls an undeclared external address (0x33..33),
        // pops/ignores the CALL result, and returns cleanly (STOP).
        // ManifestGuardedDb::had_violation() must still abort the transaction.
        let target = [0x22; 20];
        let mut bytecode = alloc::vec![
            0x60, 0x00, // PUSH1 0 (retSize)
            0x60, 0x00, // PUSH1 0 (retOffset)
            0x60, 0x00, // PUSH1 0 (argsSize)
            0x60, 0x00, // PUSH1 0 (argsOffset)
            0x60, 0x00, // PUSH1 0 (value)
            0x73, // PUSH20 undeclared address 0x33..33
        ];
        bytecode.extend_from_slice(&[0x33; 20]);
        bytecode.extend_from_slice(&[
            0x61, 0x27, 0x10, // PUSH2 10000 (gas)
            0xf1, // CALL
            0x50, // POP (ignore sub-call failure)
            0x00, // STOP (report success)
        ]);

        let manifest = EvmAccessManifest {
            reads: alloc::vec![EvmAccessRule {
                address: target,
                span: EvmSlotSpan::Full,
            }],
            writes: alloc::vec![EvmAccessRule {
                address: target,
                span: EvmSlotSpan::Full,
            }],
        };

        let err = execute_revm_with_manifest(
            [0x11; 20],
            target,
            &bytecode,
            &[],
            &[],
            100_000,
            manifest,
        )
        .unwrap_err();

        assert_eq!(err, EvmSubstrateError::ManifestViolation);
    }
}
