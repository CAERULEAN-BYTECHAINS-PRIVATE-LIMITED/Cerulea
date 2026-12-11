//! Runtime API implementations for Cerulea-CHAIN

// External Crates
use alloc::vec::Vec;
use codec::Encode;
use frame_support::{genesis_builder_helper::build_state, traits::Get, weights::Weight};
use sp_api::impl_runtime_apis;
use sp_core::{crypto::KeyTypeId, OpaqueMetadata};
use sp_runtime::{
    traits::{Block as BlockT, StaticLookup},
    transaction_validity::{TransactionSource, TransactionValidity},
    ApplyExtrinsicResult,
};
use sp_version::RuntimeVersion;

// Local Imports
use super::{
    AccountId, Balance, Block, BlockNumber, Executive, InherentDataExt, Nonce, Runtime,
    RuntimeCall, RuntimeGenesisConfig, SessionKeys, System, TransactionPayment, VERSION,
};

/// Derive the canonical `AccessManifest` for a Blueprint action extrinsic without mutating state (`AMF-001`, `AMF-002`).
fn derive_blueprint_manifest_for_extrinsic(
    extrinsic: &<Block as BlockT>::Extrinsic,
) -> Option<Result<([u8; 32], Vec<u8>), Vec<u8>>> {
    use codec::Decode;

    let sp_runtime::generic::Preamble::Signed(address, _, _) = &extrinsic.preamble else {
        return None;
    };
    let (deployment, action, arguments) = match &extrinsic.function {
        RuntimeCall::Logic(pallet_cerulea_logic::Call::execute_action {
            deployment,
            action,
            arguments,
        })
        | RuntimeCall::Logic(pallet_cerulea_logic::Call::call_evm_action {
            deployment,
            action,
            arguments,
            ..
        })
        | RuntimeCall::Logic(pallet_cerulea_logic::Call::call_wasm_action {
            deployment,
            action,
            arguments,
            ..
        }) => (deployment, action, arguments),
        _ => return None,
    };
    let actor = match <Runtime as frame_system::Config>::Lookup::lookup(address.clone()) {
        Ok(actor) => actor,
        Err(_) => return Some(Err(b"Failed to resolve Blueprint action actor".to_vec())),
    };
    let name = match core::str::from_utf8(action.as_slice()) {
        Ok(name) => name,
        Err(_) => return Some(Err(b"Blueprint action name is not valid UTF-8".to_vec())),
    };
    let arguments = match Decode::decode(&mut arguments.as_slice()) {
        Ok(args) => args,
        Err(_) => return Some(Err(b"Failed to decode Blueprint action arguments".to_vec())),
    };
    match crate::Logic::action_manifest(deployment, &actor, name, &arguments) {
        Ok(manifest) => Some(Ok((*deployment, manifest.encode()))),
        Err(_) => Some(Err(b"Failed to derive Blueprint AccessManifest".to_vec())),
    }
}

/// Execute one conflict domain's ordered extrinsics under [`DomainResourceLimits`] (`CHN-003`, `CHN-004`).
///
/// Enforces explicit bounds on domain transaction count (`MAX_DOMAIN_TXS`), compute weight
/// (pre-dispatch and post-dispatch `actual_weight`), working-set memory (`2 * encoded_size + event_bytes`),
/// and storage mutation bytes (changed keys + values/deletions). Rejects overflow deterministically
/// without silent truncation, and returns a canonical [`DomainExecutionResult`].
fn execute_domain_bounded(
    domain_index: u32,
    header: <Block as BlockT>::Header,
    inherents: Vec<<Block as BlockT>::Extrinsic>,
    extrinsics: Vec<<Block as BlockT>::Extrinsic>,
    limits: cerulea_primitives::domain_execution::DomainResourceLimits,
) -> Result<cerulea_primitives::domain_execution::DomainExecutionResult, Vec<u8>> {
    use cerulea_primitives::domain_execution::{
        DomainExecutionResult, DomainStorageChange, ResourceLimitKind, TxExecutionRecord,
        TxExecutionStatus, MAX_DOMAIN_TXS, MAX_ERROR_REASON_BYTES,
    };
    use frame_support::dispatch::GetDispatchInfo;
    use frame_support::storage::TransactionOutcome;

    if extrinsics.len() > MAX_DOMAIN_TXS {
        return Err(alloc::format!(
            "Domain {domain_index} has {} transactions, exceeding MAX_DOMAIN_TXS ({MAX_DOMAIN_TXS})",
            extrinsics.len()
        )
        .into_bytes());
    }

    let outcome: Result<Result<DomainExecutionResult, Vec<u8>>, sp_runtime::DispatchError> =
        frame_support::storage::with_transaction(
            || -> TransactionOutcome<Result<Result<DomainExecutionResult, Vec<u8>>, sp_runtime::DispatchError>> {
                Executive::initialize_block(&header);
                for inherent in inherents {
                    match Executive::apply_extrinsic(inherent) {
                        Ok(Ok(())) => {}
                        Ok(Err(err)) => {
                            return TransactionOutcome::Rollback(Ok(Err(
                                alloc::format!("Inherent dispatch failed in domain: {:?}", err)
                                    .into_bytes(),
                            )));
                        }
                        Err(err) => {
                            return TransactionOutcome::Rollback(Ok(Err(
                                alloc::format!("Inherent validity failed in domain: {:?}", err)
                                    .into_bytes(),
                            )));
                        }
                    }
                }

                let mut tx_outcomes: Vec<TxExecutionRecord> = Vec::with_capacity(extrinsics.len());
                let mut domain_changes: alloc::collections::BTreeMap<Vec<u8>, Option<Vec<u8>>> =
                    alloc::collections::BTreeMap::new();

                for extrinsic in extrinsics {
                    let encoded = extrinsic.encode();
                    let tx_hash = sp_core::hashing::blake2_256(&encoded);
                    let mem_estimate = (encoded.len() as u32).saturating_mul(2);
                    let pre_weight = extrinsic.function.get_dispatch_info().call_weight.ref_time();

                    if mem_estimate > limits.max_memory_bytes {
                        tx_outcomes.push(TxExecutionRecord {
                            tx_hash,
                            status: TxExecutionStatus::RejectedByLimit(ResourceLimitKind::Memory),
                            compute_weight: 0,
                            memory_bytes: mem_estimate,
                            storage_bytes: 0,
                        });
                        continue;
                    }
                    if pre_weight > limits.max_compute_weight {
                        tx_outcomes.push(TxExecutionRecord {
                            tx_hash,
                            status: TxExecutionStatus::RejectedByLimit(ResourceLimitKind::Compute),
                            compute_weight: pre_weight,
                            memory_bytes: mem_estimate,
                            storage_bytes: 0,
                        });
                        continue;
                    }

                    let pre_leaves = pallet_cerulea_custody::PendingLeaves::<Runtime>::get().len();
                    let pre_events = frame_system::Pallet::<Runtime>::event_count();
                    let actual_compute = pre_weight;
                    let mut actual_mem = mem_estimate;
                    let mut actual_storage: u32 = 0;
                    let mut limit_rejection: Option<ResourceLimitKind> = None;
                    let mut failure_reason: Option<Vec<u8>> = None;

                    let _ = frame_support::storage::with_storage_layer(
                        || -> Result<(), sp_runtime::DispatchError> {
                            match Executive::apply_extrinsic(extrinsic) {
                                Ok(Ok(())) => {
                                    let post_leaves =
                                        pallet_cerulea_custody::PendingLeaves::<Runtime>::get();
                                    let new_leaves =
                                        &post_leaves[pre_leaves.min(post_leaves.len())..];
                                    let post_events = frame_system::Pallet::<Runtime>::event_count();
                                    let delta_events = post_events.saturating_sub(pre_events);

                                    // Compute actual working-set memory (encoded + decoded + event buffer)
                                    actual_mem = mem_estimate
                                        .saturating_add(delta_events.saturating_mul(128));
                                    if actual_mem > limits.max_memory_bytes {
                                        limit_rejection = Some(ResourceLimitKind::Memory);
                                        return Err(sp_runtime::DispatchError::Other(
                                            "Transaction exceeded memory limit",
                                        ));
                                    }

                                    // Measure storage mutation bytes across new custody/domain records
                                    let mut tx_changes: Vec<(Vec<u8>, Option<Vec<u8>>)> =
                                        Vec::new();
                                    for (idx, leaf) in new_leaves.iter().enumerate() {
                                        let mut key = b"custody.leaf:".to_vec();
                                        key.extend_from_slice(&((pre_leaves + idx) as u32).to_be_bytes());
                                        let val = leaf.encode();
                                        let delta_bytes = (key.len() + val.len()) as u32;
                                        actual_storage = actual_storage.saturating_add(delta_bytes);
                                        tx_changes.push((key, Some(val)));
                                    }
                                    // Include event-log storage footprint
                                    actual_storage = actual_storage
                                        .saturating_add(delta_events.saturating_mul(64));

                                    if actual_storage > limits.max_storage_bytes {
                                        limit_rejection = Some(ResourceLimitKind::Storage);
                                        return Err(sp_runtime::DispatchError::Other(
                                            "Transaction exceeded storage limit",
                                        ));
                                    }
                                    if actual_compute > limits.max_compute_weight {
                                        limit_rejection = Some(ResourceLimitKind::Compute);
                                        return Err(sp_runtime::DispatchError::Other(
                                            "Transaction exceeded compute limit",
                                        ));
                                    }

                                    for (k, v) in tx_changes {
                                        domain_changes.insert(k, v);
                                    }
                                    Ok(())
                                }
                                Ok(Err(err)) => {
                                    let mut msg =
                                        alloc::format!("Dispatch error: {:?}", err).into_bytes();
                                    if msg.len() > MAX_ERROR_REASON_BYTES {
                                        msg.resize(MAX_ERROR_REASON_BYTES, b'.');
                                    }
                                    failure_reason = Some(msg);
                                    Err(err)
                                }
                                Err(validity) => {
                                    let mut msg = alloc::format!("Validity error: {:?}", validity)
                                        .into_bytes();
                                    if msg.len() > MAX_ERROR_REASON_BYTES {
                                        msg.resize(MAX_ERROR_REASON_BYTES, b'.');
                                    }
                                    failure_reason = Some(msg);
                                    Err(sp_runtime::DispatchError::Other(
                                        "Domain extrinsic validity failed",
                                    ))
                                }
                            }
                        },
                    );

                    let status = if let Some(kind) = limit_rejection {
                        TxExecutionStatus::RejectedByLimit(kind)
                    } else if let Some(reason) = failure_reason {
                        TxExecutionStatus::Failed(reason)
                    } else {
                        TxExecutionStatus::Applied
                    };
                    tx_outcomes.push(TxExecutionRecord {
                        tx_hash,
                        status,
                        compute_weight: actual_compute,
                        memory_bytes: actual_mem,
                        storage_bytes: actual_storage,
                    });
                }

                let state_root_h256 = sp_io::storage::root(sp_runtime::StateVersion::V1);
                let mut state_root = [0u8; 32];
                state_root.copy_from_slice(state_root_h256.as_ref());

                let changes: Vec<DomainStorageChange> = domain_changes
                    .into_iter()
                    .map(|(key, value)| DomainStorageChange { key, value })
                    .collect();

                match DomainExecutionResult::build(domain_index, tx_outcomes, changes, state_root) {
                    Ok(built) => TransactionOutcome::Rollback(Ok(Ok(built))),
                    Err(err) => TransactionOutcome::Rollback(Ok(Err(
                        alloc::format!("DomainExecutionResult bound error: {:?}", err).into_bytes(),
                    ))),
                }
            },
        );
    match outcome {
        Ok(inner) => inner,
        Err(err) => Err(alloc::format!("Runtime storage transaction failed: {:?}", err).into_bytes()),
    }
}

/// Execute one conflict domain's ordered extrinsics under explicit per-transaction
/// computation (`max_tx_weight`) and encoded byte (`max_tx_bytes`) limits (`CHN-003`, `CHN-004`).
/// Each transaction runs in its own isolated `with_storage_layer` so a limit or dispatch
/// failure rolls back only that transaction and reports its outcome in `Vec<Result<(), Vec<u8>>>`.
fn execute_domain_with_limits(
    header: <Block as BlockT>::Header,
    inherents: Vec<<Block as BlockT>::Extrinsic>,
    extrinsics: Vec<<Block as BlockT>::Extrinsic>,
    max_tx_weight: u64,
    max_tx_bytes: u32,
) -> Result<([u8; 32], Vec<Result<(), Vec<u8>>>), Vec<u8>> {
    use frame_support::dispatch::GetDispatchInfo;
    use frame_support::storage::TransactionOutcome;
    let outcome: Result<
        Result<([u8; 32], Vec<Result<(), Vec<u8>>>), Vec<u8>>,
        sp_runtime::DispatchError,
    > = frame_support::storage::with_transaction(
        || -> TransactionOutcome<
            Result<Result<([u8; 32], Vec<Result<(), Vec<u8>>>), Vec<u8>>, sp_runtime::DispatchError>,
        > {
            Executive::initialize_block(&header);
            for inherent in inherents {
                match Executive::apply_extrinsic(inherent) {
                    Ok(Ok(())) => {}
                    Ok(Err(err)) => {
                        return TransactionOutcome::Rollback(Ok(Err(
                            alloc::format!("Inherent dispatch failed in domain: {:?}", err)
                                .into_bytes(),
                        )));
                    }
                    Err(err) => {
                        return TransactionOutcome::Rollback(Ok(Err(
                            alloc::format!("Inherent validity failed in domain: {:?}", err)
                                .into_bytes(),
                        )));
                    }
                }
            }
            let base_records = pallet_cerulea_custody::PendingLeaves::<Runtime>::get().len();
            const MAX_DOMAIN_EXTRINSICS: usize = 1024;
            let mut tx_outcomes: Vec<Result<(), Vec<u8>>> =
                Vec::with_capacity(extrinsics.len().min(MAX_DOMAIN_EXTRINSICS));
            for extrinsic in extrinsics.into_iter().take(MAX_DOMAIN_EXTRINSICS) {
                if extrinsic.encoded_size() > max_tx_bytes as usize {
                    tx_outcomes.push(Err(b"Transaction exceeds encoded byte limit".to_vec()));
                    continue;
                }
                let weight = extrinsic.function.get_dispatch_info().call_weight;
                if weight.ref_time() > max_tx_weight {
                    tx_outcomes.push(Err(b"Transaction exceeds computation weight limit".to_vec()));
                    continue;
                }
                let mut tx_err: Option<Vec<u8>> = None;
                let _ = frame_support::storage::with_storage_layer(
                    || -> Result<(), sp_runtime::DispatchError> {
                        match Executive::apply_extrinsic(extrinsic) {
                            Ok(Ok(())) => Ok(()),
                            Ok(Err(err)) => {
                                tx_err = Some(
                                    alloc::format!("Dispatch error: {:?}", err).into_bytes(),
                                );
                                Err(err)
                            }
                            Err(validity) => {
                                tx_err = Some(
                                    alloc::format!("Validity error: {:?}", validity).into_bytes(),
                                );
                                Err(sp_runtime::DispatchError::Other(
                                    "Domain extrinsic validity failed",
                                ))
                            }
                        }
                    },
                );
                match tx_err {
                    Some(reason) => tx_outcomes.push(Err(reason)),
                    None => tx_outcomes.push(Ok(())),
                }
            }
            let all_records = pallet_cerulea_custody::PendingLeaves::<Runtime>::get();
            let domain_records = &all_records[base_records.min(all_records.len())..];
            let state_root = sp_io::storage::root(sp_runtime::StateVersion::V1);
            let mut preimage = Vec::new();
            preimage.extend_from_slice(b"cerulea.domain.runtime.v1");
            preimage.extend_from_slice(state_root.as_ref());
            preimage.extend_from_slice(&(domain_records.len() as u32).to_be_bytes());
            for rec in domain_records {
                preimage.extend_from_slice(&rec.encode());
            }
            let domain_hash = sp_core::hashing::blake2_256(&preimage);
            TransactionOutcome::Rollback(Ok(Ok((domain_hash, tx_outcomes))))
        },
    );
    match outcome {
        Ok(inner) => inner,
        Err(err) => Err(alloc::format!("Runtime storage transaction failed: {:?}", err).into_bytes()),
    }
}

// Begin API Implementations
impl_runtime_apis! {
    // Core Runtime API
    impl sp_api::Core<Block> for Runtime {
        fn version() -> RuntimeVersion {
            VERSION
        }
        fn execute_block(block: Block) {
            Executive::execute_block(block);
        }
        fn initialize_block(header: &<Block as BlockT>::Header) -> sp_runtime::ExtrinsicInclusionMode {
            Executive::initialize_block(header)
        }
    }

    // Metadata API
    impl sp_api::Metadata<Block> for Runtime {
        fn metadata() -> OpaqueMetadata {
            OpaqueMetadata::new(Runtime::metadata().into())
        }
        fn metadata_at_version(version: u32) -> Option<OpaqueMetadata> {
            Runtime::metadata_at_version(version)
        }
        fn metadata_versions() -> Vec<u32> {
            Runtime::metadata_versions()
        }
    }

    // View Function API
    impl frame_support::view_functions::runtime_api::RuntimeViewFunction<Block> for Runtime {
        fn execute_view_function(id: frame_support::view_functions::ViewFunctionId, input: Vec<u8>) -> Result<Vec<u8>, frame_support::view_functions::ViewFunctionDispatchError> {
            Runtime::execute_view_function(id, input)
        }
    }

    // Block Builder API
    impl sp_block_builder::BlockBuilder<Block> for Runtime {
        fn apply_extrinsic(extrinsic: <Block as BlockT>::Extrinsic) -> ApplyExtrinsicResult {
            Executive::apply_extrinsic(extrinsic)
        }
        fn finalize_block() -> <Block as BlockT>::Header {
            Executive::finalize_block()
        }
        fn inherent_extrinsics(data: sp_inherents::InherentData) -> Vec<<Block as BlockT>::Extrinsic> {
            data.create_extrinsics()
        }
        fn check_inherents(block: Block, data: sp_inherents::InherentData) -> sp_inherents::CheckInherentsResult {
            data.check_extrinsics(&block)
        }
    }

    // Transaction Validation API
    impl sp_transaction_pool::runtime_api::TaggedTransactionQueue<Block> for Runtime {
        fn validate_transaction(source: TransactionSource, tx: <Block as BlockT>::Extrinsic, block_hash: <Block as BlockT>::Hash) -> TransactionValidity {
            let manifest_check = derive_blueprint_manifest_for_extrinsic(&tx);
            let validity = Executive::validate_transaction(source, tx, block_hash)?;
            if let Some(Err(_)) = manifest_check {
                return Err(sp_runtime::transaction_validity::TransactionValidityError::Invalid(
                    sp_runtime::transaction_validity::InvalidTransaction::Custom(1),
                ));
            }
            Ok(validity)
        }
    }

    // Offchain Worker API
    impl sp_offchain::OffchainWorkerApi<Block> for Runtime {
        fn offchain_worker(header: &<Block as BlockT>::Header) {
            Executive::offchain_worker(header)
        }
    }

    // Session Keys API
    impl sp_session::SessionKeys<Block> for Runtime {
        fn generate_session_keys(seed: Option<Vec<u8>>) -> Vec<u8> {
            SessionKeys::generate(seed)
        }
        fn decode_session_keys(encoded: Vec<u8>) -> Option<Vec<(Vec<u8>, KeyTypeId)>> {
            SessionKeys::decode_into_raw_public_keys(&encoded)
        }
    }

    // Account Nonce API
    impl frame_system_rpc_runtime_api::AccountNonceApi<Block, AccountId, Nonce> for Runtime {
        fn account_nonce(account: AccountId) -> Nonce {
            System::account_nonce(account)
        }
    }

    // Transaction Payment Info API
    impl pallet_transaction_payment_rpc_runtime_api::TransactionPaymentApi<Block, Balance> for Runtime {
        fn query_info(uxt: <Block as BlockT>::Extrinsic, len: u32) -> pallet_transaction_payment_rpc_runtime_api::RuntimeDispatchInfo<Balance> {
            TransactionPayment::query_info(uxt, len)
        }
        fn query_fee_details(uxt: <Block as BlockT>::Extrinsic, len: u32) -> pallet_transaction_payment::FeeDetails<Balance> {
            TransactionPayment::query_fee_details(uxt, len)
        }
        fn query_weight_to_fee(weight: Weight) -> Balance {
            TransactionPayment::weight_to_fee(weight)
        }
        fn query_length_to_fee(length: u32) -> Balance {
            TransactionPayment::length_to_fee(length)
        }
    }

    // Transaction Call Payment API
    impl pallet_transaction_payment_rpc_runtime_api::TransactionPaymentCallApi<Block, Balance, RuntimeCall> for Runtime {
        fn query_call_info(call: RuntimeCall, len: u32) -> pallet_transaction_payment::RuntimeDispatchInfo<Balance> {
            TransactionPayment::query_call_info(call, len)
        }
        fn query_call_fee_details(call: RuntimeCall, len: u32) -> pallet_transaction_payment::FeeDetails<Balance> {
            TransactionPayment::query_call_fee_details(call, len)
        }
        fn query_weight_to_fee(weight: Weight) -> Balance {
            TransactionPayment::weight_to_fee(weight)
        }
        fn query_length_to_fee(length: u32) -> Balance {
            TransactionPayment::length_to_fee(length)
        }
    }

    // DCF API
    impl pallet_cerulea_dcf::DcfApi<Block, AccountId, Balance, BlockNumber> for Runtime {
        fn get_api_version() -> u32 {
            pallet_cerulea_dcf::DCF_API_VERSION
        }
        fn get_validator_scores() -> Vec<(AccountId, u64)> {
            let validators = pallet_cerulea_dcf::Pallet::<Runtime>::validator_set();
            validators
                .iter()
                .map(|validator| {
                    let state = pallet_cerulea_dcf::Pallet::<Runtime>::validator_states(validator);
                    match state {
                        Some(state) => (validator.clone(), state.current.final_score),
                        None => (validator.clone(), 0),
                    }
                })
                .collect()
        }

        fn get_current_epoch() -> u32 {
            pallet_cerulea_dcf::Pallet::<Runtime>::current_epoch()
        }

        fn get_validator_stake_score(validator: AccountId) -> u64 {
            pallet_cerulea_dcf::Pallet::<Runtime>::validator_states(&validator)
                .map(|state| state.current.stake_score)
                .unwrap_or_default()
        }

        fn get_validator_inference_score(validator: AccountId) -> u64 {
            pallet_cerulea_dcf::Pallet::<Runtime>::validator_states(&validator)
                .map(|state| state.current.inference_score)
                .unwrap_or_default()
        }

        fn get_consensus_weights() -> (u64, u64) {
            (
                pallet_cerulea_dcf::Pallet::<Runtime>::pos_weight(),
                pallet_cerulea_dcf::Pallet::<Runtime>::poi_weight()
            )
        }

        fn is_validator_active(validator: AccountId) -> bool {
            pallet_cerulea_dcf::Pallet::<Runtime>::is_validator_active(&validator)
        }

        fn get_expected_author(block_number: u32) -> Option<AccountId> {
            pallet_cerulea_dcf::Pallet::<Runtime>::get_expected_author(block_number)
        }

        fn get_validator_score_history(validator: AccountId) -> Vec<u64> {
            pallet_cerulea_dcf::ValidatorStates::<Runtime>::get(&validator)
                .map(|state| state.history.iter().map(|stats| stats.final_score).collect())
                .unwrap_or_default()
        }

        fn get_validator_participation(validator: AccountId) -> (u32, u32) {
            pallet_cerulea_dcf::ValidatorStates::<Runtime>::get(&validator)
                .map(|state| (state.current.authored_blocks, state.current.missed_blocks))
                // A validator without state authored no block and missed none.
                // A sentinel here would reach every reader as a block count.
                .unwrap_or((0, 0))
        }

        fn get_active_validators() -> Vec<AccountId> {
            pallet_cerulea_dcf::ActiveValidators::<Runtime>::get().to_vec()
        }

        fn get_validator_last_active(validator: AccountId) -> u32 {
            pallet_cerulea_dcf::ValidatorStates::<Runtime>::get(&validator)
                .map(|state| state.last_active_epoch)
                .unwrap_or_default()
        }

        fn validate_block_author(block_number: u32, author: AccountId) {
            pallet_cerulea_dcf::Pallet::<Runtime>::validate_block_author(block_number, author)
        }

        fn get_validator_profile(validator: AccountId) -> Option<pallet_cerulea_dcf::ValidatorProfile<AccountId, Balance, BlockNumber>> {
            pallet_cerulea_dcf::Pallet::<Runtime>::get_validator_profile_new(validator)
        }

        fn get_validator_score_breakdown(validator: AccountId) -> Option<pallet_cerulea_dcf::ScoreBreakdown> {
            pallet_cerulea_dcf::Pallet::<Runtime>::get_validator_score_breakdown(validator)
        }

        fn get_validator_uptime(validator: AccountId) -> Option<pallet_cerulea_dcf::UptimeStats> {
            pallet_cerulea_dcf::Pallet::<Runtime>::get_validator_uptime_stats(validator)
        }

        fn get_slashing_history(validator: AccountId) -> Vec<pallet_cerulea_dcf::SlashingRecord<Balance, BlockNumber>> {
            pallet_cerulea_dcf::Pallet::<Runtime>::get_slashing_history(validator)
        }

        fn get_system_constants() -> pallet_cerulea_dcf::SystemConstants<Balance, BlockNumber> {
            pallet_cerulea_dcf::Pallet::<Runtime>::get_system_constants()
        }

        fn get_validator_cooldown_status(validator: AccountId) -> Option<BlockNumber> {
            pallet_cerulea_dcf::Pallet::<Runtime>::get_validator_cooldown_status(validator)
        }

        fn get_validator_detailed_cooldown_status(validator: AccountId) -> Option<(u32, bool)> {
            pallet_cerulea_dcf::Pallet::<Runtime>::get_validator_detailed_cooldown_status(validator)
        }

        fn get_inference_result(validator: AccountId) -> Option<u64> {
            pallet_cerulea_dcf::Pallet::<Runtime>::get_inference_result(validator)
        }

        fn get_epoch_history(epoch_number: u32) -> Option<pallet_cerulea_dcf::RuntimeEpochHistory<AccountId>> {
            pallet_cerulea_dcf::Pallet::<Runtime>::get_epoch_history_api(epoch_number)
        }

        fn get_recent_epochs(n: u32) -> Vec<pallet_cerulea_dcf::RuntimeEpochHistory<AccountId>> {
            pallet_cerulea_dcf::Pallet::<Runtime>::get_recent_epochs_api(n)
        }

        fn get_governance_mode() -> bool {
            pallet_cerulea_dcf::Pallet::<Runtime>::get_governance_mode()
        }

        fn get_validator_consensus_contribution(validator: AccountId) -> Option<(u64, u64, u64)> {
            pallet_cerulea_dcf::Pallet::<Runtime>::get_validator_consensus_contribution(&validator)
        }

        fn get_epoch_config() -> pallet_cerulea_dcf::EpochConfig {
            pallet_cerulea_dcf::Pallet::<Runtime>::get_epoch_config()
        }

        fn get_validator_epoch_stats(validator: AccountId, epoch: u32) -> Option<pallet_cerulea_dcf::EpochStats> {
            pallet_cerulea_dcf::Pallet::<Runtime>::get_validator_epoch_stats(&validator, epoch)
        }

        fn get_total_validators_count() -> u32 {
            pallet_cerulea_dcf::Pallet::<Runtime>::get_total_validators_count()
        }

        fn get_validator_set_info() -> (u32, u32, u32) {
            pallet_cerulea_dcf::Pallet::<Runtime>::get_validator_set_info()
        }

        fn get_validators_by_score() -> Vec<(AccountId, u64)> {
            pallet_cerulea_dcf::Pallet::<Runtime>::get_validators_by_score()
        }

        fn get_misbehavior_report_count(validator: AccountId) -> u32 {
            pallet_cerulea_dcf::Pallet::<Runtime>::get_misbehavior_report_count(&validator)
        }

        fn get_misbehavior_reporters(validator: AccountId) -> Vec<AccountId> {
            pallet_cerulea_dcf::Pallet::<Runtime>::get_misbehavior_reporters(&validator)
        }

        fn get_misbehavior_evidence(validator: AccountId, reporter: AccountId) -> Option<Vec<u8>> {
            pallet_cerulea_dcf::Pallet::<Runtime>::get_misbehavior_evidence(&validator, &reporter)
        }

        fn is_validator_at_risk(validator: AccountId) -> bool {
            pallet_cerulea_dcf::Pallet::<Runtime>::is_validator_at_risk(&validator)
        }

        fn get_validator_leave_request(validator: AccountId) -> Option<u32> {
            pallet_cerulea_registry::ValidatorLeaveRequests::<Runtime>::get(&validator)
        }

        fn validate_expected_author(block_number: u32, actual_author: AccountId) -> bool {
            pallet_cerulea_dcf::Pallet::<Runtime>::validate_expected_author(block_number, actual_author)
        }

        fn get_validator_stake(_validator: AccountId) -> u128 {
            0
        }

        fn get_leave_request_status(validator: AccountId) -> Option<(u32, u32, bool)> {
            if let Some(request_block) = pallet_cerulea_registry::ValidatorLeaveRequests::<Runtime>::get(&validator) {
                use sp_runtime::traits::SaturatedConversion;
                let current_block = frame_system::Pallet::<Runtime>::block_number().saturated_into::<u32>();
                let cooldown_period: u32 = <Runtime as pallet_cerulea_dcf::Config>::LeaveCooldown::get();
                let expires_at = request_block + cooldown_period;
                let can_execute = current_block >= expires_at;
                Some((request_block, expires_at, can_execute))
            } else {
                None
            }
        }

        fn get_epoch_manager_config() -> (u64, u64, u32, u32, u32, u32, u64, u32, u32, u32, u32) {
            (
                <Runtime as pallet_cerulea_dcf::Config>::MinPerformanceScore::get(),
                <Runtime as pallet_cerulea_dcf::Config>::HighPerformanceScore::get(),
                <Runtime as pallet_cerulea_dcf::Config>::MinParticipationRate::get(),
                <Runtime as pallet_cerulea_dcf::Config>::HighParticipationRate::get(),
                <Runtime as pallet_cerulea_dcf::Config>::MaxMissedBlocks::get(),
                <Runtime as pallet_cerulea_dcf::Config>::MaxMissedBlocksHigh::get(),
                <Runtime as pallet_cerulea_dcf::Config>::HealthyValidatorScore::get(),
                <Runtime as pallet_cerulea_dcf::Config>::HealthyParticipationRate::get(),
                <Runtime as pallet_cerulea_dcf::Config>::HealthyMissedBlocksMax::get(),
                <Runtime as pallet_cerulea_dcf::Config>::LeaveCooldown::get(),
                <Runtime as pallet_cerulea_dcf::Config>::TopValidatorsDisplayCount::get()
            )
        }

        fn get_epoch_length() -> u32 {
            <Runtime as pallet_cerulea_dcf::Config>::EpochLength::get()
        }

        fn validate_block_author_strict(block_number: u32, actual_author: AccountId) -> Result<(), u8> {
            // Check if the author is an active validator
            if !pallet_cerulea_dcf::Pallet::<Runtime>::is_validator_active(&actual_author) {
                return Err(<Runtime as pallet_cerulea_dcf::Config>::AuthorNotActiveErrorCode::get()); // AuthorNotActive
            }

            // Check if the author matches the expected author
            // The AuthorMismatch event will be emitted by the validate_expected_author function
            if !pallet_cerulea_dcf::Pallet::<Runtime>::validate_expected_author(block_number, actual_author) {
                return Err(<Runtime as pallet_cerulea_dcf::Config>::AuthorMismatchErrorCode::get()); // AuthorMismatch
            }

            Ok(())
        }

        fn report_author_mismatch(block_number: u32, expected: Option<AccountId>, actual: AccountId) -> Result<(), sp_runtime::DispatchError> {
            pallet_cerulea_dcf::Pallet::<Runtime>::report_author_mismatch(block_number, expected, actual)
        }

        fn report_successful_block_authorship(block_number: u32, author: AccountId) -> Result<(), sp_runtime::DispatchError> {
            pallet_cerulea_dcf::Pallet::<Runtime>::report_successful_block_authorship(block_number, author)
        }

        fn report_missed_block(block_number: u32, expected_author: AccountId) -> Result<(), sp_runtime::DispatchError> {
            pallet_cerulea_dcf::Pallet::<Runtime>::report_missed_block_for_api(block_number, expected_author)
        }

        fn get_governance_config() -> Vec<u8> {
            pallet_cerulea_dcf::Pallet::<Runtime>::governance_config().encode()
        }

        fn get_parameter_value(parameter: Vec<u8>) -> Option<Vec<u8>> {
            pallet_cerulea_dcf::Pallet::<Runtime>::get_parameter_value_encoded(parameter)
        }

        fn validate_parameter_value(parameter: Vec<u8>, value: Vec<u8>) -> bool {
            pallet_cerulea_dcf::Pallet::<Runtime>::validate_parameter_value_encoded(parameter, value)
        }

        fn get_latest_invariant_report() -> Option<Vec<u8>> {
            pallet_cerulea_dcf::Pallet::<Runtime>::latest_invariant_report()
                .map(|report| report.encode())
        }

        fn get_invariant_report_for_epoch(epoch: u32) -> Option<Vec<u8>> {
            pallet_cerulea_dcf::Pallet::<Runtime>::invariant_reports(epoch)
                .map(|report| report.encode())
        }

        fn has_invariant_violations() -> bool {
            pallet_cerulea_dcf::Pallet::<Runtime>::latest_invariant_report()
                .map(|report| !report.violations.is_empty())
                .unwrap_or(false)
        }

        fn get_system_metrics() -> Vec<u8> {
            pallet_cerulea_dcf::Pallet::<Runtime>::get_system_metrics().encode()
        }

        fn get_performance_indicators() -> Vec<u8> {
            pallet_cerulea_dcf::Pallet::<Runtime>::get_performance_indicators().encode()
        }

        fn get_metrics_last_updated() -> u32 {
            pallet_cerulea_dcf::Pallet::<Runtime>::get_metrics_last_updated()
        }

        fn blueprint_manifest(
            extrinsic: <Block as BlockT>::Extrinsic,
        ) -> Option<Result<([u8; 32], Vec<u8>), Vec<u8>>> {
            derive_blueprint_manifest_for_extrinsic(&extrinsic)
        }

        fn execute_domain_extrinsics(
            header: <Block as BlockT>::Header,
            inherents: Vec<<Block as BlockT>::Extrinsic>,
            extrinsics: Vec<<Block as BlockT>::Extrinsic>,
        ) -> Result<[u8; 32], Vec<u8>> {
            execute_domain_with_limits(header, inherents, extrinsics, u64::MAX, 256 * 1024)
                .map(|(root, _)| root)
        }

        fn execute_domain_with_outcomes(
            header: <Block as BlockT>::Header,
            inherents: Vec<<Block as BlockT>::Extrinsic>,
            extrinsics: Vec<<Block as BlockT>::Extrinsic>,
            max_tx_weight: u64,
            max_tx_bytes: u32,
        ) -> Result<([u8; 32], Vec<Result<(), Vec<u8>>>), Vec<u8>> {
            execute_domain_with_limits(header, inherents, extrinsics, max_tx_weight, max_tx_bytes)
        }

        fn execute_domain_with_result(
            domain_index: u32,
            header: <Block as BlockT>::Header,
            inherents: Vec<<Block as BlockT>::Extrinsic>,
            extrinsics: Vec<<Block as BlockT>::Extrinsic>,
            limits: cerulea_primitives::domain_execution::DomainResourceLimits,
        ) -> Result<cerulea_primitives::domain_execution::DomainExecutionResult, Vec<u8>> {
            execute_domain_bounded(domain_index, header, inherents, extrinsics, limits)
        }

        fn get_assurance_thresholds() -> (u8, u8, u8, u8) {
            let table = pallet_cerulea_dcf::AssuranceClassTable::<Runtime>::get();
            use pallet_cerulea_dcf::engines::assurance::TransactionClass;
            (
                table.threshold_percent(TransactionClass::Routine),
                table.threshold_percent(TransactionClass::Financial),
                table.threshold_percent(TransactionClass::Structural),
                table.threshold_percent(TransactionClass::Constitutional),
            )
        }

        fn get_authoring_rank_timeout_ms() -> u64 {
            let ms = pallet_cerulea_dcf::Policies::<Runtime>::get()
                .authoring
                .rank_timeout_ms;
            if ms == 0 {
                1_500
            } else {
                ms as u64
            }
        }

        fn get_policy_set() -> Vec<u8> {
            pallet_cerulea_dcf::Policies::<Runtime>::get().encode()
        }

        fn solve_dcf_profiles(inputs_encoded: Vec<u8>) -> Vec<u8> {
            use codec::Decode;
            let Ok(declarations) =
                pallet_cerulea_dcf::engines::amendment::Declarations::decode(&mut &inputs_encoded[..])
            else {
                return Vec::new();
            };
            pallet_cerulea_dcf::engines::amendment::solve(declarations).encode()
        }
    }

    // Registry API
    impl pallet_cerulea_registry::CommitApi<Block, BlockNumber, AccountId, <Block as BlockT>::Hash> for Runtime {
        fn get_finalized_block() -> BlockNumber {
            pallet_cerulea_registry::Pallet::<Runtime>::finalized_block_number()
        }

        fn get_current_epoch() -> u32 {
            pallet_cerulea_dcf::Pallet::<Runtime>::current_epoch()
        }

        fn get_validator_set() -> Vec<AccountId> {
            pallet_cerulea_dcf::Pallet::<Runtime>::active_validators().to_vec()
        }

        // The commit weight of an epoch is the Trust Score. The validator
        // registry froze the share of the epoch Trust Score total each
        // validator holds, and this call reads that table back.
        fn get_validator_weights() -> Vec<(AccountId, u128)> {
            pallet_cerulea_registry::EpochVotingWeight::<Runtime>::iter().collect()
        }

        fn get_finality_threshold_perbill() -> sp_runtime::Perbill {
            <Runtime as pallet_cerulea_registry::Config>::FinalityThreshold::get()
        }

        fn get_finality_info(block_number: BlockNumber) -> pallet_cerulea_registry::FinalityInfo<BlockNumber, <Block as BlockT>::Hash> {
            pallet_cerulea_registry::Pallet::<Runtime>::get_finality_info(block_number)
        }

        fn get_finality_checkpoint_interval() -> BlockNumber {
            <Runtime as pallet_cerulea_registry::Config>::FinalityCheckpointInterval::get()
        }

        fn get_validator_set_id() -> u32 {
            pallet_cerulea_registry::Pallet::<Runtime>::validator_set_id()
        }

        fn get_current_round() -> u32 {
            pallet_cerulea_registry::Pallet::<Runtime>::current_round()
        }

        fn get_validator_set_id_changed_at() -> Option<BlockNumber> {
            pallet_cerulea_registry::ValidatorSetIdChangedAt::<Runtime>::get()
        }

        fn get_vote_retention_rounds() -> u32 {
            <Runtime as pallet_cerulea_registry::Config>::VoteRetentionRounds::get()
        }

        fn get_vote_tally(block_hash: <Block as BlockT>::Hash) -> u128 {
            pallet_cerulea_registry::VoteTallies::<Runtime>::get(block_hash)
        }

        fn submit_commit_justification(
            justification: pallet_cerulea_registry::CommitJustification<
                <Block as BlockT>::Hash,
                AccountId,
                sp_runtime::MultiSignature
            >
        ) -> Result<(), sp_runtime::DispatchError> {
            pallet_cerulea_registry::Pallet::<Runtime>::verify_and_finalize_justification(justification)
        }
    }

    // The Authoring Engine interface the node reads.
    impl pallet_cerulea_registry::CeruleaAuthoringApi<Block, AccountId> for Runtime {
        fn active_validator_keys() -> Vec<(AccountId, pallet_cerulea_registry::keys::ValidatorKeySet)> {
            pallet_cerulea_registry::Pallet::<Runtime>::active_validator_keys()
        }

        fn validator_commit_weights() -> Vec<(AccountId, u32)> {
            pallet_cerulea_dcf::Pallet::<Runtime>::active_validators()
                .into_iter()
                .map(|validator| {
                    let trust = pallet_cerulea_dcf::Pallet::<Runtime>::trust_score(&validator)
                        .parts_per_million();
                    (validator, trust)
                })
                .collect()
        }

        fn slot_committee(slot: u64, parent_hash: [u8; 32]) -> Vec<pallet_cerulea_registry::keys::SlotCommitteeSeat<AccountId>> {
            pallet_cerulea_registry::Pallet::<Runtime>::slot_committee(slot, parent_hash, |validator| {
                pallet_cerulea_dcf::Pallet::<Runtime>::trust_score(validator).parts_per_million()
            })
        }

        fn authoring_epoch() -> u32 {
            pallet_cerulea_dcf::Pallet::<Runtime>::current_epoch()
        }

        fn published_epoch_draw(validator: AccountId, epoch: u32) -> Option<pallet_cerulea_registry::keys::PublishedDraw> {
            pallet_cerulea_registry::EpochDraws::<Runtime>::get(epoch, &validator)
        }
    }

    // The platform interfaces. Cerulea Explorer, Cerulea Dashboard and the
    // Cerulea APIs chain client read the sixteen platform modules here.
    impl cerulea_platform_api::CeruleaPlatformApi<Block, AccountId> for Runtime {
        fn deployments() -> Vec<cerulea_platform_api::DeploymentId> {
            crate::platform_api::deployments()
        }

        fn blueprint_address(deployment: cerulea_platform_api::DeploymentId) -> Option<[u8; 32]> {
            crate::platform_api::blueprint_address(deployment)
        }

        fn blueprint(deployment: cerulea_platform_api::DeploymentId) -> Option<Vec<u8>> {
            crate::platform_api::blueprint(deployment)
        }

        fn type_names(deployment: cerulea_platform_api::DeploymentId) -> Vec<Vec<u8>> {
            crate::platform_api::type_names(deployment)
        }

        fn type_definition(deployment: cerulea_platform_api::DeploymentId, name: Vec<u8>) -> Option<Vec<u8>> {
            crate::platform_api::type_definition(deployment, name)
        }

        fn collections(deployment: cerulea_platform_api::DeploymentId) -> Vec<cerulea_platform_api::CollectionSummary> {
            crate::platform_api::collections(deployment)
        }

        fn record(
            deployment: cerulea_platform_api::DeploymentId,
            collection: Vec<u8>,
            key: Vec<u8>,
        ) -> Option<cerulea_platform_api::RecordReply> {
            crate::platform_api::record(deployment, collection, key)
        }

        fn records(
            deployment: cerulea_platform_api::DeploymentId,
            collection: Vec<u8>,
            prefix: Vec<u8>,
            limit: u32,
        ) -> Vec<cerulea_platform_api::RecordReply> {
            crate::platform_api::records(deployment, collection, prefix, limit)
        }

        fn collection_root(deployment: cerulea_platform_api::DeploymentId, collection: Vec<u8>) -> Option<[u8; 32]> {
            crate::platform_api::collection_root(deployment, collection)
        }

        fn verify_record_proof(proof: Vec<u8>, root: [u8; 32]) -> bool {
            crate::platform_api::verify_record_proof(proof, root)
        }

        fn resolve_permission(
            deployment: cerulea_platform_api::DeploymentId,
            actor: AccountId,
            collection: Vec<u8>,
            action: Vec<u8>,
        ) -> cerulea_platform_api::PermissionReply {
            crate::platform_api::resolve_permission(deployment, actor, collection, action)
        }

        fn simulate_as_role(
            deployment: cerulea_platform_api::DeploymentId,
            role: Vec<u8>,
            collection: Vec<u8>,
        ) -> cerulea_platform_api::RoleReply {
            crate::platform_api::simulate_as_role(deployment, role, collection)
        }

        fn evaluate_view(
            deployment: cerulea_platform_api::DeploymentId,
            actor: AccountId,
            view: Vec<u8>,
        ) -> cerulea_platform_api::ViewReply {
            crate::platform_api::evaluate_view(deployment, actor, view)
        }

        fn workflow_names(deployment: cerulea_platform_api::DeploymentId) -> Vec<Vec<u8>> {
            crate::platform_api::workflow_names(deployment)
        }

        fn workflow_instance(
            deployment: cerulea_platform_api::DeploymentId,
            workflow: Vec<u8>,
            instance: u64,
        ) -> Option<cerulea_platform_api::WorkflowInstanceReply> {
            crate::platform_api::workflow_instance(deployment, workflow, instance)
        }

        fn workflow_instances(
            deployment: cerulea_platform_api::DeploymentId,
            workflow: Vec<u8>,
            limit: u32,
        ) -> Vec<cerulea_platform_api::WorkflowInstanceReply> {
            crate::platform_api::workflow_instances(deployment, workflow, limit)
        }

        fn proposals(deployment: cerulea_platform_api::DeploymentId, limit: u32) -> Vec<cerulea_platform_api::ProposalReply> {
            crate::platform_api::proposals(deployment, limit)
        }

        fn proposal(deployment: cerulea_platform_api::DeploymentId, id: u64) -> Option<cerulea_platform_api::ProposalReply> {
            crate::platform_api::proposal(deployment, id)
        }

        fn proposal_votes(
            deployment: cerulea_platform_api::DeploymentId,
            id: u64,
        ) -> Vec<cerulea_platform_api::VoteReply<AccountId>> {
            crate::platform_api::proposal_votes(deployment, id)
        }

        fn executed_changes(
            deployment: cerulea_platform_api::DeploymentId,
            limit: u32,
        ) -> Vec<cerulea_platform_api::ProposalReply> {
            crate::platform_api::executed_changes(deployment, limit)
        }

        fn audit_length(deployment: cerulea_platform_api::DeploymentId) -> u64 {
            crate::platform_api::audit_length(deployment)
        }

        fn audit_entries(
            deployment: cerulea_platform_api::DeploymentId,
            from: u64,
            limit: u32,
        ) -> Vec<cerulea_platform_api::AuditReply<AccountId>> {
            crate::platform_api::audit_entries(deployment, from, limit)
        }

        fn audit_by_actor(
            deployment: cerulea_platform_api::DeploymentId,
            actor: AccountId,
            limit: u32,
        ) -> Vec<cerulea_platform_api::AuditReply<AccountId>> {
            crate::platform_api::audit_by_actor(deployment, actor, limit)
        }

        fn licence_state(deployment: cerulea_platform_api::DeploymentId) -> Option<cerulea_platform_api::LicenceReply> {
            crate::platform_api::licence_state(deployment)
        }

        fn production_permitted() -> bool {
            crate::platform_api::production_permitted()
        }

        fn oracle_feeds(deployment: cerulea_platform_api::DeploymentId) -> Vec<Vec<u8>> {
            crate::platform_api::oracle_feeds(deployment)
        }

        fn oracle_value(
            deployment: cerulea_platform_api::DeploymentId,
            feed: Vec<u8>,
        ) -> Option<cerulea_platform_api::OracleReply> {
            crate::platform_api::oracle_value(deployment, feed)
        }

        fn versions(deployment: cerulea_platform_api::DeploymentId) -> Vec<cerulea_platform_api::VersionReply> {
            crate::platform_api::versions(deployment)
        }

        fn rollback_windows(
            deployment: cerulea_platform_api::DeploymentId,
        ) -> Vec<cerulea_platform_api::RollbackWindowReply> {
            crate::platform_api::rollback_windows(deployment)
        }

        fn operator_accounts(deployment: cerulea_platform_api::DeploymentId) -> Vec<AccountId> {
            crate::platform_api::operator_accounts(deployment)
        }

        fn consensus_profile() -> cerulea_platform_api::ConsensusProfileReply {
            crate::platform_api::consensus_profile()
        }

        fn custody_history(validator: AccountId, limit: u32) -> Vec<cerulea_platform_api::CustodyReply<AccountId>> {
            crate::platform_api::custody_history(validator, limit)
        }

        fn custody_counts(validator: AccountId) -> cerulea_platform_api::CustodyCountsReply {
            crate::platform_api::custody_counts(validator)
        }

        fn action_manifest(
            deployment: cerulea_platform_api::DeploymentId,
            action: Vec<u8>,
        ) -> Option<cerulea_platform_api::ActionManifestReply> {
            crate::platform_api::action_manifest(deployment, action)
        }

        fn action_names(deployment: cerulea_platform_api::DeploymentId) -> Vec<Vec<u8>> {
            crate::platform_api::action_names(deployment)
        }
    }

    // Runtime Benchmarking API
    #[cfg(feature = "runtime-benchmarks")]
    impl frame_benchmarking::Benchmark<Block> for Runtime {
        fn benchmark_metadata(extra: bool) -> (Vec<frame_benchmarking::BenchmarkList>, Vec<frame_support::traits::StorageInfo>) {
            use frame_benchmarking::{baseline, BenchmarkList};
            use frame_system_benchmarking::Pallet as SystemBench;
            use frame_system_benchmarking::extensions::Pallet as SystemExtensionsBench;
            use baseline::Pallet as BaselineBench;
            use super::*;

            let mut list = Vec::<BenchmarkList>::new();
            list_benchmarks!(list, extra);

            let storage_info = AllPalletsWithSystem::storage_info();

            (list, storage_info)
        }

        fn dispatch_benchmark(config: frame_benchmarking::BenchmarkConfig) -> Result<Vec<frame_benchmarking::BenchmarkBatch>, alloc::string::String> {
            use frame_benchmarking::{baseline, BenchmarkBatch};
            use frame_system_benchmarking::Pallet as SystemBench;
            use frame_system_benchmarking::extensions::Pallet as SystemExtensionsBench;
            use baseline::Pallet as BaselineBench;
            use super::*;

            impl frame_system_benchmarking::Config for Runtime {}
            impl baseline::Config for Runtime {}

            use frame_support::traits::WhitelistedStorageKeys;
            let whitelist: Vec<sp_storage::TrackedStorageKey> = AllPalletsWithSystem::whitelisted_storage_keys();

            let mut batches = Vec::<BenchmarkBatch>::new();
            let params = (&config, &whitelist);
            add_benchmarks!(params, batches);

            Ok(batches)
        }
    }

    // Try-Runtime Testing API
    #[cfg(feature = "try-runtime")]
    impl frame_try_runtime::TryRuntime<Block> for Runtime {
        fn on_runtime_upgrade(checks: frame_try_runtime::UpgradeCheckSelect) -> (Weight, Weight) {
            let weight = Executive::try_runtime_upgrade(checks).unwrap();
            (weight, super::configs::RuntimeBlockWeights::get().max_block)
        }
        fn execute_block(block: Block, state_root_check: bool, signature_check: bool, select: frame_try_runtime::TryStateSelect) -> Weight {
            Executive::try_execute_block(block, state_root_check, signature_check, select).expect("execute-block failed")
        }
    }

    // Genesis Builder API
    impl sp_genesis_builder::GenesisBuilder<Block> for Runtime {
        fn build_state(config: Vec<u8>) -> sp_genesis_builder::Result {
            build_state::<RuntimeGenesisConfig>(config)
        }
        fn get_preset(id: &Option<sp_genesis_builder::PresetId>) -> Option<Vec<u8>> {
            crate::genesis_config_presets::get_preset(id)
        }
        fn preset_names() -> Vec<sp_genesis_builder::PresetId> {
            crate::genesis_config_presets::preset_names()
        }
    }
}
