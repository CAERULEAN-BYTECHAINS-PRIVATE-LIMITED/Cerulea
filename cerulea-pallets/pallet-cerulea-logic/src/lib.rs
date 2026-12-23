//! The Cerulea logic module.
//!
//! The logic module is the Blueprint interpreter. Four operations drive
//! it. Install a Blueprint. Execute an action. Evaluate an expression.
//! Evaluate a view.
//!
//! Three properties hold for every operation.
//!
//! 1. **Metered.** Every step charges against a budget the runtime sets.
//!    An evaluation that spends the budget aborts.
//! 2. **Deterministic.** The interpreter reads the Blockchain clock and
//!    the caller identity alone. Two nodes therefore reach the same
//!    result.
//! 3. **Bounded.** Every loop is a fold with a declared element count. The
//!    count is known before the fold runs, so termination is proven
//!    rather than assumed.
//!
//! Installation derives the deployment identifier from the content
//! address of the Blueprint. A change to any part of a Blueprint
//! therefore produces a new deployment identifier, and the Blueprint a
//! deployment runs is always the Blueprint its identifier names.

#![cfg_attr(not(feature = "std"), no_std)]

extern crate alloc;

pub mod evm_substrate;
pub mod execute;
pub mod manifest_guard;
pub mod setup;
pub mod view;
pub mod wasm_substrate;
pub mod weights;

#[cfg(test)]
mod effects_tests;
#[cfg(test)]
mod mock;
#[cfg(test)]
mod tests;
#[cfg(test)]
mod tests_support;

pub use execute::{ExecutionOutcome, NoWorkflows, TransitionSink};
pub use setup::{BlueprintSetup, OnChainSetup};
pub use pallet::*;
pub use view::Row;
pub use weights::WeightInfo;

use alloc::{vec, vec::Vec};
use cerulea_blueprint::{
    collections::KeyRange,
    expression::{Env, Expr, Meter},
    fold::CollectionView,
    types::{CollectionId, Identity, ParamName, Timestamp, Value},
    Blueprint, Path,
};
use codec::Decode;
use core::marker::PhantomData;
use frame_support::pallet_prelude::*;
use frame_system::pallet_prelude::*;
use pallet_cerulea_identity::IdentityRegistry;
use pallet_cerulea_permission::PermissionMatrix;
use pallet_cerulea_schema::{
    access::PermissionGate,
    primitives::{name_of, BoundedName, DeploymentId},
    registry::SchemaRegistrar,
};
use pallet_cerulea_state::RecordStore;

/// A read over the record store, shaped for the expression evaluator.
///
/// A fold over a collection range asks this view for the records the
/// range reaches. The view answers in canonical key order, so two nodes
/// fold in the same order.
pub struct StateView<T: Config> {
    deployment: DeploymentId,
    limit: u32,
    marker: PhantomData<T>,
}

impl<T: Config> StateView<T> {
    /// Build a view over one deployment.
    pub fn new(deployment: DeploymentId, limit: u32) -> Self {
        StateView {
            deployment,
            limit,
            marker: PhantomData,
        }
    }
}

impl<T: Config> core::fmt::Debug for StateView<T> {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        f.write_str("StateView")
    }
}

impl<T: Config> CollectionView for StateView<T> {
    fn records(&self, collection: &CollectionId, keys: &KeyRange) -> Vec<Value> {
        T::Records::range(&self.deployment, collection, keys, self.limit)
            .into_iter()
            .map(|(_, record)| record)
            .collect()
    }
}

/// A `CollectionView` wrapper that enforces `ManifestGuard::check_read` on every
/// expression/fold read (`AMF-004`, `AMF-005`). Even if a caller treats an empty
/// return as benign, the guard retains the breach verdict and aborts the action.
pub struct GuardedStateView<'a, 'g, 'c, T: Config> {
    inner: StateView<T>,
    guard: &'c core::cell::RefCell<&'g mut manifest_guard::ManifestGuard<'a>>,
}

impl<'a, 'g, 'c, T: Config> GuardedStateView<'a, 'g, 'c, T> {
    /// Wrap a `StateView` with a shared `ManifestGuard` cell.
    pub fn new(
        inner: StateView<T>,
        guard: &'c core::cell::RefCell<&'g mut manifest_guard::ManifestGuard<'a>>,
    ) -> Self {
        Self { inner, guard }
    }
}

impl<'a, 'g, 'c, T: Config> core::fmt::Debug for GuardedStateView<'a, 'g, 'c, T> {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        f.write_str("GuardedStateView")
    }
}

impl<'a, 'g, 'c, T: Config> CollectionView for GuardedStateView<'a, 'g, 'c, T> {
    fn records(&self, collection: &CollectionId, keys: &KeyRange) -> Vec<Value> {
        if !self.guard.borrow_mut().check_read(collection, keys) {
            return Vec::new();
        }
        self.inner.records(collection, keys)
    }
}

/// The bindings one evaluation starts with.
pub type Bindings = Vec<(ParamName, Value)>;

/// Substrate artifact bound to a Blueprint action (`BLP-031`).
#[derive(
    Clone,
    Copy,
    Debug,
    PartialEq,
    Eq,
    codec::Encode,
    codec::Decode,
    codec::MaxEncodedLen,
    scale_info::TypeInfo,
    frame_support::__private::codec::DecodeWithMemTracking,
)]
pub enum SubstrateArtifact {
    /// Deployed EVM contract address.
    Evm([u8; 20]),
    /// Deployed Wasm module code hash.
    Wasm([u8; 32]),
}

/// The interpreter a dependant module drives.
pub trait LogicInterpreter {
    /// The account type the runtime carries.
    type AccountId;

    /// Report whether a deployment holds an installed Blueprint.
    fn is_installed(deployment: &DeploymentId) -> bool;

    /// The Blueprint one deployment runs.
    fn blueprint(deployment: &DeploymentId) -> Option<Blueprint>;

    /// Evaluate one expression under the given bindings.
    fn evaluate(
        deployment: &DeploymentId,
        actor: &Self::AccountId,
        expression: &Expr,
        bindings: &Bindings,
    ) -> Result<Value, DispatchError>;
}

#[frame_support::pallet]
pub mod pallet {
    use super::*;

    /// The settings the runtime supplies to the logic module.
    #[pallet::config]
    pub trait Config: frame_system::Config {
        /// The event type of the runtime.
        type RuntimeEvent: From<Event<Self>> + IsType<<Self as frame_system::Config>::RuntimeEvent>;

        /// The weight figures of the calls.
        type WeightInfo: WeightInfo;

        /// The registry installation registers types and collections in.
        type Schema: SchemaRegistrar;

        /// The store the effects read and write.
        type Records: RecordStore<AccountId = Self::AccountId>;

        /// Opaque encrypted field values stored beside public typed records.
        type SealedFields: pallet_cerulea_collections::SecureFieldStore;

        /// The resolver the interpreter asks before it runs an action.
        type Permissions: PermissionGate<AccountId = Self::AccountId>
            + PermissionMatrix<AccountId = Self::AccountId>;

        /// The registry that answers which roles an actor holds.
        type Identity: IdentityRegistry<AccountId = Self::AccountId>;

        /// Apply the Blueprint's declared units, roles and grants during installation.
        type Setup: BlueprintSetup<Self::AccountId>;

        /// The place a transition effect sends its request.
        type Workflows: crate::execute::TransitionSink<AccountId = Self::AccountId>;

        /// The largest encoded Blueprint the module accepts, in bytes.
        #[pallet::constant]
        type MaxBlueprintBytes: Get<u32>;

        /// The largest encoded payload one call carries, in bytes.
        #[pallet::constant]
        type MaxPayloadBytes: Get<u32>;

        /// The expression step budget one evaluation runs inside.
        #[pallet::constant]
        type StepLimit: Get<u64>;

        /// The largest number of records one view or one fold reads.
        #[pallet::constant]
        type MaxRowsPerRead: Get<u32>;

        /// The largest number of effects one action runs, counting the
        /// steps a block call expands into.
        #[pallet::constant]
        type MaxEffectsPerAction: Get<u32>;
    }

    #[pallet::pallet]
    pub struct Pallet<T>(_);

    /// The Blueprint every deployment runs.
    #[pallet::storage]
    #[pallet::unbounded]
    pub type Installed<T: Config> =
        StorageMap<_, Blake2_128Concat, DeploymentId, Blueprint, OptionQuery>;

    /// The account that installed every deployment.
    ///
    /// The account administers the deployment from the first block. The tier
    /// module binds the first control plane key to this account.
    #[pallet::storage]
    pub type InstalledBy<T: Config> =
        StorageMap<_, Blake2_128Concat, DeploymentId, T::AccountId, OptionQuery>;

    /// Deployment target, stored outside the content-addressed Blueprint.
    #[pallet::storage]
    pub type DeploymentSubstrates<T: Config> = StorageMap<
        _, Blake2_128Concat, DeploymentId, cerulea_blueprint::SubstrateTarget, OptionQuery,
    >;

    /// An action may override the deployment's target in a mixed-substrate deployment.
    #[pallet::storage]
    pub type ActionSubstrates<T: Config> = StorageDoubleMap<
        _, Blake2_128Concat, DeploymentId, Blake2_128Concat, BoundedName,
        cerulea_blueprint::SubstrateTarget, OptionQuery,
    >;

    /// The block every deployment installed at.
    #[pallet::storage]
    pub type InstalledAt<T: Config> =
        StorageMap<_, Blake2_128Concat, DeploymentId, BlockNumberFor<T>, OptionQuery>;

    /// The number of actions every deployment has run.
    #[pallet::storage]
    pub type ActionRuns<T: Config> = StorageMap<_, Blake2_128Concat, DeploymentId, u64, ValueQuery>;

    /// Deployed EVM contract bytecode keyed by 20-byte address (`revm` substrate).
    #[pallet::storage]
    #[pallet::unbounded]
    pub type EvmContracts<T: Config> =
        StorageMap<_, Blake2_128Concat, [u8; 20], Vec<u8>, OptionQuery>;

    /// Persistent EVM storage slots keyed by `(contract_address, slot)`.
    #[pallet::storage]
    pub type EvmStorage<T: Config> = StorageDoubleMap<
        _,
        Blake2_128Concat,
        [u8; 20],
        Blake2_128Concat,
        [u8; 32],
        [u8; 32],
        ValueQuery,
    >;

    /// Deployed WebAssembly contract bytecode keyed by 32-byte code hash (`AMF-006`).
    #[pallet::storage]
    #[pallet::unbounded]
    pub type WasmContracts<T: Config> =
        StorageMap<_, Blake2_128Concat, [u8; 32], Vec<u8>, OptionQuery>;

    /// Optional binding from a deployed EVM contract address to its Blueprint collection (`AMF-006`).
    #[pallet::storage]
    #[pallet::unbounded]
    pub type EvmContractCollections<T: Config> =
        StorageMap<_, Blake2_128Concat, [u8; 20], CollectionId, OptionQuery>;

    /// Account that deployed each EVM contract (`AMF-006` authorization).
    #[pallet::storage]
    pub type EvmContractDeployers<T: Config> =
        StorageMap<_, Blake2_128Concat, [u8; 20], T::AccountId, OptionQuery>;

    /// Account that deployed each Wasm contract (`AMF-006` authorization).
    #[pallet::storage]
    pub type WasmContractDeployers<T: Config> =
        StorageMap<_, Blake2_128Concat, [u8; 32], T::AccountId, OptionQuery>;

    /// Bound substrate artifact per `(DeploymentId, action)` (`BLP-031`).
    #[pallet::storage]
    pub type BlueprintActionArtifacts<T: Config> = StorageDoubleMap<
        _,
        Blake2_128Concat,
        DeploymentId,
        Blake2_128Concat,
        BoundedName,
        SubstrateArtifact,
        OptionQuery,
    >;

    /// Sticky per-extrinsic breach latch inspected by the runtime domain runner (`AMF-005`).
    #[pallet::storage]
    pub type GuardBreachLatch<T: Config> = StorageValue<_, bool, ValueQuery>;

    /// Temporary scope allowing the state store to accept private-field placeholders.
    /// The action runner clears it before its storage layer commits.
    #[pallet::storage]
    pub type PrivateWriteContext<T: Config> = StorageValue<_, bool, ValueQuery>;

    /// The Blueprints a chain specification installs at genesis.
    ///
    /// Each entry is the canonical encoding of one Blueprint. The build
    /// step validates the Blueprint, registers every type and every
    /// collection it declares, and stores it under its content address.
    #[pallet::genesis_config]
    #[derive(frame_support::DefaultNoBound)]
    pub struct GenesisConfig<T: Config> {
        /// The canonical encoding of each Blueprint the chain installs.
        pub blueprints: Vec<Vec<u8>>,
        /// Marker carrying the runtime type.
        #[serde(skip)]
        pub marker: PhantomData<T>,
    }

    #[pallet::genesis_build]
    impl<T: Config> BuildGenesisConfig for GenesisConfig<T> {
        fn build(&self) {
            for bytes in self.blueprints.iter() {
                let parsed = Blueprint::decode_bounded(bytes.as_slice()).expect(
                    "A genesis Blueprint fails to decode. Supply the canonical encoding the Studio produces.",
                );
                parsed.validate().expect(
                    "A genesis Blueprint carries a diagnostic. Correct the Blueprint before installing it.",
                );
                let deployment = parsed.id().0;
                if Installed::<T>::get(deployment).is_some() {
                    continue;
                }
                T::Schema::register_blueprint(&deployment, &parsed).expect(
                    "A genesis Blueprint fails to register. Correct the types and collections it declares.",
                );
                Installed::<T>::insert(deployment, parsed);
                InstalledAt::<T>::insert(deployment, frame_system::Pallet::<T>::block_number());
            }
        }
    }

    #[pallet::event]
    #[pallet::generate_deposit(pub(super) fn deposit_event)]
    pub enum Event<T: Config> {
        /// A Blueprint entered a deployment.
        BlueprintInstalled {
            /// The deployment, which is the content address of the
            /// Blueprint.
            deployment: DeploymentId,
            /// The number of collections the Blueprint declares.
            collections: u32,
            /// The number of actions the Blueprint declares.
            actions: u32,
            /// The account that installed the Blueprint.
            installer: T::AccountId,
        },
        /// The installer changed the default target for this deployment.
        DeploymentSubstrateSelected {
            deployment: DeploymentId,
            substrate: cerulea_blueprint::SubstrateTarget,
        },
        /// The installer changed one action's target.
        ActionSubstrateSelected {
            deployment: DeploymentId,
            action: BoundedName,
            substrate: cerulea_blueprint::SubstrateTarget,
        },
        /// An installed Blueprint migrated its schema version (`BLP-003`).
        BlueprintSchemaMigrated {
            /// The source deployment content address.
            from_deployment: DeploymentId,
            /// The migrated deployment content address.
            to_deployment: DeploymentId,
            /// The schema version before migration.
            from: cerulea_blueprint::SchemaVersion,
            /// The schema version after migration.
            to: cerulea_blueprint::SchemaVersion,
            /// Number of records migrated across all collections in this call.
            migrated_records: u32,
            /// True when at least one collection reached `MaxRowsPerRead` and still has unmigrated rows.
            truncated: bool,
        },
        /// An expression produced a result.
        ExpressionEvaluated {
            /// The deployment.
            deployment: DeploymentId,
            /// The hash of the canonical encoding of the result.
            digest: [u8; 32],
            /// The number of steps the evaluation spent.
            steps: u64,
        },
        /// An action ran and every effect landed.
        ActionExecuted {
            /// The deployment.
            deployment: DeploymentId,
            /// The action.
            action: BoundedName,
            /// The account the chain records as the actor.
            actor: T::AccountId,
            /// The number of effects the action ran.
            effects: u32,
            /// The number of steps the action spent.
            steps: u64,
        },
        /// An action failed and its compensating steps ran in reverse.
        ActionCompensated {
            /// The deployment.
            deployment: DeploymentId,
            /// The action.
            action: BoundedName,
            /// The account the chain records as the actor.
            actor: T::AccountId,
            /// The plain sentence a person reads.
            reason: BoundedVec<u8, ConstU32<512>>,
        },
        /// An action emitted one declared event.
        EventEmitted {
            /// The deployment.
            deployment: DeploymentId,
            /// The event.
            event: BoundedName,
            /// The account the chain records as the actor.
            actor: T::AccountId,
            /// The hash of the canonical encoding of the payload.
            digest: [u8; 32],
        },
        /// A view produced rows.
        ViewEvaluated {
            /// The deployment.
            deployment: DeploymentId,
            /// The view.
            view: BoundedName,
            /// The number of rows the view produced.
            rows: u32,
            /// The hash of the canonical encoding of the rows.
            digest: [u8; 32],
        },
        /// An EVM contract was deployed onto the `revm` substrate.
        EvmContractDeployed {
            address: [u8; 20],
            code_hash: [u8; 32],
            deployer: T::AccountId,
        },
        /// An EVM contract call completed under `revm` and `AccessManifest` enforcement.
        EvmContractCalled {
            address: [u8; 20],
            steps_used: u64,
            output_digest: [u8; 32],
        },
        /// A WebAssembly contract was deployed (`AMF-006`).
        WasmContractDeployed {
            code_hash: [u8; 32],
            deployer: T::AccountId,
        },
        /// A WebAssembly action executed under `ManifestGuard` enforcement (`AMF-006`).
        WasmActionExecuted {
            deployment: DeploymentId,
            code_hash: [u8; 32],
            ops_executed: u32,
        },
    }

    #[pallet::error]
    pub enum Error<T> {
        /// The name runs past 128 bytes. Shorten the name in the
        /// Blueprint.
        NameTooLong,
        /// The payload failed to decode. Submit the canonical encoding
        /// the Studio produces.
        PayloadUnreadable,
        /// The Blueprint failed validation. Run the Studio check to read
        /// every problem with its location and its fix.
        BlueprintInvalid,
        /// The deployment already runs that Blueprint. Publish a change
        /// to produce a new deployment identifier.
        BlueprintPresent,
        /// The deployment runs no Blueprint. Install a Blueprint before
        /// running an action.
        BlueprintAbsent,
        /// The Blueprint declares no action under that name. Name an
        /// action the Blueprint declares.
        ActionUnknown,
        /// The Blueprint declares no view under that name. Name a view
        /// the Blueprint declares.
        ViewUnknown,
        /// The Blueprint declares no event under that name. Name an event
        /// the Blueprint declares.
        EventUnknown,
        /// The Blueprint declares no reusable block under that name. Name
        /// a block the Blueprint declares.
        BlockUnknown,
        /// The call leaves out a parameter the action declares. Supply a
        /// value for every declared parameter.
        ParameterMissing,
        /// The evaluation spent its step budget. Simplify the expression,
        /// or raise the budget in the runtime.
        BudgetSpent,
        /// The expression produced a value of another shape. Match the
        /// expression to the type the Blueprint declares.
        ResultMismatch,
        /// A precondition of the action declined the call. Read the
        /// sentence the author wrote beside the rule.
        PreconditionFailed,
        /// The permission module refused the call. Call the explain entry
        /// point to read the problem and the fix in plain language.
        PermissionDenied,
        /// An effect reaches a collection the Access Manifest leaves out.
        /// Declare the collection in the action, or narrow the effect.
        ManifestBreach,
        /// The action runs more effects than the runtime admits. Split
        /// the action, or raise the limit in the runtime.
        EffectLimitReached,
        /// The effect reaches a workflow state. The workflow module joins
        /// the runtime at a later task, so run the transition through the
        /// workflow module once it lands.
        TransitionUnsupported,
        /// A record the effect writes carries another shape. Match the
        /// record to the registered type.
        RecordInvalid,
        /// A new private record is missing its ciphertext.
        SealedFieldMissing,
        /// A ciphertext does not correspond to a record changed by this action.
        SealedFieldUnexpected,
        /// A ciphertext is supplied more than once for the same field and record.
        SealedFieldDuplicate,
        /// The Blueprint runs longer than the Blueprint artefact path admits.
        /// Split the Blueprint into smaller modules.
        BlueprintAboveBound,
        /// The action writes more record data than one transaction permits.
        RecordChangeLimit,
        /// The source or target Blueprint schema version is not supported for migration.
        MigrationVersionUnsupported,
        /// Rolling back would discard fields introduced in a newer schema version.
        /// Remove those declarations explicitly before rolling back.
        RollbackWouldLoseData,
    }

    #[pallet::call]
    impl<T: Config> Pallet<T> {
        /// Install one Blueprint.
        ///
        /// The deployment identifier is the content address of the
        /// Blueprint. Installation validates the whole Blueprint and then
        /// registers every type and every collection it declares.
        #[pallet::call_index(0)]
        #[pallet::weight(T::WeightInfo::install_blueprint().saturating_add(T::Setup::weight(blueprint.as_slice())))]
        pub fn install_blueprint(
            origin: OriginFor<T>,
            blueprint: BoundedVec<u8, T::MaxBlueprintBytes>,
        ) -> DispatchResult {
            Self::install_for_target(origin, blueprint, None)
        }

        /// Install the same Blueprint model under an explicit deployment target.
        #[pallet::call_index(11)]
        #[pallet::weight(T::WeightInfo::install_blueprint().saturating_add(T::Setup::weight(blueprint.as_slice())))]
        pub fn install_blueprint_on(
            origin: OriginFor<T>,
            blueprint: BoundedVec<u8, T::MaxBlueprintBytes>,
            substrate: cerulea_blueprint::SubstrateTarget,
        ) -> DispatchResult {
            Self::install_for_target(origin, blueprint, Some(substrate))
        }

        /// Change the deployment target without changing the Blueprint content address.
        /// Existing action-specific choices remain explicit overrides.
        #[pallet::call_index(12)]
        #[pallet::weight(T::DbWeight::get().reads_writes(2, 1))]
        pub fn select_deployment_substrate(
            origin: OriginFor<T>,
            deployment: DeploymentId,
            substrate: cerulea_blueprint::SubstrateTarget,
        ) -> DispatchResult {
            let who = ensure_signed(origin)?;
            ensure!(Installed::<T>::contains_key(deployment), Error::<T>::BlueprintAbsent);
            ensure!(InstalledBy::<T>::get(deployment).as_ref() == Some(&who), Error::<T>::PermissionDenied);
            DeploymentSubstrates::<T>::insert(deployment, substrate);
            Self::deposit_event(Event::DeploymentSubstrateSelected { deployment, substrate });
            Ok(())
        }

        /// Override one action's substrate without editing its Blueprint declaration.
        #[pallet::call_index(13)]
        #[pallet::weight(T::DbWeight::get().reads_writes(6, 2))]
        pub fn select_action_substrate(
            origin: OriginFor<T>,
            deployment: DeploymentId,
            action: BoundedName,
            substrate: cerulea_blueprint::SubstrateTarget,
        ) -> DispatchResult {
            let who = ensure_signed(origin)?;
            ensure!(InstalledBy::<T>::get(deployment).as_ref() == Some(&who), Error::<T>::PermissionDenied);
            let blueprint = Self::installed(&deployment)?;
            let name = alloc::string::String::from_utf8(action.to_vec()).map_err(|_| Error::<T>::ActionUnknown)?;
            ensure!(blueprint.actions.iter().any(|declared| declared.id.as_str() == name), Error::<T>::ActionUnknown);
            if Self::substrate_for_action(&deployment, &action) != substrate {
                // An artifact bound for an earlier target must be bound again
                // before the action can execute on its new target.
                BlueprintActionArtifacts::<T>::remove(deployment, &action);
            }
            ActionSubstrates::<T>::insert(deployment, &action, substrate);
            Self::deposit_event(Event::ActionSubstrateSelected { deployment, action, substrate });
            Ok(())
        }

        /// Migrate an installed Blueprint to a target schema version (`BLP-003`)
        /// and install the resulting content-addressed deployment.
        #[pallet::call_index(15)]
        #[pallet::weight(T::WeightInfo::install_blueprint())]
        pub fn migrate_blueprint_schema(
            origin: OriginFor<T>,
            deployment: DeploymentId,
            target: cerulea_blueprint::SchemaVersion,
        ) -> DispatchResult {
            let who = ensure_signed(origin)?;
            let existing = Self::installed(&deployment)?;
            ensure!(
                InstalledBy::<T>::get(deployment).as_ref() == Some(&who),
                Error::<T>::PermissionDenied
            );
            let migrated = existing
                .migrate_schema(target)
                .map_err(|diag| {
                    if diag.location.0 == "meta.version.schema" {
                        Error::<T>::MigrationVersionUnsupported
                    } else if diag.code == cerulea_blueprint::DiagnosticCode::SchemaVersionMismatch {
                        Error::<T>::RollbackWouldLoseData
                    } else {
                        Error::<T>::BlueprintInvalid
                    }
                })?;
            let new_deployment = migrated.blueprint.id().0;
            ensure!(new_deployment != deployment, Error::<T>::BlueprintPresent);
            let target_installed = Installed::<T>::get(new_deployment).is_some();
            if target_installed {
                // Allow the original installer to roll back onto their own previously installed
                // deployment ID while blocking collisions with another account's deployment.
                ensure!(
                    InstalledBy::<T>::get(new_deployment).as_ref() == Some(&who),
                    Error::<T>::BlueprintPresent
                );
            } else {
                T::Schema::register_blueprint(&new_deployment, &migrated.blueprint)?;
                let substrate = DeploymentSubstrates::<T>::get(deployment)
                    .unwrap_or(migrated.blueprint.meta.substrate);
                InstalledBy::<T>::insert(new_deployment, &who);
                DeploymentSubstrates::<T>::insert(new_deployment, substrate);
                T::Setup::install(&new_deployment, &who, &migrated.blueprint)?;
            }
            let max_rows = T::MaxRowsPerRead::get();
            let mut migrated_records: u32 = 0;
            let mut truncated = false;
            for col in &migrated.blueprint.collections {
                let keys = T::Records::keys(&deployment, &col.id, max_rows);
                if u32::try_from(keys.len()).unwrap_or(u32::MAX) >= max_rows {
                    truncated = true;
                }
                let existing_keys: alloc::collections::BTreeSet<_> = if target_installed {
                    T::Records::keys(&new_deployment, &col.id, max_rows)
                        .into_iter()
                        .collect()
                } else {
                    alloc::collections::BTreeSet::new()
                };
                for key in keys {
                    if target_installed && existing_keys.contains(&key) {
                        continue;
                    }
                    T::Records::migrate_record(&deployment, &new_deployment, &col.id, &who, &key)?;
                    migrated_records = migrated_records.saturating_add(1);
                }
            }
            if !target_installed {
                Installed::<T>::insert(new_deployment, migrated.blueprint);
                InstalledAt::<T>::insert(new_deployment, frame_system::Pallet::<T>::block_number());
            }
            Self::deposit_event(Event::BlueprintSchemaMigrated {
                from_deployment: deployment,
                to_deployment: new_deployment,
                from: migrated.from,
                to: migrated.to,
                migrated_records,
                truncated,
            });
            Ok(())
        }

        /// Execute one action.
        ///
        /// The call runs the effect sequence the Blueprint declares. A
        /// failure part way through rolls the effects back. An action
        /// that declares compensating steps runs those steps in reverse
        /// order and the Blockchain keeps the compensation.
        #[pallet::call_index(2)]
        #[pallet::weight(T::WeightInfo::execute_action().saturating_add(T::DbWeight::get().reads(3)))]
        pub fn execute_action(
            origin: OriginFor<T>,
            deployment: DeploymentId,
            action: BoundedName,
            arguments: BoundedVec<u8, T::MaxPayloadBytes>,
        ) -> DispatchResult {
            let who = ensure_signed(origin)?;
            let parsed = Bindings::decode(&mut arguments.as_slice())
                .map_err(|_| Error::<T>::PayloadUnreadable)?;
            let text = alloc::string::String::from_utf8(action.to_vec())
                .map_err(|_| Error::<T>::ActionUnknown)?;
            ensure!(
                Self::substrate_for_action(&deployment, &action) == cerulea_blueprint::SubstrateTarget::Native,
                Error::<T>::ManifestBreach
            );
            Self::run_action(&deployment, &who, &text, &parsed).map(|_| ())
        }

        /// Run a declared action and write its private field ciphertexts atomically.
        /// The arguments carry empty typed placeholders for private fields; the
        /// separately encoded values contain ciphertext only.
        #[pallet::call_index(14)]
        #[pallet::weight(T::WeightInfo::execute_action()
            .saturating_add(T::DbWeight::get().reads_writes(4, 2 * T::MaxEffectsPerAction::get() as u64)))]
        pub fn execute_action_with_sealed_fields(
            origin: OriginFor<T>,
            deployment: DeploymentId,
            action: BoundedName,
            arguments: BoundedVec<u8, T::MaxPayloadBytes>,
            sealed_values: BoundedVec<u8, T::MaxPayloadBytes>,
        ) -> DispatchResult {
            let who = ensure_signed(origin)?;
            let parsed = Bindings::decode(&mut arguments.as_slice())
                .map_err(|_| Error::<T>::PayloadUnreadable)?;
            let mut cursor = sealed_values.as_slice();
            let writes = Vec::<pallet_cerulea_collections::SealedFieldWrite>::decode(&mut cursor)
                .map_err(|_| Error::<T>::PayloadUnreadable)?;
            ensure!(cursor.is_empty() && writes.len() <= T::MaxEffectsPerAction::get() as usize,
                Error::<T>::PayloadUnreadable);
            let text = alloc::string::String::from_utf8(action.to_vec())
                .map_err(|_| Error::<T>::ActionUnknown)?;
            ensure!(Self::substrate_for_action(&deployment, &action) == cerulea_blueprint::SubstrateTarget::Native,
                Error::<T>::ManifestBreach);
            frame_support::storage::with_storage_layer(||
                Self::run_action_with_sealed(&deployment, &who, &text, &parsed, &writes).map(|_| ()))
        }

        /// Evaluate one view and write its row count and its digest.
        ///
        /// The interface layer reads the rows through the runtime read
        /// entry point. The event records that the view ran and what it
        /// produced. The call changes no record.
        #[pallet::call_index(3)]
        #[pallet::weight(T::WeightInfo::run_view())]
        pub fn evaluate_view_call(
            origin: OriginFor<T>,
            deployment: DeploymentId,
            view: BoundedName,
        ) -> DispatchResult {
            let who = ensure_signed(origin)?;
            let text = alloc::string::String::from_utf8(view.to_vec())
                .map_err(|_| Error::<T>::ViewUnknown)?;
            let rows = Self::run_view(&deployment, &who, &text)?;
            Self::deposit_event(Event::ViewEvaluated {
                deployment,
                view,
                rows: u32::try_from(rows.len()).unwrap_or(u32::MAX),
                digest: Self::digest_of_rows(&rows),
            });
            Ok(())
        }

        /// Evaluate one expression and write its result digest.
        ///
        /// The Studio reads the digest to confirm that a formula produces
        /// the same result on the Blockchain as it produced in the
        /// preview. The call changes no record.
        #[pallet::call_index(1)]
        #[pallet::weight(T::WeightInfo::evaluate_expression())]
        pub fn evaluate_expression(
            origin: OriginFor<T>,
            deployment: DeploymentId,
            expression: BoundedVec<u8, T::MaxPayloadBytes>,
            bindings: BoundedVec<u8, T::MaxPayloadBytes>,
        ) -> DispatchResult {
            let who = ensure_signed(origin)?;
            let parsed = Expr::decode(&mut expression.as_slice())
                .map_err(|_| Error::<T>::PayloadUnreadable)?;
            let bound = Bindings::decode(&mut bindings.as_slice())
                .map_err(|_| Error::<T>::PayloadUnreadable)?;
            let (result, steps) = Self::run_expression(&deployment, &who, &parsed, &bound)?;
            Self::deposit_event(Event::ExpressionEvaluated {
                deployment,
                digest: sp_crypto_hashing::blake2_256(&result.canonical_bytes()),
                steps,
            });
            Ok(())
        }

        /// Deploy EVM bytecode onto the `revm` substrate (`BLP-031`).
        #[pallet::call_index(4)]
        #[pallet::weight(T::DbWeight::get().reads_writes(1, 1))]
        pub fn deploy_evm_contract(
            origin: OriginFor<T>,
            code: BoundedVec<u8, ConstU32<24_576>>,
        ) -> DispatchResult {
            let who = ensure_signed(origin)?;
            ensure!(!code.is_empty(), Error::<T>::PayloadUnreadable);
            let code_hash = sp_crypto_hashing::blake2_256(&code);
            let mut address = [0u8; 20];
            address.copy_from_slice(&code_hash[..20]);
            ensure!(
                !EvmContracts::<T>::contains_key(address),
                Error::<T>::BlueprintPresent
            );
            EvmContracts::<T>::insert(address, code.into_inner());
            EvmContractDeployers::<T>::insert(address, who.clone());
            Self::deposit_event(Event::EvmContractDeployed {
                address,
                code_hash,
                deployer: who,
            });
            Ok(())
        }

        /// Execute a deployed EVM contract via `revm` with an explicit root-authorized manifest (`AMF-006`).
        /// Signed users must use `call_evm_action` so the manifest is derived from the installed Blueprint.
        #[pallet::call_index(5)]
        #[pallet::weight(T::DbWeight::get().reads_writes(2, 2))]
        pub fn call_evm_contract(
            origin: OriginFor<T>,
            address: [u8; 20],
            calldata: BoundedVec<u8, T::MaxPayloadBytes>,
            budget_limit: u64,
            manifest: evm_substrate::EvmAccessManifest,
        ) -> DispatchResult {
            ensure_root(origin)?;
            let code = EvmContracts::<T>::get(address).ok_or(Error::<T>::BlueprintAbsent)?;
            let caller = [0u8; 20];

            let initial_storage: Vec<([u8; 32], [u8; 32])> =
                EvmStorage::<T>::iter_prefix(address).collect();
            let outcome = evm_substrate::execute_revm_with_manifest(
                caller,
                address,
                &code,
                &initial_storage,
                &calldata,
                budget_limit,
                manifest,
            )
            .map_err(|err| match err {
                evm_substrate::EvmSubstrateError::ManifestViolation => {
                    GuardBreachLatch::<T>::put(true);
                    Error::<T>::ManifestBreach
                }
                _ => Error::<T>::BudgetSpent,
            })?;

            for (written_addr, slot, val) in outcome.written_slots {
                EvmStorage::<T>::insert(written_addr, slot, val);
            }
            Self::deposit_event(Event::EvmContractCalled {
                address,
                steps_used: outcome.steps_used,
                output_digest: sp_crypto_hashing::blake2_256(&outcome.output),
            });
            Ok(())
        }

        /// Execute a deployed EVM contract bound to a Blueprint action's derived `AccessManifest` (`AMF-006`).
        #[pallet::call_index(6)]
        #[pallet::weight(T::DbWeight::get().reads_writes(5, 2))]
        pub fn call_evm_action(
            origin: OriginFor<T>,
            deployment: DeploymentId,
            action: BoundedName,
            arguments: BoundedVec<u8, T::MaxPayloadBytes>,
            address: [u8; 20],
            calldata: BoundedVec<u8, T::MaxPayloadBytes>,
            budget_limit: u64,
        ) -> DispatchResult {
            let who = ensure_signed(origin)?;
            let parsed = Bindings::decode(&mut arguments.as_slice())
                .map_err(|_| Error::<T>::PayloadUnreadable)?;
            let text = alloc::string::String::from_utf8(action.to_vec())
                .map_err(|_| Error::<T>::ActionUnknown)?;
            ensure!(
                Self::substrate_for_action(&deployment, &action) == cerulea_blueprint::SubstrateTarget::Evm,
                Error::<T>::ManifestBreach
            );
            ensure!(
                BlueprintActionArtifacts::<T>::get(deployment, &action)
                    == Some(SubstrateArtifact::Evm(address)),
                Error::<T>::ManifestBreach
            );
            let access_manifest = Self::action_manifest(&deployment, &who, &text, &parsed)?;
            let bound_col = EvmContractCollections::<T>::get(address)
                .ok_or(Error::<T>::ManifestBreach)?;
            ensure!(
                Self::installed(&deployment)?
                    .collections
                    .iter()
                    .any(|collection| collection.id == bound_col),
                Error::<T>::ManifestBreach
            );
            ensure!(
                access_manifest
                    .reads
                    .iter()
                    .chain(access_manifest.writes.iter())
                    .any(|entry| entry.collection == bound_col),
                Error::<T>::ManifestBreach
            );
            let evm_manifest = evm_substrate::EvmAccessManifest::from_access_manifest_with_binding(
                &access_manifest,
                Some((&bound_col, address)),
            );

            let code = EvmContracts::<T>::get(address).ok_or(Error::<T>::BlueprintAbsent)?;
            let caller_bytes = who.encode();
            let mut caller = [0u8; 20];
            let clen = caller_bytes.len().min(20);
            caller[..clen].copy_from_slice(&caller_bytes[..clen]);

            let initial_storage: Vec<([u8; 32], [u8; 32])> =
                EvmStorage::<T>::iter_prefix(address).collect();
            let outcome = evm_substrate::execute_revm_with_manifest(
                caller,
                address,
                &code,
                &initial_storage,
                &calldata,
                budget_limit,
                evm_manifest,
            )
            .map_err(|err| match err {
                evm_substrate::EvmSubstrateError::ManifestViolation => {
                    GuardBreachLatch::<T>::put(true);
                    Error::<T>::ManifestBreach
                }
                _ => Error::<T>::BudgetSpent,
            })?;

            for (written_addr, slot, val) in outcome.written_slots {
                EvmStorage::<T>::insert(written_addr, slot, val);
            }
            Self::deposit_event(Event::EvmContractCalled {
                address,
                steps_used: outcome.steps_used,
                output_digest: sp_crypto_hashing::blake2_256(&outcome.output),
            });
            Ok(())
        }

        /// Deploy WebAssembly contract bytecode onto the pallet Wasm registry (`AMF-006`).
        #[pallet::call_index(7)]
        #[pallet::weight(T::DbWeight::get().reads_writes(1, 1))]
        pub fn deploy_wasm_contract(
            origin: OriginFor<T>,
            code: BoundedVec<u8, ConstU32<65_536>>,
        ) -> DispatchResult {
            let who = ensure_signed(origin)?;
            ensure!(!code.is_empty(), Error::<T>::PayloadUnreadable);
            let code_hash = sp_crypto_hashing::blake2_256(&code);
            ensure!(
                !WasmContracts::<T>::contains_key(code_hash),
                Error::<T>::BlueprintPresent
            );
            WasmContracts::<T>::insert(code_hash, code.into_inner());
            WasmContractDeployers::<T>::insert(code_hash, who.clone());
            Self::deposit_event(Event::WasmContractDeployed {
                code_hash,
                deployer: who,
            });
            Ok(())
        }

        /// Execute a deployed WebAssembly contract bound to a Blueprint action's derived
        /// `AccessManifest` under `wasmi`, `ManifestGuard`, and `run_guarded_in_domain` (`AMF-005`, `AMF-006`).
        #[pallet::call_index(8)]
        #[pallet::weight(T::DbWeight::get().reads_writes(5, 2))]
        pub fn call_wasm_action(
            origin: OriginFor<T>,
            deployment: DeploymentId,
            action: BoundedName,
            arguments: BoundedVec<u8, T::MaxPayloadBytes>,
            code_hash: [u8; 32],
            fuel_limit: u64,
        ) -> DispatchResult {
            let who = ensure_signed(origin)?;
            let code = WasmContracts::<T>::get(code_hash).ok_or(Error::<T>::BlueprintAbsent)?;
            let parsed = Bindings::decode(&mut arguments.as_slice())
                .map_err(|_| Error::<T>::PayloadUnreadable)?;
            let text = alloc::string::String::from_utf8(action.to_vec())
                .map_err(|_| Error::<T>::ActionUnknown)?;
            ensure!(
                Self::substrate_for_action(&deployment, &action) == cerulea_blueprint::SubstrateTarget::Wasm,
                Error::<T>::ManifestBreach
            );
            ensure!(
                BlueprintActionArtifacts::<T>::get(deployment, &action)
                    == Some(SubstrateArtifact::Wasm(code_hash)),
                Error::<T>::ManifestBreach
            );
            let access_manifest = Self::action_manifest(&deployment, &who, &text, &parsed)?;
            let exit_code = wasm_substrate::execute_wasm_bytecode_guarded::<T>(
                deployment,
                who,
                &access_manifest,
                &code,
                fuel_limit,
            )
            .map_err(|err| {
                if err == sp_runtime::DispatchError::from(Error::<T>::ManifestBreach) {
                    GuardBreachLatch::<T>::put(true);
                }
                err
            })?;
            Self::deposit_event(Event::WasmActionExecuted {
                deployment,
                code_hash,
                ops_executed: u32::try_from(exit_code.max(0)).unwrap_or(0),
            });
            Ok(())
        }

        /// Bind a deployed EVM contract address to a Blueprint collection (`AMF-006`).
        /// Requires the caller to be the contract deployer and the collection to exist in `deployment`.
        #[pallet::call_index(9)]
        #[pallet::weight(T::DbWeight::get().reads_writes(2, 1))]
        pub fn bind_evm_contract_collection(
            origin: OriginFor<T>,
            deployment: DeploymentId,
            address: [u8; 20],
            collection: BoundedName,
        ) -> DispatchResult {
            let who = ensure_signed(origin)?;
            ensure!(
                EvmContracts::<T>::contains_key(address),
                Error::<T>::BlueprintAbsent
            );
            ensure!(
                EvmContractDeployers::<T>::get(address).as_ref() == Some(&who),
                Error::<T>::PermissionDenied
            );
            ensure!(
                InstalledBy::<T>::get(deployment).as_ref() == Some(&who),
                Error::<T>::PermissionDenied
            );
            let bp = Self::installed(&deployment)?;
            let col_str = alloc::string::String::from_utf8(collection.to_vec())
                .map_err(|_| Error::<T>::PayloadUnreadable)?;
            let col_id = CollectionId::new(&col_str);
            ensure!(
                bp.collections.iter().any(|c| c.id == col_id),
                Error::<T>::PayloadUnreadable
            );
            EvmContractCollections::<T>::insert(address, col_id);
            Ok(())
        }

        /// Associate a deployed EVM or Wasm artifact with a Blueprint action (`BLP-031`).
        #[pallet::call_index(10)]
        #[pallet::weight(T::DbWeight::get().reads_writes(5, 1))]
        pub fn bind_action_artifact(
            origin: OriginFor<T>,
            deployment: DeploymentId,
            action: BoundedName,
            artifact: SubstrateArtifact,
        ) -> DispatchResult {
            let who = ensure_signed(origin)?;
            let bp = Self::installed(&deployment)?;
            let action_str = alloc::string::String::from_utf8(action.to_vec())
                .map_err(|_| Error::<T>::ActionUnknown)?;
            ensure!(
                bp.actions.iter().any(|a| a.id.as_str() == action_str),
                Error::<T>::ActionUnknown
            );
            ensure!(
                InstalledBy::<T>::get(deployment).as_ref() == Some(&who),
                Error::<T>::PermissionDenied
            );
            match artifact {
                SubstrateArtifact::Evm(addr) => {
                    ensure!(
                        Self::substrate_for_action(&deployment, &action) == cerulea_blueprint::SubstrateTarget::Evm,
                        Error::<T>::ManifestBreach
                    );
                    ensure!(
                        EvmContractDeployers::<T>::get(addr).as_ref() == Some(&who),
                        Error::<T>::PermissionDenied
                    );
                }
                SubstrateArtifact::Wasm(hash) => {
                    ensure!(
                        Self::substrate_for_action(&deployment, &action) == cerulea_blueprint::SubstrateTarget::Wasm,
                        Error::<T>::ManifestBreach
                    );
                    ensure!(
                        WasmContractDeployers::<T>::get(hash).as_ref() == Some(&who),
                        Error::<T>::PermissionDenied
                    );
                }
            }
            BlueprintActionArtifacts::<T>::insert(deployment, action, artifact);
            Ok(())
        }
    }
}

impl<T: Config> Pallet<T> {
    /// Effective target for one action, with a project-wide default.
    pub fn substrate_for_action(
        deployment: &DeploymentId,
        action: &BoundedName,
    ) -> cerulea_blueprint::SubstrateTarget {
        ActionSubstrates::<T>::get(deployment, action)
            .or_else(|| DeploymentSubstrates::<T>::get(deployment))
            .or_else(|| Installed::<T>::get(deployment).map(|bp| bp.meta.substrate))
            .unwrap_or(cerulea_blueprint::SubstrateTarget::Native)
    }

    #[frame_support::transactional]
    fn install_for_target(
        origin: OriginFor<T>,
        blueprint: BoundedVec<u8, T::MaxBlueprintBytes>,
        substrate: Option<cerulea_blueprint::SubstrateTarget>,
    ) -> DispatchResult {
        let installer = ensure_signed(origin)?;
        // The Blueprint artefact path carries a hard size bound. The
        // shared check runs before the decoding.
        cerulea_primitives::bounds::admit(
            cerulea_primitives::bounds::MessagePath::BlueprintArtefact,
            blueprint.len(),
        )
        .map_err(|_| Error::<T>::BlueprintAboveBound)?;
        let parsed = Blueprint::decode_bounded(blueprint.as_slice())
            .map_err(|_| Error::<T>::PayloadUnreadable)?;
        parsed.validate().map_err(|_| Error::<T>::BlueprintInvalid)?;

        let deployment = parsed.id().0;
        ensure!(Installed::<T>::get(deployment).is_none(), Error::<T>::BlueprintPresent);
        T::Schema::register_blueprint(&deployment, &parsed)?;
        InstalledBy::<T>::insert(deployment, &installer);
        DeploymentSubstrates::<T>::insert(deployment, substrate.unwrap_or(parsed.meta.substrate));
        T::Setup::install(&deployment, &installer, &parsed)?;

        let collections = u32::try_from(parsed.collections.len()).unwrap_or(u32::MAX);
        let actions = u32::try_from(parsed.actions.len()).unwrap_or(u32::MAX);
        Installed::<T>::insert(deployment, parsed);
        InstalledAt::<T>::insert(deployment, frame_system::Pallet::<T>::block_number());
        Self::deposit_event(Event::BlueprintInstalled {
            deployment,
            collections,
            actions,
            installer,
        });
        Ok(())
    }


    /// The moment the interpreter reads.
    pub fn now() -> Timestamp {
        Timestamp::from_millis(T::Identity::now_millis())
    }

    /// The identity value one account carries.
    pub fn identity_of(who: &T::AccountId) -> Identity {
        Identity(T::Identity::identity_of(who).unwrap_or([0u8; 32]))
    }

    /// A fresh meter carrying the runtime step budget.
    pub fn meter() -> Meter {
        Meter::new(T::StepLimit::get())
    }

    /// Turn a name into its bounded form.
    pub fn bounded(name: &str) -> Result<BoundedName, DispatchError> {
        name_of(name).map_err(|_| Error::<T>::NameTooLong.into())
    }

    /// The Blueprint one deployment runs.
    pub fn installed(deployment: &DeploymentId) -> Result<Blueprint, DispatchError> {
        Installed::<T>::get(deployment).ok_or_else(|| Error::<T>::BlueprintAbsent.into())
    }

    /// Evaluate one expression and report the steps it spent.
    pub fn run_expression(
        deployment: &DeploymentId,
        actor: &T::AccountId,
        expression: &Expr,
        bindings: &Bindings,
    ) -> Result<(Value, u64), DispatchError> {
        let view = StateView::<T>::new(*deployment, T::MaxRowsPerRead::get());
        let mut env = Env::with_view(Self::identity_of(actor), Self::now(), &view);
        for (name, value) in bindings.iter() {
            env.bind(name, value.clone());
        }
        let mut meter = Self::meter();
        let produced = expression
            .evaluate(&env, &mut meter, &Path::root().field("expression"))
            .map_err(|_| Error::<T>::BudgetSpent)?;
        Ok((produced, meter.used()))
    }

    /// Evaluate one expression under a prepared setting.
    pub fn run_in(
        expression: &Expr,
        env: &Env,
        meter: &mut Meter,
        path: &Path,
    ) -> Result<Value, DispatchError> {
        expression
            .evaluate(env, meter, path)
            .map_err(|_| Error::<T>::BudgetSpent.into())
    }

    /// The digest of one value.
    pub fn digest_of(value: &Value) -> [u8; 32] {
        sp_crypto_hashing::blake2_256(&value.canonical_bytes())
    }

    /// The digest of a list of rows.
    pub fn digest_of_rows(rows: &[Vec<(cerulea_blueprint::types::FieldName, Value)>]) -> [u8; 32] {
        let mut held: Vec<u8> = vec![];
        for row in rows.iter() {
            for (name, value) in row.iter() {
                held.extend_from_slice(name.as_str().as_bytes());
                held.extend_from_slice(&value.canonical_bytes());
            }
        }
        sp_crypto_hashing::blake2_256(&held)
    }
}

impl<T: Config> LogicInterpreter for Pallet<T> {
    type AccountId = T::AccountId;

    fn is_installed(deployment: &DeploymentId) -> bool {
        Installed::<T>::contains_key(deployment)
    }

    fn blueprint(deployment: &DeploymentId) -> Option<Blueprint> {
        Installed::<T>::get(deployment)
    }

    fn evaluate(
        deployment: &DeploymentId,
        actor: &Self::AccountId,
        expression: &Expr,
        bindings: &Bindings,
    ) -> Result<Value, DispatchError> {
        Pallet::<T>::run_expression(deployment, actor, expression, bindings).map(|(value, _)| value)
    }
}
