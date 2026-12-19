//! The local author gate on block production.
//!
//! Block production begins only where the local keystore holds the scheduled
//! author key for the slot at the claimed rank. Every other node stands down
//! and waits.
//!
//! The gate closes the second authorship defect. Before the gate, every
//! validator node attempted every block and a timing guard alone kept two nodes
//! apart. A node that holds no key for the slot now produces nothing at all.
//!
//! # What the gate checks
//!
//! 1. The slot still waits for a block.
//! 2. A rank holds the slot at this moment.
//! 3. The committee gives that rank to a validator.
//! 4. The local keystore holds both keys of that validator.
//!
//! A pass on all four returns a ticket. The ticket carries the slot, the rank,
//! the two keys and the slot draw the node produced from its own keystore. The
//! seal step signs that ticket.

use sp_core::{ed25519, sr25519};
use sp_keystore::{Keystore, KeystorePtr};

use super::draw::{draw_from_keystore, DrawResult};
use super::fallback::FallbackTracker;
use super::seal::{SealClaim, ValidatorKeys};
use super::verify::{SlotContext, ValidatorRegistry};
use crate::engines::peers::PeerSet;
use crate::engines::{EngineError, Rank, Slot};
use crate::{CERULEA_DRAW_KEY_TYPE, CERULEA_KEY_TYPE};

/// The permission to produce one block.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct AuthorTicket {
    /// The slot the block serves.
    pub slot: Slot,
    /// The rank the local validator holds.
    pub rank: Rank,
    /// The two keys of the local validator.
    pub keys: ValidatorKeys,
    /// The slot draw the local node produced.
    pub draw: DrawResult,
    /// The moment the gate opened, in milliseconds.
    pub moment_ms: u64,
}

impl AuthorTicket {
    /// The seal claim this ticket carries into the seal step.
    pub fn seal_claim(&self) -> SealClaim {
        SealClaim::new(
            self.slot,
            self.rank,
            self.keys.seal,
            self.draw.clone(),
            self.moment_ms,
        )
    }
}

/// The reason a node stands down for one slot.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum StandDown {
    /// A block already claimed the slot.
    SlotClaimed,
    /// No rank holds the slot at this moment.
    WindowClosed,
    /// The committee gives this rank to no validator.
    RankEmpty {
        /// The rank holding the slot.
        rank: u8,
    },
    /// The local keystore holds no key for the scheduled author.
    KeyAbsent {
        /// The rank holding the slot.
        rank: u8,
    },
    /// The scheduled author sits outside the validator key registry.
    AuthorUnrecorded {
        /// The rank holding the slot.
        rank: u8,
    },
    /// The licence of the deployment lapsed, so block production stopped.
    ///
    /// Reading stays open throughout. Export stays open throughout.
    ProductionSuspended,
    /// The peer set fails the diversity requirement, so authoring halted.
    ///
    /// An eclipse attack isolates a node behind attacker-controlled peers.
    /// Reading stays open throughout. Import stays open throughout. Authoring
    /// resumes as soon as the peer set recovers.
    Eclipsed,
}

impl StandDown {
    /// One plain sentence stating why the node stands down.
    pub fn reason(&self) -> &'static str {
        match self {
            StandDown::SlotClaimed => "A block already claimed this slot.",
            StandDown::WindowClosed => "No rank holds this slot at this moment.",
            StandDown::RankEmpty { .. } => "The committee gives this rank to no validator.",
            StandDown::KeyAbsent { .. } => {
                "The local keystore holds no key for the scheduled author."
            }
            StandDown::AuthorUnrecorded { .. } => {
                "The scheduled author sits outside the validator key registry."
            }
            StandDown::ProductionSuspended => {
                "The licence of the deployment lapsed. Renew the subscription and install the new licence."
            }
            StandDown::Eclipsed => {
                "The peer set of this node fails the diversity requirement. Add peers in other address ranges."
            }
        }
    }
}

/// What the gate decided for one slot.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum GateDecision {
    /// The local node produces the block.
    Author(Box<AuthorTicket>),
    /// The local node stands down and waits.
    StandDown(StandDown),
}

impl GateDecision {
    /// The ticket, where the gate opened.
    pub fn ticket(&self) -> Option<&AuthorTicket> {
        match self {
            GateDecision::Author(ticket) => Some(ticket),
            GateDecision::StandDown(_) => None,
        }
    }

    /// Report whether the gate opened.
    pub fn opens(&self) -> bool {
        matches!(self, GateDecision::Author(_))
    }
}

/// The local author gate.
#[derive(Clone)]
pub struct AuthorGate {
    keystore: KeystorePtr,
}

impl AuthorGate {
    /// Build a gate over the node keystore.
    pub fn new(keystore: KeystorePtr) -> Self {
        AuthorGate { keystore }
    }

    /// The draw keys the local keystore holds.
    pub fn local_draw_keys(&self) -> Vec<sr25519::Public> {
        self.keystore.sr25519_public_keys(CERULEA_DRAW_KEY_TYPE)
    }

    /// The seal keys the local keystore holds.
    pub fn local_seal_keys(&self) -> Vec<ed25519::Public> {
        self.keystore.ed25519_public_keys(CERULEA_KEY_TYPE)
    }

    /// Report whether the local keystore holds both keys of a validator.
    pub fn holds(&self, keys: &ValidatorKeys) -> bool {
        self.local_draw_keys().contains(&keys.draw) && self.local_seal_keys().contains(&keys.seal)
    }

    /// Decide whether the local node produces the block for one slot.
    ///
    /// The call reports a problem only where the keystore itself refuses. Every
    /// other outcome is a decision to author or to stand down.
    pub fn decide<R: ValidatorRegistry>(
        &self,
        context: &SlotContext,
        registry: &R,
        tracker: &FallbackTracker,
        moment_ms: u64,
    ) -> Result<GateDecision, EngineError> {
        if !tracker.waiting() {
            return Ok(GateDecision::StandDown(StandDown::SlotClaimed));
        }
        let rank = match tracker.holder_at(moment_ms) {
            Some(rank) => rank,
            None => return Ok(GateDecision::StandDown(StandDown::WindowClosed)),
        };
        let scheduled = match context.committee.at_rank(rank) {
            Some(validator) => *validator,
            None => {
                return Ok(GateDecision::StandDown(StandDown::RankEmpty {
                    rank: rank.0,
                }))
            }
        };
        let seal_key = match registry.seal_key_of(&scheduled) {
            Some(key) => key,
            None => {
                return Ok(GateDecision::StandDown(StandDown::AuthorUnrecorded {
                    rank: rank.0,
                }))
            }
        };
        let keys = ValidatorKeys::new(scheduled, seal_key);
        if !self.holds(&keys) {
            return Ok(GateDecision::StandDown(StandDown::KeyAbsent {
                rank: rank.0,
            }));
        }
        let draw = draw_from_keystore(&self.keystore, &scheduled, &context.input)?;
        Ok(GateDecision::Author(Box::new(AuthorTicket {
            slot: context.input.slot,
            rank,
            keys,
            draw,
            moment_ms,
        })))
    }

    /// Decide whether the local node produces the block, reading the peer set.
    ///
    /// An eclipse attack isolates a node behind attacker-controlled peers. A
    /// node whose peer set fails the diversity requirement halts authoring and
    /// stands down. Reading stays open. Import stays open. Authoring resumes as
    /// soon as the peer set recovers.
    pub fn decide_with_peers<R: ValidatorRegistry>(
        &self,
        context: &SlotContext,
        registry: &R,
        tracker: &FallbackTracker,
        moment_ms: u64,
        peers: &PeerSet,
    ) -> Result<GateDecision, EngineError> {
        if !peers.authoring_allowed() {
            return Ok(GateDecision::StandDown(StandDown::Eclipsed));
        }
        self.decide(context, registry, tracker, moment_ms)
    }
}

#[cfg(test)]
#[path = "gate_tests.rs"]
mod tests;
