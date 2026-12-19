//! Deterministic ordering inside a conflict domain.
//!
//! Domains run in parallel. The order inside one domain settles before the
//! domain runs. Three keys settle it.
//!
//! 1. **Class, descending.** A constitutional transaction runs ahead of a
//!    structural one. A structural transaction runs ahead of a financial one. A
//!    financial transaction runs ahead of a routine one. The heaviest work
//!    lands first, so a domain that runs short of room still carries the weight
//!    that matters.
//! 2. **Arrival sequence, ascending.** Two transactions of one class run in the
//!    order the pool received them.
//! 3. **Transaction hash, ascending.** Two transactions matching on class and
//!    arrival run in hash order.
//!
//! Every validator holds the same three values for every transaction, so every
//! validator reproduces the same order from the same block.

use core::cmp::Reverse;

use crate::engines::manifest::DeclaresAccess;
use crate::engines::{ConflictDomain, Engine, EngineKind, ExecutionEngine};

use super::partition::DomainPartitioner;

/// The sort key one transaction carries.
///
/// The key renders the three ordering rules as one comparable value.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct OrderKey {
    /// The class, reversed so the heaviest class sorts first.
    pub class: Reverse<u8>,
    /// The position the transaction took in the arrival queue.
    pub arrival: u64,
    /// The hash of the transaction.
    pub hash: [u8; 32],
}

impl OrderKey {
    /// Read the sort key of one transaction.
    pub fn of<T: DeclaresAccess>(transaction: &T) -> Self {
        OrderKey {
            class: Reverse(transaction.class() as u8),
            arrival: transaction.arrival_sequence(),
            hash: transaction.transaction_hash(),
        }
    }
}

/// Settle the execution order of one domain.
///
/// The returned list holds the same members in execution order.
pub fn order_members<T: DeclaresAccess>(pending: &[T], members: &[usize]) -> Vec<usize> {
    let mut ordered: Vec<usize> = members.to_vec();
    ordered.sort_by_key(|member| OrderKey::of(&pending[*member]));
    ordered
}

/// Settle the execution order of every domain in place.
pub fn order_domains<T: DeclaresAccess>(pending: &[T], domains: &mut [ConflictDomain]) {
    for domain in domains.iter_mut() {
        domain.members = order_members(pending, &domain.members);
    }
}

impl Engine for DomainPartitioner {
    const KIND: EngineKind = EngineKind::Execution;
}

impl ExecutionEngine for DomainPartitioner {
    fn partition<T: DeclaresAccess>(&self, pending: &[T]) -> Vec<ConflictDomain> {
        let mut domains = self.partition_domains(pending);
        order_domains(pending, &mut domains);
        domains
    }

    fn order<T: DeclaresAccess>(&self, pending: &[T], members: &[usize]) -> Vec<usize> {
        order_members(pending, members)
    }
}

#[cfg(test)]
#[path = "ordering_tests.rs"]
mod tests;
