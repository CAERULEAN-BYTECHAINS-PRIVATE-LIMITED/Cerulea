//! Equivocation report propagation.
//!
//! Equivocation means one validator sealing two different headers for one slot
//! at any rank. A slot is one fixed span of time. A node holding both headers
//! builds the evidence and sends it to its peers on this path. A node that saw
//! one header alone learns of the other here.
//!
//! # What the receiving node trusts
//!
//! The receiving node trusts the evidence rather than the peer. The report
//! carries both sealed headers with the signature the author placed on each
//! one. The node runs the whole check itself. A report that fails any part of
//! the check goes no further.
//!
//! # What keeps the path bounded
//!
//! Three limits hold. A hard byte bound runs before any decoding, so an
//! oversized message costs one length comparison. A capped message set
//! remembers the reports already seen and evicts the entry that went longest
//! without a hit. A capped queue holds the checked proofs waiting for the
//! evidence extrinsic and refuses a proof at capacity.

use codec::Decode;
use log::{info, warn};
use parking_lot::RwLock;
use sc_network::PeerId;
use sc_network_gossip::{MessageIntent, ValidationResult, ValidatorContext};
use sp_runtime::traits::Block as BlockT;
use std::sync::Arc;

use crate::engines::authoring::equivocation::{
    accept_report, EquivocationFacts, EquivocationProof, ReportQueue,
};
use crate::engines::commit::gossip::MessageSet;

pub use crate::engines::authoring::equivocation::{
    EQUIVOCATION_PROTOCOL_NAME, MAX_EQUIVOCATION_REPORT_BYTES,
};

/// The validator of the equivocation report path.
///
/// The validator checks every arriving report and places the proofs it accepts
/// in the queue. The node then submits the evidence extrinsic to the framework
/// pallet, which returns the standing of the named validator to zero.
pub struct EquivocationGossipValidator<B: BlockT> {
    queue: Arc<RwLock<ReportQueue>>,
    known_messages: RwLock<MessageSet<B::Hash>>,
}

impl<B: BlockT> EquivocationGossipValidator<B> {
    /// Build a validator over one report queue.
    pub fn new(queue: Arc<RwLock<ReportQueue>>) -> Self {
        EquivocationGossipValidator {
            queue,
            known_messages: RwLock::new(MessageSet::new()),
        }
    }

    /// The queue this validator fills.
    pub fn queue(&self) -> Arc<RwLock<ReportQueue>> {
        self.queue.clone()
    }

    /// Check one arriving message and place the proof it carries.
    ///
    /// The call reports the facts the proof states where every check passes.
    pub fn accept(&self, data: &[u8]) -> Result<EquivocationFacts, String> {
        let (report, facts) = accept_report(data).map_err(|reason| reason.to_string())?;
        self.place(report.proof);
        Ok(facts)
    }

    /// Place one checked proof in the queue.
    fn place(&self, proof: EquivocationProof) -> bool {
        self.queue.write().place(proof)
    }

    /// The proofs waiting for the evidence extrinsic.
    pub fn waiting(&self) -> Vec<EquivocationProof> {
        self.queue.read().held()
    }
}

impl<B: BlockT> sc_network_gossip::Validator<B> for EquivocationGossipValidator<B>
where
    B: BlockT + 'static,
{
    fn validate(
        &self,
        _context: &mut dyn ValidatorContext<B>,
        _sender: &PeerId,
        data: &[u8],
    ) -> ValidationResult<B::Hash> {
        let digest = sp_core::hashing::blake2_256(data);
        let topic = B::Hash::decode(&mut &digest[..]).unwrap_or_default();

        {
            let mut known = self.known_messages.write();
            if known.record(topic) {
                return ValidationResult::ProcessAndDiscard(topic);
            }
        }

        match self.accept(data) {
            Ok(facts) => {
                warn!(
                    "Authoring Engine equivocation: a peer reported two headers sealed for slot {} \
                     at rank {}. The evidence goes to the framework pallet.",
                    facts.slot, facts.rank
                );
                ValidationResult::ProcessAndKeep(topic)
            }
            Err(reason) => {
                info!(
                    "Authoring Engine equivocation: the report was set aside. {}",
                    reason
                );
                ValidationResult::Discard
            }
        }
    }

    fn message_expired<'a>(&'a self) -> Box<dyn FnMut(B::Hash, &[u8]) -> bool + 'a> {
        Box::new(move |_topic, _data| false)
    }

    fn message_allowed<'a>(
        &'a self,
    ) -> Box<dyn FnMut(&PeerId, MessageIntent, &B::Hash, &[u8]) -> bool + 'a> {
        Box::new(move |_peer, _intent, _topic, _data| true)
    }
}

#[cfg(test)]
#[path = "equivocation_gossip_tests.rs"]
mod tests;
