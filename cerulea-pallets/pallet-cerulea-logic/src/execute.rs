//! Action execution with the effect sequence.
//!
//! An action runs in six stages, in order.
//!
//! 1. **The arguments.** Every declared parameter takes a value. A missing
//!    value aborts before anything runs.
//! 2. **The roles.** An action that names roles admits a caller holding
//!    one of them. A delegation carrying the action admits the caller as
//!    well.
//! 3. **The manifest.** The action derives its Access Manifest from the
//!    arguments. Every later effect must sit inside that manifest, so the
//!    state an action touches is declared before the action runs.
//! 4. **The preconditions.** Every named precondition evaluates against
//!    the arguments. A precondition that declines returns the plain
//!    sentence the author wrote beside the rule.
//! 5. **The effects.** The effects run in order through the state module,
//!    so every write resolves permission, validates against the schema,
//!    writes the record and maintains the indexes.
//! 6. **The invariants.** Every invariant over a touched collection
//!    evaluates against the records the action wrote.
//!
//! A failure at stage five or stage six rolls the effects back. An action
//! that declares compensating steps then runs those steps in reverse
//! order and the Blockchain keeps the compensation. An action that
//! declares none aborts the whole transaction.

use alloc::{string::String, vec::Vec};
use cerulea_blueprint::{
    actions::{AccessManifest, Action, Effect},
    collections::{KeyRange, KeySelector},
    expression::{Env, Expr, Meter},
    types::{CollectionId, EventId, FieldName, FieldPath, ParamName, Value},
    Blueprint, Path,
};
use codec::Encode;
use frame_support::{
    ensure,
    pallet_prelude::DispatchResult,
    storage::{with_storage_layer, with_transaction, TransactionOutcome},
    traits::Get,
};
use pallet_cerulea_identity::{DelegationOutcome, IdentityRegistry};
use pallet_cerulea_schema::primitives::{name_of, DeploymentId, RecordKey};
use pallet_cerulea_state::RecordStore;
use pallet_cerulea_collections::{SealedFieldWrite, SecureFieldStore};
use sp_runtime::DispatchError;

use crate::{Bindings, Config, Error, Event, GuardedStateView, Pallet, StateView};

/// The place an action sends a workflow transition.
///
/// The workflow module implements this trait. A runtime that leaves the
/// workflow module out supplies the unit type, which declines every
/// transition and names the fix.
pub trait TransitionSink {
    /// The account type the runtime carries.
    type AccountId;

    /// Move one record to another workflow state.
    fn transition(
        deployment: &DeploymentId,
        workflow: &cerulea_blueprint::types::WorkflowId,
        collection: &CollectionId,
        key: &RecordKey,
        to: &cerulea_blueprint::types::StateId,
        actor: &Self::AccountId,
    ) -> DispatchResult;
}

/// The sink of a runtime carrying no workflow module.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct NoWorkflows<AccountId>(core::marker::PhantomData<AccountId>);

impl<AccountId> TransitionSink for NoWorkflows<AccountId> {
    type AccountId = AccountId;

    fn transition(
        _deployment: &DeploymentId,
        _workflow: &cerulea_blueprint::types::WorkflowId,
        _collection: &CollectionId,
        _key: &RecordKey,
        _to: &cerulea_blueprint::types::StateId,
        _actor: &Self::AccountId,
    ) -> DispatchResult {
        Err(DispatchError::Other(
            "Add the workflow module to the runtime to run a transition.",
        ))
    }
}

/// Maximum encoded record change bytes charged to one native action.
pub const MAX_RECORD_CHANGE_BYTES: usize = 1024 * 1024;

/// One record change in execution order. A missing value represents deletion.
#[derive(Clone, Debug, PartialEq, Eq, Encode)]
pub struct RecordChange {
    pub collection: CollectionId,
    pub key: RecordKey,
    pub value: Option<Vec<u8>>,
}

/// Record changes produced by one action. Only the executor can append entries.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct RecordChangeSet {
    changes: Vec<RecordChange>,
    encoded_bytes: usize,
}

impl RecordChangeSet {
    pub fn changes(&self) -> &[RecordChange] {
        &self.changes
    }

    fn push(&mut self, change: RecordChange) -> Result<(), ()> {
        let bytes = self.encoded_bytes.saturating_add(change.encoded_size());
        if bytes > MAX_RECORD_CHANGE_BYTES {
            return Err(());
        }
        self.encoded_bytes = bytes;
        self.changes.push(change);
        Ok(())
    }
}

/// What one action run produced.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ExecutionOutcome {
    /// The number of effects the run performed.
    pub effects: u32,
    /// The number of expression steps the run spent.
    pub steps: u64,
    /// The events the run emitted, in order.
    pub events: Vec<(EventId, Value)>,
    /// The records the run wrote.
    pub touched: Vec<(CollectionId, RecordKey)>,
    /// The actual canonical record changes made by the action or its compensation.
    pub record_changes: RecordChangeSet,
    /// The plain sentence a failed run carries.
    pub failure: Option<String>,
}

impl ExecutionOutcome {
    /// Start an empty outcome.
    pub fn new() -> Self {
        ExecutionOutcome {
            effects: 0,
            steps: 0,
            events: Vec::new(),
            touched: Vec::new(),
            record_changes: RecordChangeSet::default(),
            failure: None,
        }
    }

    /// Report whether the run landed every effect.
    pub fn succeeded(&self) -> bool {
        self.failure.is_none()
    }
}

impl Default for ExecutionOutcome {
    fn default() -> Self {
        ExecutionOutcome::new()
    }
}

/// Write one value at a field path inside a record.
///
/// A path naming a field the record lacks answers with nothing, so the
/// caller reports the problem rather than writing a new shape.
pub fn set_at(record: &Value, path: &FieldPath, value: Value) -> Option<Value> {
    set_step(record, path.0.as_slice(), value)
}

fn set_step(record: &Value, path: &[FieldName], value: Value) -> Option<Value> {
    let head = path.first()?;
    match record {
        Value::Record(held) => {
            let mut fields: Vec<(FieldName, Value)> = held.fields.clone();
            let slot = fields.iter().position(|(name, _)| name == head)?;
            let produced = if path.len() == 1 {
                value
            } else {
                set_step(&fields[slot].1, &path[1..], value)?
            };
            fields[slot].1 = produced;
            Some(Value::record(held.type_id.clone(), fields))
        }
        _ => None,
    }
}

impl<T: Config> Pallet<T> {
    /// Run one action end to end.
    ///
    /// The result reports the effects the run landed, the events it
    /// emitted and the steps it spent. A run that failed and compensated
    /// carries the plain sentence a person reads.
    pub fn run_action(
        deployment: &DeploymentId,
        actor: &T::AccountId,
        action_name: &str,
        arguments: &Bindings,
    ) -> Result<ExecutionOutcome, DispatchError> {
        Self::run_action_with_sealed(deployment, actor, action_name, arguments, &[])
    }

    /// Execute one action with ciphertexts whose record changes commit in the same layer.
    pub fn run_action_with_sealed(
        deployment: &DeploymentId,
        actor: &T::AccountId,
        action_name: &str,
        arguments: &Bindings,
        sealed_values: &[SealedFieldWrite],
    ) -> Result<ExecutionOutcome, DispatchError> {
        let blueprint = Self::installed(deployment)?;
        let (action, bound) = Self::bind_action(&blueprint, action_name, arguments)?;

        // Stage two. The roles the action names.
        Self::check_roles(deployment, actor, &action)?;

        // Stage three. The Access Manifest of this call.
        let manifest = Self::derive_manifest(deployment, actor, &action, &bound, &blueprint)?;

        // Stage four, five, and six inside an isolated guarded domain layer (`AMF-004`, `AMF-005`).
        let mut meter = Self::meter();
        let mut breached = false;
        let attempt = crate::manifest_guard::run_guarded_in_domain(&manifest, |guard| {
            Self::check_preconditions(
                deployment,
                actor,
                &action,
                &bound,
                &blueprint,
                guard,
                &mut meter,
            )?;
            if guard.verdict().is_err() {
                breached = true;
                return Err(Error::<T>::ManifestBreach.into());
            }
            let mut outcome = ExecutionOutcome::new();
            crate::PrivateWriteContext::<T>::put(true);
            let res = Self::run_effects(
                deployment,
                actor,
                &action.effects,
                &bound,
                &blueprint,
                guard,
                &mut meter,
                &mut outcome,
            );
            if guard.verdict().is_err() {
                breached = true;
                return Err(Error::<T>::ManifestBreach.into());
            }
            res?;
            Self::check_invariants(
                deployment,
                actor,
                &blueprint,
                &outcome,
                guard,
                &mut meter,
            )?;
            Self::apply_sealed_changes(deployment, &blueprint, &outcome, sealed_values)?;
            crate::PrivateWriteContext::<T>::kill();
            if guard.verdict().is_err() {
                breached = true;
                return Err(Error::<T>::ManifestBreach.into());
            }
            outcome.steps = meter.used();
            Ok(outcome)
        })
        .map_err(|err| {
            if breached || err == sp_runtime::DispatchError::from(Error::<T>::ManifestBreach) {
                crate::GuardBreachLatch::<T>::put(true);
                Error::<T>::ManifestBreach.into()
            } else {
                err
            }
        });

        match attempt {
            Ok(outcome) => {
                for (event, payload) in outcome.events.iter() {
                    Self::deposit_event(Event::EventEmitted {
                        deployment: *deployment,
                        event: Self::bounded(event.as_str())?,
                        actor: actor.clone(),
                        digest: Self::digest_of(payload),
                    });
                }
                crate::ActionRuns::<T>::mutate(deployment, |count| {
                    *count = count.saturating_add(1)
                });
                Self::deposit_event(Event::ActionExecuted {
                    deployment: *deployment,
                    action: Self::bounded(action.id.as_str())?,
                    actor: actor.clone(),
                    effects: outcome.effects,
                    steps: outcome.steps,
                });
                Ok(outcome)
            }
            Err(failure) => {
                if failure == Error::<T>::ManifestBreach.into()
                    || failure == Error::<T>::BudgetSpent.into()
                    || failure == Error::<T>::RecordChangeLimit.into()
                    || failure == Error::<T>::SealedFieldMissing.into()
                    || failure == Error::<T>::SealedFieldUnexpected.into()
                    || failure == Error::<T>::SealedFieldDuplicate.into()
                    || action.compensation.is_empty()
                {
                    return Err(failure);
                }
                with_storage_layer(|| {
                    Self::compensate(deployment, actor, &action, &bound, &blueprint, failure, &mut meter)
                })
            }
        }
    }

    /// Evaluate an action in the current state and return its bounded record changes.
    /// Roll back all runtime storage, including indexes, workflow state and events.
    pub fn preview_action(
        deployment: &DeploymentId,
        actor: &T::AccountId,
        action_name: &str,
        arguments: &Bindings,
    ) -> Result<ExecutionOutcome, DispatchError> {
        with_transaction(|| {
            TransactionOutcome::Rollback(Self::run_action(deployment, actor, action_name, arguments))
        })
    }

    fn apply_sealed_changes(
        deployment: &DeploymentId,
        blueprint: &Blueprint,
        outcome: &ExecutionOutcome,
        writes: &[SealedFieldWrite],
    ) -> DispatchResult {
        let mut used = alloc::vec![false; writes.len()];
        let mut seen = alloc::collections::BTreeSet::new();
        for change in outcome.record_changes.changes().iter().rev() {
            if !seen.insert((&change.collection, &change.key)) { continue; }
            let mut required_fields: alloc::vec::Vec<cerulea_blueprint::types::FieldName> = blueprint
                .encrypted_fields
                .iter()
                .filter(|policy| policy.collection == change.collection)
                .map(|policy| policy.field.clone())
                .collect();
            if let Some(col_def) = blueprint.collections.iter().find(|c| c.id == change.collection) {
                if let Some(cerulea_blueprint::types::TypeDef::Record(rec)) = blueprint
                    .types
                    .iter()
                    .find(|t| t.id() == &col_def.record_type)
                {
                    for f in &rec.fields {
                        if !required_fields.contains(&f.name)
                            && T::SealedFields::is_field_encrypted(deployment, &change.collection, &f.name)
                        {
                            required_fields.push(f.name.clone());
                        }
                    }
                }
            }
            for field in required_fields {
                let mut selected = None;
                for (index, write) in writes.iter().enumerate() {
                    if write.collection == change.collection && write.field == field
                        && write.key == change.key {
                        ensure!(selected.is_none(), Error::<T>::SealedFieldDuplicate);
                        selected = Some(index);
                    }
                }
                if change.value.is_none() {
                    ensure!(selected.is_none(), Error::<T>::SealedFieldUnexpected);
                    T::SealedFields::remove(deployment, &change.collection, &field, &change.key)?;
                } else if let Some(index) = selected {
                    ensure!(!used[index], Error::<T>::SealedFieldDuplicate);
                    T::SealedFields::store(deployment, &writes[index])?;
                    used[index] = true;
                } else {
                    let first_version = T::Records::meta(deployment, &change.collection, &change.key)
                        .is_some_and(|meta| meta.version == 1);
                    ensure!(!first_version && T::SealedFields::exists(deployment,
                        &change.collection, &field, &change.key), Error::<T>::SealedFieldMissing);
                }
            }
        }
        ensure!(used.into_iter().all(|item| item), Error::<T>::SealedFieldUnexpected);
        Ok(())
    }

    fn record_change(
        deployment: &DeploymentId,
        collection: &CollectionId,
        key: &RecordKey,
        deleted: bool,
        outcome: &mut ExecutionOutcome,
    ) -> DispatchResult {
        let value = if deleted {
            None
        } else {
            Some(T::Records::read_bytes(deployment, collection, key)
                .ok_or(Error::<T>::RecordInvalid)?)
        };
        outcome.record_changes.push(RecordChange {
            collection: collection.clone(),
            key: key.clone(),
            value,
        })
        .map_err(|_| Error::<T>::RecordChangeLimit.into())
    }

    /// Derive the same guard manifest used by native action execution.
    pub fn action_manifest(
        deployment: &DeploymentId,
        actor: &T::AccountId,
        action_name: &str,
        arguments: &Bindings,
    ) -> Result<AccessManifest, DispatchError> {
        let blueprint = Self::installed(deployment)?;
        let (action, bound) = Self::bind_action(&blueprint, action_name, arguments)?;
        Self::check_roles(deployment, actor, &action)?;
        let manifest = Self::derive_manifest(deployment, actor, &action, &bound, &blueprint)?;
        let mut meter = Self::meter();
        crate::manifest_guard::run_guarded_in_domain(&manifest, |guard| {
            Self::check_preconditions(
                deployment,
                actor,
                &action,
                &bound,
                &blueprint,
                guard,
                &mut meter,
            )
        })?;
        Ok(manifest)
    }

    fn bind_action(
        blueprint: &Blueprint,
        action_name: &str,
        arguments: &Bindings,
    ) -> Result<(Action, Bindings), DispatchError> {
        let action = blueprint
            .actions
            .iter()
            .find(|held| held.id.as_str() == action_name)
            .cloned()
            .ok_or(Error::<T>::ActionUnknown)?;


        let mut bound: Bindings = Vec::new();
        for param in action.params.iter() {
            let value = arguments
                .iter()
                .find(|(name, _)| name == &param.name)
                .map(|(_, value)| value.clone())
                .ok_or(Error::<T>::ParameterMissing)?;
            bound.push((param.name.clone(), value));
        }
        Ok((action, bound))
    }

    fn check_roles(
        deployment: &DeploymentId,
        actor: &T::AccountId,
        action: &Action,
    ) -> DispatchResult {
        if action.roles.is_empty() {
            return Ok(());
        }
        let now = T::Identity::now_millis();
        let held = T::Identity::roles_of(deployment, actor, now);
        for role in action.roles.iter() {
            if let Ok(named) = name_of(role.as_str()) {
                if held.contains(&named) {
                    return Ok(());
                }
            }
        }
        if let Ok(named) = name_of(action.id.as_str()) {
            let outcome = T::Identity::delegation_for(deployment, actor, &named, now);
            if let DelegationOutcome::Allowed { role, .. } = outcome {
                for declared in action.roles.iter() {
                    if let Ok(named_role) = name_of(declared.as_str()) {
                        if named_role == role {
                            return Ok(());
                        }
                    }
                }
            }
        }
        Err(Error::<T>::PermissionDenied.into())
    }

    fn derive_manifest(
        _deployment: &DeploymentId,
        actor: &T::AccountId,
        action: &Action,
        bound: &Bindings,
        blueprint: &Blueprint,
    ) -> Result<AccessManifest, DispatchError> {
        let mut map: alloc::collections::BTreeMap<ParamName, Value> =
            alloc::collections::BTreeMap::new();
        for (name, value) in bound.iter() {
            map.insert(name.clone(), value.clone());
        }
        let library = cerulea_blueprint::compose::BlockLibrary::build(&blueprint.blocks);
        action
            .derive_manifest(
                &map,
                Self::identity_of(actor),
                Self::now(),
                &library,
                &Path::root().field("action"),
            )
            .map_err(|_| Error::<T>::ManifestBreach.into())
    }

    fn check_preconditions(
        deployment: &DeploymentId,
        actor: &T::AccountId,
        action: &Action,
        bound: &Bindings,
        blueprint: &Blueprint,
        guard: &mut crate::manifest_guard::ManifestGuard<'_>,
        meter: &mut Meter,
    ) -> DispatchResult {
        let guard_cell = core::cell::RefCell::new(guard);
        let view = GuardedStateView::new(
            StateView::<T>::new(*deployment, T::MaxRowsPerRead::get()),
            &guard_cell,
        );
        let mut env = Env::with_view(Self::identity_of(actor), Self::now(), &view);
        for (name, value) in bound.iter() {
            env.bind(name, value.clone());
        }
        for rule in action.preconditions.iter() {
            let held = blueprint
                .rules
                .precondition(rule)
                .ok_or(Error::<T>::PreconditionFailed)?;
            let passed = held
                .check_inputs(&env, meter, &Path::root().field("precondition"))
                .map_err(|_| Error::<T>::BudgetSpent)?;
            ensure!(passed, Error::<T>::PreconditionFailed);
        }
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    fn run_effects(
        deployment: &DeploymentId,
        actor: &T::AccountId,
        effects: &[Effect],
        bound: &Bindings,
        blueprint: &Blueprint,
        guard: &mut crate::manifest_guard::ManifestGuard<'_>,
        meter: &mut Meter,
        outcome: &mut ExecutionOutcome,
    ) -> DispatchResult {
        let guard_cell = core::cell::RefCell::new(guard);
        let view = GuardedStateView::new(
            StateView::<T>::new(*deployment, T::MaxRowsPerRead::get()),
            &guard_cell,
        );
        let mut env = Env::with_view(Self::identity_of(actor), Self::now(), &view);
        for (name, value) in bound.iter() {
            env.bind(name, value.clone());
        }
        Self::walk_effects(
            deployment,
            actor,
            effects,
            &mut env,
            blueprint,
            &guard_cell,
            meter,
            outcome,
        )
    }

    #[allow(clippy::too_many_arguments)]
    fn walk_effects(
        deployment: &DeploymentId,
        actor: &T::AccountId,
        effects: &[Effect],
        env: &mut Env,
        blueprint: &Blueprint,
        guard: &core::cell::RefCell<&mut crate::manifest_guard::ManifestGuard<'_>>,
        meter: &mut Meter,
        outcome: &mut ExecutionOutcome,
    ) -> DispatchResult {
        for effect in effects.iter() {
            ensure!(
                outcome.effects < T::MaxEffectsPerAction::get(),
                Error::<T>::EffectLimitReached
            );
            outcome.effects = outcome.effects.saturating_add(1);
            Self::run_effect(
                deployment, actor, effect, env, blueprint, guard, meter, outcome,
            )?;
        }
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    fn run_effect(
        deployment: &DeploymentId,
        actor: &T::AccountId,
        effect: &Effect,
        env: &mut Env,
        blueprint: &Blueprint,
        guard: &core::cell::RefCell<&mut crate::manifest_guard::ManifestGuard<'_>>,
        meter: &mut Meter,
        outcome: &mut ExecutionOutcome,
    ) -> DispatchResult {
        let path = Path::root().field("effect");
        match effect {
            Effect::Insert {
                collection,
                key,
                record,
            } => {
                let range = Self::resolve_range(key, env, meter, &path)?;
                ensure!(
                    guard.borrow_mut().check_write(collection, &range),
                    Error::<T>::ManifestBreach
                );
                let value = Self::run_in(record, env, meter, &path)?;
                let written = T::Records::insert(deployment, collection, actor, &value)?;
                ensure!(
                    guard
                        .borrow_mut()
                        .check_write(collection, &KeyRange::Exact(written.to_vec())),
                    Error::<T>::ManifestBreach
                );
                Self::record_change(deployment, collection, &written, false, outcome)?;
                outcome.touched.push((collection.clone(), written));
            }
            Effect::Update {
                collection,
                key,
                field,
                value,
            } => {
                let range = Self::resolve_range(key, env, meter, &path)?;
                ensure!(
                    guard.borrow_mut().check_write(collection, &range),
                    Error::<T>::ManifestBreach
                );
                let produced = Self::run_in(value, env, meter, &path)?;
                let held =
                    T::Records::range(deployment, collection, &range, T::MaxRowsPerRead::get());
                for (record_key, record) in held.into_iter() {
                    let changed = set_at(&record, field, produced.clone())
                        .ok_or(Error::<T>::RecordInvalid)?;
                    T::Records::update(deployment, collection, actor, &record_key, &changed)?;
                    Self::record_change(deployment, collection, &record_key, false, outcome)?;
                    outcome.touched.push((collection.clone(), record_key));
                }
            }
            Effect::Delete { collection, key } => {
                let range = Self::resolve_range(key, env, meter, &path)?;
                ensure!(
                    guard.borrow_mut().check_write(collection, &range),
                    Error::<T>::ManifestBreach
                );
                let held = T::Records::keys(deployment, collection, T::MaxRowsPerRead::get());
                for record_key in held.into_iter() {
                    if Self::in_range(&range, record_key.as_slice()) {
                        T::Records::delete(deployment, collection, actor, &record_key)?;
                        Self::record_change(deployment, collection, &record_key, true, outcome)?;
                    }
                }
            }
            Effect::Read {
                collection,
                key,
                binding,
                ..
            } => {
                let range = Self::resolve_range(key, env, meter, &path)?;
                ensure!(
                    guard.borrow_mut().check_read(collection, &range),
                    Error::<T>::ManifestBreach
                );
                let held =
                    T::Records::range(deployment, collection, &range, T::MaxRowsPerRead::get());
                let record = held
                    .into_iter()
                    .next()
                    .map(|(_, value)| value)
                    .ok_or(Error::<T>::RecordInvalid)?;
                env.bind(binding, record);
            }
            Effect::Emit { event, payload } => {
                let declared = blueprint
                    .events
                    .iter()
                    .find(|held| &held.id == event)
                    .ok_or(Error::<T>::EventUnknown)?;
                let value = Self::run_in(payload, env, meter, &path)?;
                let _ = declared;
                outcome.events.push((event.clone(), value));
            }
            Effect::Transition {
                workflow,
                collection,
                key,
                to,
            } => {
                let range = Self::resolve_range(key, env, meter, &path)?;
                ensure!(
                    guard.borrow_mut().check_write(collection, &range),
                    Error::<T>::ManifestBreach
                );
                let held = T::Records::keys(deployment, collection, T::MaxRowsPerRead::get());
                let record_key = held
                    .into_iter()
                    .find(|found| Self::in_range(&range, found.as_slice()))
                    .ok_or(Error::<T>::RecordInvalid)?;
                T::Workflows::transition(deployment, workflow, collection, &record_key, to, actor)?;
                Self::record_change(deployment, collection, &record_key, false, outcome)?;
                outcome.touched.push((collection.clone(), record_key));
            }
            Effect::RunBlock { block, arguments } => {
                let declared = blueprint
                    .blocks
                    .iter()
                    .find(|held| &held.id == block)
                    .ok_or(Error::<T>::BlockUnknown)?;
                let mut replacements: alloc::collections::BTreeMap<ParamName, Expr> =
                    alloc::collections::BTreeMap::new();
                for (name, value) in arguments.iter() {
                    replacements.insert(name.clone(), value.clone());
                }
                let steps: Vec<Effect> = declared
                    .effects
                    .iter()
                    .map(|held| held.substitute(&replacements))
                    .collect();
                Self::walk_effects(
                    deployment, actor, &steps, env, blueprint, guard, meter, outcome,
                )?;
            }
        }
        Ok(())
    }

    fn resolve_range(
        key: &KeySelector,
        env: &Env,
        meter: &mut Meter,
        path: &Path,
    ) -> Result<KeyRange, DispatchError> {
        key.resolve(env, meter, path)
            .map_err(|_| Error::<T>::BudgetSpent.into())
    }

    fn in_range(range: &KeyRange, key: &[u8]) -> bool {
        match range {
            KeyRange::Full => true,
            KeyRange::Exact(held) => held.as_slice() == key,
            KeyRange::Prefix(held) => key.starts_with(held.as_slice()),
        }
    }

    fn check_invariants(
        deployment: &DeploymentId,
        actor: &T::AccountId,
        blueprint: &Blueprint,
        outcome: &ExecutionOutcome,
        guard: &mut crate::manifest_guard::ManifestGuard<'_>,
        meter: &mut Meter,
    ) -> DispatchResult {
        let guard_cell = core::cell::RefCell::new(guard);
        let view = GuardedStateView::new(
            StateView::<T>::new(*deployment, T::MaxRowsPerRead::get()),
            &guard_cell,
        );
        let env = Env::with_view(Self::identity_of(actor), Self::now(), &view);
        for (collection, key) in outcome.touched.iter() {
            let invariants = blueprint.rules.invariants_over(collection);
            if invariants.is_empty() {
                continue;
            }
            ensure!(
                guard_cell
                    .borrow_mut()
                    .check_read(collection, &KeyRange::Exact(key.to_vec())),
                Error::<T>::ManifestBreach
            );
            let record = match T::Records::read(deployment, collection, key) {
                Some(held) => held,
                None => continue,
            };
            for invariant in invariants.iter() {
                let held = invariant
                    .check_record(&record, &env, meter, &Path::root().field("invariant"))
                    .map_err(|_| Error::<T>::BudgetSpent)?;
                ensure!(held, Error::<T>::PreconditionFailed);
            }
        }
        Ok(())
    }

    fn compensate(
        deployment: &DeploymentId,
        actor: &T::AccountId,
        action: &Action,
        bound: &Bindings,
        blueprint: &Blueprint,
        failure: DispatchError,
        meter: &mut Meter,
    ) -> Result<ExecutionOutcome, DispatchError> {
        let reversed: Vec<Effect> = action.compensation.iter().rev().cloned().collect();
        let manifest = Self::derive_manifest(deployment, actor, action, bound, blueprint)?;
        let mut guard = crate::manifest_guard::ManifestGuard::new(&manifest);
        let mut outcome = ExecutionOutcome::new();
        let res = Self::run_effects(
            deployment,
            actor,
            &reversed,
            bound,
            blueprint,
            &mut guard,
            meter,
            &mut outcome,
        );
        if guard.verdict().is_err() {
            return Err(Error::<T>::ManifestBreach.into());
        }
        res?;
        outcome.steps = meter.used();
        outcome.failure = Some(Self::failure_sentence(&failure));

        for (event, payload) in outcome.events.iter() {
            Self::deposit_event(Event::EventEmitted {
                deployment: *deployment,
                event: Self::bounded(event.as_str())?,
                actor: actor.clone(),
                digest: Self::digest_of(payload),
            });
        }
        let reason = outcome.failure.clone().unwrap_or_default();
        Self::deposit_event(Event::ActionCompensated {
            deployment: *deployment,
            action: Self::bounded(action.id.as_str())?,
            actor: actor.clone(),
            reason: frame_support::BoundedVec::truncate_from(reason.into_bytes()),
        });
        Ok(outcome)
    }

    /// The plain sentence a failed run carries.
    pub fn failure_sentence(failure: &DispatchError) -> String {
        match failure {
            DispatchError::Module(held) => match held.message {
                Some(message) => alloc::format!(
                    "The action stopped at the step reporting {message}. The compensating steps ran in reverse."
                ),
                None => String::from(
                    "The action stopped at one of its steps. The compensating steps ran in reverse.",
                ),
            },
            // A message that already closes with a full stop keeps one full
            // stop in the sentence.
            DispatchError::Other(message) => alloc::format!(
                "The action stopped at the step reporting {}. The compensating steps ran in reverse.",
                message.trim_end_matches('.')
            ),
            _ => String::from(
                "The action stopped at one of its steps. The compensating steps ran in reverse.",
            ),
        }
    }
}
