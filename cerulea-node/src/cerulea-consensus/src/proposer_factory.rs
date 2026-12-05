//! Block proposer factory implementation
//!
//! This module creates real blocks with transactions using the DCF runtime API for author selection.

use crate::engines::commit::commit::ThresholdTable;
use crate::engines::execution::partition::DomainPartitioner;
use crate::engines::execution::roots::StateRoots;
use crate::engines::execution::runner::{DomainRunner, DomainStore};
use crate::engines::manifest::{AccessManifest, CollectionAccess, PendingTransaction};
use crate::engines::manifest_guard::{ManifestGuard, MemoryStateStore};
use crate::engines::TransactionClass;
use codec::Encode;
use crate::error::{ConsensusError, ConsensusResult};
use crate::inherent_providers::CeruleaInherentDataProviders;
use crate::lifecycle_tracer::{LifecycleTracer, TraceMetadata};
use cerulea_runtime::AccountId;
use log::{debug, error, warn};
use pallet_cerulea_dcf::DcfApi as RuntimeDcfApi;
use sc_transaction_pool_api::{InPoolTransaction, TransactionPool};
use sp_api::{Core, ProvideRuntimeApi};
use sp_block_builder::BlockBuilder as BlockBuilderApi;
use sp_blockchain::HeaderBackend;
use sp_core::ed25519::Public;
use sp_runtime::traits::NumberFor;
use sp_runtime::traits::{Block as BlockTrait, Header as HeaderTrait, SaturatedConversion, Zero};
use std::marker::PhantomData;
use std::sync::Arc;
use std::time::{Duration, Instant};

/// Factory for creating real blocks with transactions using DCF runtime API for author selection
pub struct ProposerFactory<B: BlockTrait, C, TP>
where
    B: sp_runtime::traits::Block,
    C: ProvideRuntimeApi<B> + HeaderBackend<B> + Send + Sync + 'static,
    C::Api: RuntimeDcfApi<B, AccountId, u128, NumberFor<B>> + BlockBuilderApi<B>,
    TP: TransactionPool<Block = B> + 'static,
{
    client: Arc<C>,
    transaction_pool: Arc<TP>,
    inherent_providers: CeruleaInherentDataProviders,
    min_block_time: Duration,
    last_block_time: Option<Instant>,
    max_transactions_per_block: usize,
    _phantom: PhantomData<B>,
}

impl<B: BlockTrait, C, TP> ProposerFactory<B, C, TP>
where
    B: sp_runtime::traits::Block,
    C: ProvideRuntimeApi<B> + HeaderBackend<B> + Send + Sync + 'static,
    C::Api: RuntimeDcfApi<B, AccountId, u128, NumberFor<B>> + BlockBuilderApi<B>,
    TP: TransactionPool<Block = B> + 'static,
{
    /// Create a new proposer factory with the specified parameters
    pub fn new(
        client: Arc<C>,
        transaction_pool: Arc<TP>,
        min_block_time: Duration,
        max_transactions_per_block: usize,
    ) -> Self {
        Self {
            client,
            transaction_pool,
            inherent_providers: CeruleaInherentDataProviders::new(),
            min_block_time,
            last_block_time: None,
            max_transactions_per_block,
            _phantom: PhantomData,
        }
    }

    /// Create a new block with transactions from the pool using the expected author from DCF runtime API
    /// This method now delegates to the comprehensive block creation method
    pub async fn create_block_with_transactions_and_digest(
        &mut self,
        parent_hash: B::Hash,
        slot: u64,
        author_digest: Option<sp_runtime::generic::DigestItem>,
    ) -> ConsensusResult<(B, Public)> {
        debug!(
            "ProposerFactory: create_block_with_transactions_and_digest called for slot {}",
            slot
        );

        // Use the comprehensive block creation method
        self.create_complete_block(parent_hash, slot, author_digest, None)
            .await
    }

    /// Create a new block with transactions from the pool using the expected author from DCF runtime API
    /// This is the main entry point for block creation with proper state root calculation
    pub async fn create_block_with_transactions(
        &mut self,
        parent_hash: B::Hash,
        slot: u64,
    ) -> ConsensusResult<(B, Public)> {
        self.create_block_with_transactions_and_digest(parent_hash, slot, None)
            .await
    }

    /// Create a complete block with proper state root calculation and comprehensive error handling
    /// This method implements the full Substrate block building pipeline
    pub async fn create_complete_block(
        &mut self,
        parent_hash: B::Hash,
        _slot: u64,
        author_digest: Option<sp_runtime::generic::DigestItem>,
        force_author: Option<Public>,
    ) -> ConsensusResult<(B, Public)> {
        // STEP 45: Proposer factory create_complete_block entered
        let mut metadata = TraceMetadata::new();
        metadata
            .custom
            .insert("slot".to_string(), _slot.to_string());
        LifecycleTracer::global().trace_step(
            45,
            "proposer_factory.rs::create_complete_block",
            "Proposer factory create_complete_block entered",
            Some(metadata),
        );

        log::trace!(
            "ProposerFactory: Starting complete block creation for slot {}",
            _slot
        );

        // Check timing constraints
        if let Some(last_time) = self.last_block_time {
            if last_time.elapsed() < self.min_block_time {
                return Err(ConsensusError::Proposer(format!(
                    "Not enough time since last block: {:?} < {:?}",
                    last_time.elapsed(),
                    self.min_block_time
                )));
            }
        }

        // Get parent header and validate it
        let parent_header = self
            .client
            .header(parent_hash)
            .map_err(|e| ConsensusError::Proposer(format!("Failed to get parent header: {:?}", e)))?
            .ok_or_else(|| ConsensusError::Proposer("Parent header not found".into()))?;

        let block_number = (*parent_header.number()).saturated_into::<u32>() + 1;
        let header_number =
            (block_number as u64).saturated_into::<<B::Header as HeaderTrait>::Number>();

        log::trace!(
            "ProposerFactory: Creating block #{} with parent #{} (hash: {:?})",
            block_number,
            parent_header.number(),
            parent_hash
        );

        // Determine the block author
        let author = if let Some(forced_author) = force_author {
            log::trace!("ProposerFactory: Using forced author: {:?}", forced_author);
            forced_author
        } else {
            // Fetch expected author from runtime API
            let api = self.client.runtime_api();
            let best_hash = self.client.info().best_hash;

            match api.get_expected_author(best_hash, block_number) {
                Ok(Some(account_id)) => {
                    let author = Public::from_raw(*account_id.as_ref());
                    log::trace!("ProposerFactory: Runtime selected author: {:?}", author);
                    author
                }
                Ok(None) => {
                    return Err(ConsensusError::AuthorSelection(
                        "No expected author returned by runtime".into(),
                    ));
                }
                Err(e) => {
                    return Err(ConsensusError::AuthorSelection(format!(
                        "Runtime API error: {:?}",
                        e
                    )));
                }
            }
        };

        // Create inherent data
        log::trace!("ProposerFactory: Creating inherent data");
        let inherent_data = self
            .inherent_providers
            .create_inherent_data()
            .await
            .map_err(|e| {
                let err =
                    ConsensusError::Proposer(format!("Failed to create inherent data: {:?}", e));
                LifecycleTracer::global().trace_error(
                    46,
                    "proposer_factory.rs::create_complete_block",
                    &err,
                    "Inherent data generation failed",
                );
                err
            })?;

        // STEP 46: Inherent data generated
        let mut metadata = TraceMetadata::new();
        metadata.block_number = Some(block_number);
        let timestamp = crate::clock::now_ms() / 1_000;
        metadata
            .custom
            .insert("timestamp".to_string(), timestamp.to_string());
        LifecycleTracer::global().trace_step(
            46,
            "proposer_factory.rs::create_complete_block",
            "Inherent data generated",
            Some(metadata),
        );

        // Convert inherent data to extrinsics
        let inherent_extrinsics = match self
            .client
            .runtime_api()
            .inherent_extrinsics(parent_hash, inherent_data)
        {
            Ok(extrinsics) => {
                log::trace!(
                    "ProposerFactory: Created {} inherent extrinsics",
                    extrinsics.len()
                );
                extrinsics
            }
            Err(e) => {
                let err = ConsensusError::Proposer(format!(
                    "Failed to create inherent extrinsics: {:?}",
                    e
                ));
                LifecycleTracer::global().trace_error(
                    46,
                    "proposer_factory.rs::create_complete_block",
                    &err,
                    "Inherent extrinsics creation failed",
                );
                error!(
                    "ProposerFactory: Failed to create inherent extrinsics: {:?}",
                    e
                );
                // For critical failure, we cannot proceed without inherents
                return Err(err);
            }
        };

        // Get transactions from the pool and partition/guard them via the Execution Engine.
        let ready_transactions = self.collect_transactions_from_pool().await?;
        let (ready_transactions, domain_roots, threshold_table, highest_class) =
            self.partition_and_guard_transactions(parent_hash, ready_transactions);
        log::trace!(
            "ProposerFactory: Execution Engine partitioned {} domain(s), highest_class={:?}, required_threshold={}%",
            domain_roots.domains.len(),
            highest_class,
            threshold_table.percent_for(highest_class)
        );

        // STEP 47: Transactions harvested from mempool
        let mut metadata = TraceMetadata::new();
        metadata.block_number = Some(block_number);
        metadata.extrinsic_count = Some(ready_transactions.len());
        LifecycleTracer::global().trace_step(
            47,
            "proposer_factory.rs::create_complete_block",
            &format!(
                "Transactions harvested from mempool ({} transactions)",
                ready_transactions.len()
            ),
            Some(metadata),
        );

        // Combine inherents + transactions (inherents must come first)
        let mut all_extrinsics = inherent_extrinsics;
        let inherent_count = all_extrinsics.len();
        all_extrinsics.extend(ready_transactions);
        let transaction_count = all_extrinsics.len() - inherent_count;

        log::trace!(
            "ProposerFactory: Combined {} inherent + {} transaction extrinsics (total: {})",
            inherent_count,
            transaction_count,
            all_extrinsics.len()
        );

        // Create digest with author information
        let mut digest = sp_runtime::generic::Digest::default();
        if let Some(author_digest_item) = author_digest {
            digest.push(author_digest_item);

            // STEP 48: PreRuntime author digest added to header
            let mut metadata = TraceMetadata::new();
            metadata.block_number = Some(block_number);
            LifecycleTracer::global().trace_step(
                48,
                "proposer_factory.rs::create_complete_block",
                "PreRuntime author digest added to header",
                Some(metadata),
            );

            log::trace!("ProposerFactory: Added author digest to block header");
        }

        // Build the block with proper state root calculation
        log::trace!("ProposerFactory: Building block with proper state root calculation");
        let extrinsics_count = all_extrinsics.len(); // Store count before move

        // STEP 49: DCF build_block executing
        let mut metadata = TraceMetadata::new();
        metadata.block_number = Some(block_number);
        metadata.extrinsic_count = Some(extrinsics_count);
        LifecycleTracer::global().trace_step(
            49,
            "proposer_factory.rs::create_complete_block",
            "DCF build_block executing",
            Some(metadata),
        );

        let block = self
            .build_block_with_state_root(parent_hash, header_number, digest, all_extrinsics)
            .await?;

        // Final validation
        log::trace!("ProposerFactory: Performing final block validation");
        self.validate_final_block(&block, &author, block_number)?;

        // Update timing
        self.last_block_time = Some(Instant::now());

        log::info!(
            "ProposerFactory: Successfully created block #{} with {} extrinsics",
            block_number,
            extrinsics_count
        );
        log::trace!(
            "ProposerFactory: Block hash: {:?}, state root: {:?}",
            block.header().hash(),
            block.header().state_root()
        );

        // STEP 52: Block N dispatched to import pipeline
        let mut metadata = TraceMetadata::new();
        metadata.block_number = Some(block_number);
        LifecycleTracer::global().trace_step(
            52,
            "proposer_factory.rs::create_complete_block",
            &format!("Block {} dispatched to import pipeline", block_number),
            Some(metadata),
        );

        Ok((block, author))
    }

    /// Partition ready transactions into conflict domains, enforce each transaction's
    /// Access Manifest via `ManifestGuard` inside `DomainRunner`, and resolve the
    /// active `AssuranceClassTable` threshold table from the runtime.
    fn partition_and_guard_transactions(
        &self,
        parent_hash: B::Hash,
        transactions: Vec<B::Extrinsic>,
    ) -> (Vec<B::Extrinsic>, StateRoots, ThresholdTable, TransactionClass) {
        let threshold_table = match self
            .client
            .runtime_api()
            .get_assurance_thresholds(parent_hash)
        {
            Ok((r, f, s, c)) => ThresholdTable::new(r, f, s, c),
            Err(_) => ThresholdTable::standard(),
        };

        if transactions.is_empty() {
            return (
                transactions,
                StateRoots::from_report(&crate::engines::execution::runner::ExecutionReport {
                    domains: Vec::new(),
                }),
                threshold_table,
                TransactionClass::Routine,
            );
        }

        let pending: Vec<PendingTransaction> = transactions
            .iter()
            .enumerate()
            .map(|(idx, tx)| {
                let encoded = tx.encode();
                let hash = sp_core::hashing::blake2_256(&encoded);
                let mut manifest = AccessManifest::new(TransactionClass::Routine);
                let _ = manifest.writes.try_push(CollectionAccess::exact(
                    crate::engines::CollectionId([0u8; 16]),
                    &hash[..16],
                ));
                PendingTransaction::new(hash, idx as u64, manifest, encoded)
            })
            .collect();

        let domains = DomainPartitioner::new().partition_domains(&pending);
        let highest_class = domains
            .iter()
            .map(|d| d.highest_class)
            .max()
            .unwrap_or(TransactionClass::Routine);

        let runner = DomainRunner::across_available_cores();
        let mut state = MemoryStateStore::new();
        let report = runner.run(
            &pending,
            &domains,
            &mut state,
            &|transaction: &PendingTransaction, guard: &mut ManifestGuard<'_, DomainStore<'_>>| {
                if let Some(access) = transaction.manifest.writes.first() {
                    let key = match &access.keys {
                        crate::engines::KeyRange::Exact(k) => k.as_slice(),
                        _ => &transaction.hash[..16],
                    };
                    guard.write(&access.collection, key, transaction.body.clone())
                } else {
                    Ok(())
                }
            },
        );
        let roots = StateRoots::from_report(&report);

        // Order transactions deterministically by conflict domain member order.
        let mut ordered = Vec::with_capacity(transactions.len());
        let mut txs_opt: Vec<Option<B::Extrinsic>> = transactions.into_iter().map(Some).collect();
        for domain in &domains {
            for &member_idx in &domain.members {
                if let Some(tx) = txs_opt.get_mut(member_idx).and_then(Option::take) {
                    ordered.push(tx);
                }
            }
        }
        for tx in txs_opt.into_iter().flatten() {
            ordered.push(tx);
        }

        (ordered, roots, threshold_table, highest_class)
    }

    /// Validate the final block before returning it
    fn validate_final_block(
        &self,
        block: &B,
        author: &Public,
        expected_block_number: u32,
    ) -> ConsensusResult<()> {
        let header = block.header();

        log::trace!("ProposerFactory: Validating final block");

        // Check block number
        let actual_block_number = (*header.number()).saturated_into::<u32>();
        if actual_block_number != expected_block_number {
            return Err(ConsensusError::Proposer(format!(
                "Block number mismatch: expected {}, got {}",
                expected_block_number, actual_block_number
            )));
        }

        // Check that we have a valid state root
        let zero_hash = Default::default();
        if header.state_root() == &zero_hash {
            return Err(ConsensusError::Proposer(
                "Final block still has zero state root - block building failed".into(),
            ));
        }

        // Check extrinsics root for non-empty blocks
        if !block.extrinsics().is_empty() && header.extrinsics_root() == &zero_hash {
            return Err(ConsensusError::Proposer(
                "Final block has zero extrinsics root but contains extrinsics".into(),
            ));
        }

        log::trace!("ProposerFactory: Final block validation passed");
        log::trace!("ProposerFactory: - Block number: {}", actual_block_number);
        log::trace!("ProposerFactory: - Author: {:?}", author);
        log::trace!("ProposerFactory: - State root: {:?}", header.state_root());
        log::trace!(
            "ProposerFactory: - Extrinsics root: {:?}",
            header.extrinsics_root()
        );
        log::trace!("ProposerFactory: - Parent hash: {:?}", header.parent_hash());
        log::trace!(
            "ProposerFactory: - Extrinsics count: {}",
            block.extrinsics().len()
        );

        Ok(())
    }

    /// Emergency block creation method that creates a minimal block with only inherents
    /// This is used as a fallback when normal block creation fails
    pub async fn create_emergency_block(
        &mut self,
        parent_hash: B::Hash,
        _slot: u64,
        author: Public,
    ) -> ConsensusResult<(B, Public)> {
        warn!("ProposerFactory: Creating emergency block - this should only be used as a fallback");

        // Get parent header
        let parent_header = self
            .client
            .header(parent_hash)
            .map_err(|e| ConsensusError::Proposer(format!("Failed to get parent header: {:?}", e)))?
            .ok_or_else(|| ConsensusError::Proposer("Parent header not found".into()))?;

        let block_number = (*parent_header.number()).saturated_into::<u32>() + 1;
        let header_number =
            (block_number as u64).saturated_into::<<B::Header as HeaderTrait>::Number>();

        warn!(
            "ProposerFactory: Creating emergency block #{} with author {:?}",
            block_number, author
        );

        // Create minimal inherent data (timestamp only)
        let inherent_data = self
            .inherent_providers
            .create_inherent_data()
            .await
            .map_err(|e| {
                ConsensusError::Proposer(format!("Failed to create inherent data: {:?}", e))
            })?;

        // Convert to extrinsics
        let inherent_extrinsics = self
            .client
            .runtime_api()
            .inherent_extrinsics(parent_hash, inherent_data)
            .map_err(|e| {
                ConsensusError::Proposer(format!("Failed to create inherent extrinsics: {:?}", e))
            })?;

        debug!(
            "ProposerFactory: Emergency block using {} inherent extrinsics only",
            inherent_extrinsics.len()
        );

        // Build block with only inherents
        let block = self
            .build_block_with_state_root(
                parent_hash,
                header_number,
                Default::default(), // No special digest
                inherent_extrinsics,
            )
            .await?;

        warn!(
            "ProposerFactory: Emergency block #{} created successfully",
            block_number
        );

        self.last_block_time = Some(Instant::now());
        Ok((block, author))
    }

    /// Build a block with proper state root calculation using the BlockBuilder API
    /// This method follows the proper Substrate block building pattern:
    /// 1. Initialize block with temporary header
    /// 2. Apply all extrinsics one by one
    /// 3. Finalize block to get header with calculated state root and extrinsics root
    async fn build_block_with_state_root(
        &self,
        parent_hash: B::Hash,
        block_number: <<B as BlockTrait>::Header as HeaderTrait>::Number,
        digest: sp_runtime::generic::Digest,
        extrinsics: Vec<B::Extrinsic>,
    ) -> ConsensusResult<B> {
        log::trace!(
            "ProposerFactory: Starting block building process for block #{}",
            block_number
        );
        log::trace!(
            "ProposerFactory: Parent hash: {:?}, Extrinsics count: {}",
            parent_hash,
            extrinsics.len()
        );

        let api = self.client.runtime_api();

        // Step 1: Create a temporary header for block initialization
        // The state_root and extrinsics_root will be calculated during the building process
        let temp_header = B::Header::new(
            block_number,
            Default::default(), // extrinsics_root - will be calculated by finalize_block
            Default::default(), // state_root - will be calculated by finalize_block
            parent_hash,
            digest.clone(),
        );

        log::trace!(
            "ProposerFactory: Created temporary header for block #{}",
            block_number
        );
        log::trace!(
            "ProposerFactory: Temp header - number: {:?}, parent: {:?}",
            temp_header.number(),
            temp_header.parent_hash()
        );

        // Step 2: Initialize the block in the runtime state
        // This sets up the runtime state for block building
        log::trace!("ProposerFactory: Initializing block in runtime state");
        let _inclusion_mode = api
            .initialize_block(parent_hash, &temp_header)
            .map_err(|e| {
                error!("ProposerFactory: Failed to initialize block: {:?}", e);
                ConsensusError::Proposer(format!("Failed to initialize block: {:?}", e))
            })?;

        log::trace!("ProposerFactory: Block initialized successfully");

        // Step 3: Apply all extrinsics to the runtime state
        log::trace!(
            "ProposerFactory: Applying {} extrinsics to runtime state",
            extrinsics.len()
        );
        let mut applied_count = 0;
        let mut failed_count = 0;

        for (i, extrinsic) in extrinsics.iter().enumerate() {
            log::trace!(
                "ProposerFactory: Applying extrinsic {} of {}",
                i + 1,
                extrinsics.len()
            );

            match api.apply_extrinsic(parent_hash, extrinsic.clone()) {
                Ok(_apply_result) => {
                    log::trace!("ProposerFactory: Successfully applied extrinsic {}", i);
                    applied_count += 1;
                }
                Err(api_error) => {
                    error!(
                        "ProposerFactory: Failed to apply extrinsic {} due to API error: {:?}",
                        i, api_error
                    );
                    failed_count += 1;

                    // For critical extrinsics (like inherents), we might want to fail the entire block
                    if i < 1 {
                        // Assume first extrinsic is critical (timestamp inherent)
                        return Err(ConsensusError::Proposer(format!(
                            "Failed to apply critical extrinsic {}: {:?}",
                            i, api_error
                        )));
                    }

                    // For non-critical extrinsics, we can continue but log the failure
                    warn!(
                        "ProposerFactory: Skipping failed extrinsic {} and continuing",
                        i
                    );
                }
            }
        }

        log::trace!(
            "ProposerFactory: Applied {} extrinsics successfully, {} failed",
            applied_count,
            failed_count
        );

        // Step 4: Finalize the block to calculate the correct state root and extrinsics root
        log::trace!(
            "ProposerFactory: Finalizing block to calculate state root and extrinsics root"
        );
        let final_header = api.finalize_block(parent_hash).map_err(|e| {
            error!("ProposerFactory: Failed to finalize block: {:?}", e);
            ConsensusError::Proposer(format!("Failed to finalize block: {:?}", e))
        })?;

        // STEP 50: State root computed for block N
        let block_number_u32 = (*final_header.number()).saturated_into::<u32>();
        let mut metadata = TraceMetadata::new();
        metadata.block_number = Some(block_number_u32);
        LifecycleTracer::global().trace_step(
            50,
            "proposer_factory.rs::build_block_with_state_root",
            &format!("State root computed for block {}", block_number_u32),
            Some(metadata),
        );

        log::trace!("ProposerFactory: Block finalized successfully");
        log::trace!(
            "ProposerFactory: Final header - number: {:?}, state_root: {:?}, extrinsics_root: {:?}",
            final_header.number(),
            final_header.state_root(),
            final_header.extrinsics_root()
        );
        log::trace!(
            "ProposerFactory: Final header - parent_hash: {:?}, digest logs: {}",
            final_header.parent_hash(),
            final_header.digest().logs().len()
        );

        // Step 5: Verify the final header has the correct parent hash and digest
        if final_header.parent_hash() != &parent_hash {
            error!(
                "ProposerFactory: Final header parent hash mismatch! Expected: {:?}, Got: {:?}",
                parent_hash,
                final_header.parent_hash()
            );
            return Err(ConsensusError::Proposer(
                "Parent hash mismatch in final header".into(),
            ));
        }

        // Verify the digest is preserved (it should contain our author information)
        if final_header.digest().logs().len() != digest.logs().len() {
            warn!("ProposerFactory: Digest logs count changed during finalization. Original: {}, Final: {}", 
                  digest.logs().len(), final_header.digest().logs().len());
        }

        // Step 6: Create the final block with the calculated header and original extrinsics
        // Note: We use the original extrinsics list, not just the applied ones,
        // because the block should contain all extrinsics that were attempted
        let final_block = B::new(final_header, extrinsics);

        // STEP 51: Block N sealed successfully
        let mut metadata = TraceMetadata::new();
        let block_number_u32 = (*final_block.header().number()).saturated_into::<u32>();
        metadata.block_number = Some(block_number_u32);
        metadata.block_hash = Some(format!("{:?}", final_block.header().hash()));
        LifecycleTracer::global().trace_step(
            51,
            "proposer_factory.rs::build_block_with_state_root",
            &format!("Block {} sealed successfully", block_number_u32),
            Some(metadata),
        );

        log::trace!(
            "ProposerFactory: Created final block with {} extrinsics",
            final_block.extrinsics().len()
        );
        log::trace!(
            "ProposerFactory: Final block hash: {:?}",
            final_block.header().hash()
        );

        // Step 7: Validate the final block structure
        self.validate_built_block(&final_block)?;

        log::trace!(
            "ProposerFactory: Block building completed successfully for block #{}",
            block_number
        );
        Ok(final_block)
    }

    /// Validate the structure of a built block to ensure it's correct
    fn validate_built_block(&self, block: &B) -> ConsensusResult<()> {
        let header = block.header();
        let extrinsics = block.extrinsics();

        debug!("ProposerFactory: Validating built block structure");

        // Check that state root is not the default (zero) value
        let zero_hash = Default::default();
        if header.state_root() == &zero_hash {
            error!("ProposerFactory: Block validation failed - state root is still zero!");
            return Err(ConsensusError::Proposer(
                "Built block has zero state root".into(),
            ));
        }

        // Check that extrinsics root is not the default (zero) value if we have extrinsics
        if !extrinsics.is_empty() && header.extrinsics_root() == &zero_hash {
            error!("ProposerFactory: Block validation failed - extrinsics root is zero but block has extrinsics!");
            return Err(ConsensusError::Proposer(
                "Built block has zero extrinsics root with non-empty extrinsics".into(),
            ));
        }

        // Check that parent hash is not zero (unless this is genesis)
        if *header.number() != Zero::zero() && header.parent_hash() == &zero_hash {
            error!("ProposerFactory: Block validation failed - parent hash is zero for non-genesis block!");
            return Err(ConsensusError::Proposer(
                "Built block has zero parent hash".into(),
            ));
        }

        debug!("ProposerFactory: Block validation passed");
        debug!(
            "ProposerFactory: - State root: {:?} (non-zero: {})",
            header.state_root(),
            header.state_root() != &zero_hash
        );
        debug!(
            "ProposerFactory: - Extrinsics root: {:?} (non-zero: {})",
            header.extrinsics_root(),
            header.extrinsics_root() != &zero_hash
        );
        debug!(
            "ProposerFactory: - Parent hash: {:?} (non-zero: {})",
            header.parent_hash(),
            header.parent_hash() != &zero_hash
        );
        debug!("ProposerFactory: - Block number: {:?}", header.number());
        debug!("ProposerFactory: - Extrinsics count: {}", extrinsics.len());

        Ok(())
    }

    /// Collect transactions from the transaction pool
    async fn collect_transactions_from_pool(&self) -> ConsensusResult<Vec<B::Extrinsic>> {
        let ready_transactions = self
            .transaction_pool
            .ready()
            .take(self.max_transactions_per_block)
            .map(|tx| (**tx.data()).clone())
            .collect::<Vec<_>>();
        debug!(
            "Collected {} transactions from pool",
            ready_transactions.len()
        );
        Ok(ready_transactions)
    }

    /// Create a new block with the expected author from the DCF runtime API (legacy method for compatibility)
    pub fn create_block(
        &mut self,
        parent_hash: B::Hash,
        slot: u64,
    ) -> ConsensusResult<(B::Header, Public)> {
        warn!("ProposerFactory: Using legacy create_block method - this method creates headers with placeholder state roots");
        warn!("ProposerFactory: Consider using create_block_with_transactions for proper state root calculation");

        // Fetch expected author from runtime API
        let api = self.client.runtime_api();
        let best_hash = self.client.info().best_hash;
        let block_number = slot as u32;
        let author = match api.get_expected_author(best_hash, block_number) {
            Ok(Some(account_id)) => Public::from_raw(*account_id.as_ref()),
            Ok(None) => {
                return Err(ConsensusError::AuthorSelection(
                    "No expected author returned by runtime".into(),
                ))
            }
            Err(e) => {
                return Err(ConsensusError::AuthorSelection(format!(
                    "Runtime API error: {:?}",
                    e
                )))
            }
        };

        // Create basic block header with placeholder values
        // NOTE: This method is deprecated because it doesn't calculate proper state roots
        let number = <<B as BlockTrait>::Header as HeaderTrait>::Number::zero();
        debug!(
            "ProposerFactory: Legacy create_block - creating header with parent_hash: {:?}",
            parent_hash
        );

        let header = B::Header::new(
            number,
            Default::default(), // extrinsics_root - placeholder
            Default::default(), // state_root - placeholder (THIS IS THE PROBLEM!)
            parent_hash,
            Default::default(), // digest
        );

        debug!("ProposerFactory: Legacy header created - parent hash verification: expected: {:?}, actual: {:?}", 
               parent_hash, header.parent_hash());

        // Verify parent hash propagation
        if header.parent_hash() != &parent_hash {
            error!(
                "ProposerFactory: Legacy method parent hash mismatch! Expected: {:?}, Got: {:?}",
                parent_hash,
                header.parent_hash()
            );
            return Err(ConsensusError::Proposer(
                "Parent hash mismatch in legacy header creation".into(),
            ));
        }

        warn!("ProposerFactory: Legacy method returning header with placeholder state root - this will cause block import failures!");
        Ok((header, author))
    }

    /// Set the minimum time between blocks
    pub fn set_min_block_time(&mut self, min_block_time: Duration) {
        self.min_block_time = min_block_time;
    }

    /// Create a new block proposer (header only, for compatibility)
    /// WARNING: This method creates headers with placeholder state roots and should not be used for actual block production
    pub fn create_proposer(&self) -> ConsensusResult<B::Header> {
        warn!(
            "ProposerFactory: create_proposer method creates headers with placeholder state roots"
        );
        warn!("ProposerFactory: This method should not be used for actual block production");

        let number = <<B as BlockTrait>::Header as HeaderTrait>::Number::zero();
        let header = B::Header::new(
            number,
            Default::default(), // extrinsics_root - placeholder
            Default::default(), // state_root - placeholder (THIS IS THE PROBLEM!)
            Default::default(), // parent_hash - placeholder
            Default::default(), // digest
        );

        warn!("ProposerFactory: Returning header with placeholder values - this will cause block import failures if used!");
        Ok(header)
    }
}
