//! Parallel domain execution across cores.
//!
//! Conflict domains reach disjoint state. Each domain runs on its own core. The
//! runner spreads the domains over a pool of worker threads, waits for every
//! domain, and merges the results in domain order.
//!
//! Determinism holds in three places. Each domain runs its members in the order
//! the ordering step settled. Each domain writes into its own overlay, so one
//! domain never sees a partial result of another. The merge applies the
//! overlays in domain order. Two nodes running the same block on different core
//! counts reach the same state.
//!
//! A transaction that reaches outside its Access Manifest aborts on its own.
//! The runner rolls that transaction back and carries on with the rest of the
//! domain.

use std::collections::BTreeMap;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;

use crate::engines::execution::meter::ResourceLimits;
use crate::engines::manifest::DeclaresAccess;
use crate::engines::manifest_guard::{
    AccessTally, ManifestGuard, MemoryStateStore, StateAccess, StoredRecord,
};
use crate::engines::{CollectionId, ConflictDomain, EngineError, TransactionClass};

/// One pending change held by a domain.
///
/// The collection and the key name the record. A body replaces the record. An
/// absent body removes the record.
type Change = (CollectionId, Vec<u8>, Option<Vec<u8>>);

/// The place one record sits, as the overlay keys it.
type Place = (CollectionId, Vec<u8>);

/// One journal entry recording the overlay value a write replaced.
///
/// An absent outer value means the overlay held no entry for that place.
type JournalEntry = (Place, Option<Option<Vec<u8>>>);

/// The state one domain sees while it runs.
///
/// Reads fall through to the block state. Writes land in an overlay held by
/// this domain alone. A journal records the overlay entry each write replaced,
/// so one transaction rolls back without disturbing the transactions before it.
pub struct DomainStore<'a> {
    base: &'a MemoryStateStore,
    overlay: BTreeMap<Place, Option<Vec<u8>>>,
    journal: Vec<JournalEntry>,
    journalling: bool,
}

impl<'a> DomainStore<'a> {
    /// Open a domain view over the block state.
    pub fn new(base: &'a MemoryStateStore) -> Self {
        DomainStore {
            base,
            overlay: BTreeMap::new(),
            journal: Vec::new(),
            journalling: false,
        }
    }

    /// Start recording the changes of one transaction.
    pub fn start_transaction(&mut self) {
        self.journal.clear();
        self.journalling = true;
    }

    /// Keep the changes of the running transaction.
    pub fn keep_transaction(&mut self) {
        self.journal.clear();
        self.journalling = false;
    }

    /// Undo the changes of the running transaction.
    pub fn undo_transaction(&mut self) {
        while let Some((place, previous)) = self.journal.pop() {
            match previous {
                Some(entry) => {
                    self.overlay.insert(place, entry);
                }
                None => {
                    self.overlay.remove(&place);
                }
            }
        }
        self.journalling = false;
    }

    /// The changes this domain made, in key order.
    pub fn changes(&self) -> Vec<Change> {
        self.overlay
            .iter()
            .map(|((collection, key), value)| (*collection, key.clone(), value.clone()))
            .collect()
    }

    fn record(&mut self, place: Place, value: Option<Vec<u8>>) {
        if self.journalling {
            let previous = self.overlay.get(&place).cloned();
            self.journal.push((place.clone(), previous));
        }
        self.overlay.insert(place, value);
    }
}

impl StateAccess for DomainStore<'_> {
    fn read(&self, collection: &CollectionId, key: &[u8]) -> Option<Vec<u8>> {
        match self.overlay.get(&(*collection, key.to_vec())) {
            Some(entry) => entry.clone(),
            None => self.base.read(collection, key),
        }
    }

    fn write(&mut self, collection: &CollectionId, key: &[u8], value: Vec<u8>) {
        self.record((*collection, key.to_vec()), Some(value));
    }

    fn remove(&mut self, collection: &CollectionId, key: &[u8]) {
        self.record((*collection, key.to_vec()), None);
    }

    fn records(&self) -> Vec<StoredRecord> {
        let mut records: BTreeMap<Place, Vec<u8>> = self.base.records().into_iter().collect();
        for ((collection, key), value) in self.overlay.iter() {
            match value {
                Some(body) => {
                    records.insert((*collection, key.clone()), body.clone());
                }
                None => {
                    records.remove(&(*collection, key.clone()));
                }
            }
        }
        records.into_iter().collect()
    }
}

/// The result of running one transaction.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct TransactionOutcome {
    /// The position the transaction held in the pending list.
    pub member: usize,
    /// The hash of the transaction.
    pub hash: [u8; 32],
    /// The count of accesses the transaction made.
    pub tally: AccessTally,
    /// The reason the transaction aborted, where it aborted.
    pub abort: Option<EngineError>,
}

impl TransactionOutcome {
    /// Report whether the transaction kept its changes.
    pub fn applied(&self) -> bool {
        self.abort.is_none()
    }
}

/// The result of running one domain.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct DomainOutcome {
    /// The position the domain held in the domain list.
    pub domain: usize,
    /// The highest transaction class the domain carried.
    pub highest_class: TransactionClass,
    /// The result of each member, in execution order.
    pub outcomes: Vec<TransactionOutcome>,
    /// The changes the domain made, in key order.
    pub changes: Vec<Change>,
}

impl DomainOutcome {
    /// The number of members that kept their changes.
    pub fn applied_count(&self) -> usize {
        self.outcomes
            .iter()
            .filter(|outcome| outcome.applied())
            .count()
    }

    /// The number of members that aborted.
    pub fn aborted_count(&self) -> usize {
        self.outcomes.len().saturating_sub(self.applied_count())
    }
}

/// The result of running every domain of one block.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ExecutionReport {
    /// One entry per domain, in domain order.
    pub domains: Vec<DomainOutcome>,
}

impl ExecutionReport {
    /// The number of transactions that kept their changes.
    pub fn applied_count(&self) -> usize {
        self.domains
            .iter()
            .map(|domain| domain.applied_count())
            .sum()
    }

    /// The number of transactions that aborted.
    pub fn aborted_count(&self) -> usize {
        self.domains
            .iter()
            .map(|domain| domain.aborted_count())
            .sum()
    }
}

/// A body the Execution Engine runs for one transaction.
///
/// A closure of the matching shape implements this trait.
pub trait TransactionRunner<T>: Send + Sync {
    /// Run one transaction against the guard.
    fn run(
        &self,
        transaction: &T,
        guard: &mut ManifestGuard<'_, DomainStore<'_>>,
    ) -> Result<(), EngineError>;
}

impl<T, F> TransactionRunner<T> for F
where
    F: Fn(&T, &mut ManifestGuard<'_, DomainStore<'_>>) -> Result<(), EngineError> + Send + Sync,
{
    fn run(
        &self,
        transaction: &T,
        guard: &mut ManifestGuard<'_, DomainStore<'_>>,
    ) -> Result<(), EngineError> {
        self(transaction, guard)
    }
}

/// The Execution Engine runner.
///
/// The worker count sets how many domains run at once. The count changes the
/// speed and leaves the result unchanged.
#[derive(Clone, Copy, Debug)]
pub struct DomainRunner {
    workers: usize,
}

impl Default for DomainRunner {
    fn default() -> Self {
        DomainRunner::across_available_cores()
    }
}

impl DomainRunner {
    /// Build a runner using one worker per available core.
    pub fn across_available_cores() -> Self {
        let workers = std::thread::available_parallelism()
            .map(|count| count.get())
            .unwrap_or(1);
        DomainRunner { workers }
    }

    /// Build a runner holding a fixed worker count.
    ///
    /// A count of zero rises to one, so the runner always makes progress.
    pub fn with_workers(workers: usize) -> Self {
        DomainRunner {
            workers: workers.max(1),
        }
    }

    /// The worker count this runner holds.
    pub fn workers(&self) -> usize {
        self.workers
    }

    /// Run every domain and merge the results into the block state.
    ///
    /// The runner returns one report per domain in domain order. The block
    /// state carries every change the domains kept.
    pub fn run<T, R>(
        &self,
        pending: &[T],
        domains: &[ConflictDomain],
        state: &mut MemoryStateStore,
        runner: &R,
    ) -> ExecutionReport
    where
        T: DeclaresAccess + Sync,
        R: TransactionRunner<T>,
    {
        self.run_with_limits(pending, domains, state, runner, ResourceLimits::standard())
    }

    /// Run every domain under the given resource limits.
    ///
    /// A transaction that crosses a limit aborts on its own. The rest of the
    /// domain carries on.
    pub fn run_with_limits<T, R>(
        &self,
        pending: &[T],
        domains: &[ConflictDomain],
        state: &mut MemoryStateStore,
        runner: &R,
        limits: ResourceLimits,
    ) -> ExecutionReport
    where
        T: DeclaresAccess + Sync,
        R: TransactionRunner<T>,
    {
        if domains.is_empty() {
            return ExecutionReport {
                domains: Vec::new(),
            };
        }
        let base: &MemoryStateStore = state;
        let next = AtomicUsize::new(0);
        let collected: Mutex<Vec<DomainOutcome>> = Mutex::new(Vec::with_capacity(domains.len()));
        let workers = self.workers.min(domains.len()).max(1);

        std::thread::scope(|scope| {
            for _ in 0..workers {
                scope.spawn(|| loop {
                    let index = next.fetch_add(1, Ordering::SeqCst);
                    if index >= domains.len() {
                        break;
                    }
                    let outcome =
                        run_one_domain(index, &domains[index], pending, base, runner, limits);
                    collected
                        .lock()
                        .expect("the result list stays available")
                        .push(outcome);
                });
            }
        });

        let mut results = collected
            .into_inner()
            .expect("the result list stays available");
        results.sort_by_key(|outcome| outcome.domain);
        for outcome in &results {
            for (collection, key, value) in &outcome.changes {
                match value {
                    Some(body) => state.write(collection, key, body.clone()),
                    None => state.remove(collection, key),
                }
            }
        }
        ExecutionReport { domains: results }
    }
}

fn run_one_domain<T, R>(
    index: usize,
    domain: &ConflictDomain,
    pending: &[T],
    base: &MemoryStateStore,
    runner: &R,
    limits: ResourceLimits,
) -> DomainOutcome
where
    T: DeclaresAccess + Sync,
    R: TransactionRunner<T>,
{
    let mut store = DomainStore::new(base);
    let mut outcomes = Vec::with_capacity(domain.members.len());
    for member in &domain.members {
        let transaction = &pending[*member];
        store.start_transaction();
        let (result, tally) = {
            let mut guard = ManifestGuard::with_limits(transaction.manifest(), &mut store, limits);
            let result = runner.run(transaction, &mut guard);
            let tally = guard.tally();
            // The guard holds the verdict on every access. A body that sets
            // an abort aside and reports success still aborts, so the manifest
            // and the resource bounds hold whatever the body returns.
            let result = match (result, guard.abort_reason()) {
                (Ok(()), Some(reason)) => Err(reason.clone()),
                (held, _) => held,
            };
            (result, tally)
        };
        match result {
            Ok(()) => {
                store.keep_transaction();
                outcomes.push(TransactionOutcome {
                    member: *member,
                    hash: transaction.transaction_hash(),
                    tally,
                    abort: None,
                });
            }
            Err(reason) => {
                store.undo_transaction();
                outcomes.push(TransactionOutcome {
                    member: *member,
                    hash: transaction.transaction_hash(),
                    tally,
                    abort: Some(reason),
                });
            }
        }
    }
    DomainOutcome {
        domain: index,
        highest_class: domain.highest_class,
        outcomes,
        changes: store.changes(),
    }
}

#[cfg(test)]
#[path = "runner_tests.rs"]
mod tests;
