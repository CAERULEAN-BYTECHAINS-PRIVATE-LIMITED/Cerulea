//! Deciding whether there is anything worth authoring a block for.
//!
//! A validator that authors on a fixed cadence writes a header, a body, a justification
//! and a fresh set of state-trie nodes for every block, whether or not the block records
//! anything. On an idle chain that is the whole cost of running it: about two blocks a
//! second fills a 5 GB volume in two months with blocks that say nothing.
//!
//! With `ConsensusParams::skip_empty_blocks` set, the engine authors only when a block
//! would carry something:
//!
//! * a **record** -- any extrinsic that is not the author's own inherent and not a DVF
//!   finality justification. One waiting record is enough, and under load there is
//!   always one waiting, so the block cadence under load is exactly what it was.
//! * the **finality justification of a block that carried records**. DVF finalizes a
//!   block in the node and then submits the justification as an extrinsic so that the
//!   runtime's own finalized head follows. That extrinsic gets its block, so at rest the
//!   on-chain finalized head covers every record on the chain.
//!
//! What does *not* get a block is the justification of a block that carried nothing but
//! a justification. Without that rule the chain would never come to rest: every block's
//! justification is an extrinsic that asks for another block. Such a justification stays
//! in the pool and rides along in the next block that is authored for another reason.
//! The block it justifies is still finalized in the node, justification attached, the
//! moment the votes are in; only the runtime's bookkeeping for that one block waits.
//!
//! Everything here errs towards authoring. An extrinsic that cannot be decoded, a block
//! body that cannot be read and a justification for an unknown block all count as work,
//! so the failure mode of this module is an extra block, never a record left waiting.
//!
//! The tests are in `tests/idle_authoring.rs`.

use cerulea_runtime::{RuntimeCall, UncheckedExtrinsic};
use codec::Decode;
use sp_core::H256;
use sp_runtime::traits::ExtrinsicLike;

/// What an extrinsic is, as far as the decision to author a block is concerned.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ExtrinsicKind {
    /// Put into every block by its author (the timestamp). Says nothing by itself.
    Inherent,
    /// A DVF finality justification for the block with this hash.
    Justification(H256),
    /// Anything else. A block is always worth authoring for one of these.
    Record,
}

/// Why a block is wanted although the chain could otherwise stay at rest.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Wanted {
    /// A record is waiting in the pool.
    Records,
    /// The justification of a block that carried records is waiting in the pool.
    Finality,
    /// Nothing is waiting, but the idle heartbeat interval has passed.
    Heartbeat,
    /// The chain has not advanced since this node started. One block after every start
    /// shows the node can author, and puts on the chain whatever a restart left behind.
    Startup,
}

impl Wanted {
    /// Short description for the log.
    pub fn describe(&self) -> &'static str {
        match self {
            Wanted::Records => "a transaction is waiting",
            Wanted::Finality => "a finality justification for recorded data is waiting",
            Wanted::Heartbeat => "idle heartbeat",
            Wanted::Startup => "first block after start",
        }
    }
}

/// Classifies a SCALE-encoded extrinsic of this runtime.
pub fn classify(encoded: &[u8]) -> ExtrinsicKind {
    let xt = match UncheckedExtrinsic::decode(&mut &encoded[..]) {
        Ok(xt) => xt,
        Err(_) => return ExtrinsicKind::Record,
    };
    // Only a bare extrinsic can be an inherent or a justification. The same call signed
    // by an account is somebody's transaction (it will fail, and they will have paid for
    // it), and a transaction gets its block.
    if !xt.is_bare() {
        return ExtrinsicKind::Record;
    }
    match xt.function {
        RuntimeCall::Timestamp(_) => ExtrinsicKind::Inherent,
        RuntimeCall::Dvf(pallet_cerulea_dvf::Call::submit_justification { justification }) =>
            ExtrinsicKind::Justification(justification.block_hash),
        _ => ExtrinsicKind::Record,
    }
}

/// True when a block body (its extrinsics, SCALE-encoded) carries at least one record.
pub fn body_carries_records<I, X>(body: I) -> bool
where
    I: IntoIterator<Item = X>,
    X: AsRef<[u8]>,
{
    body.into_iter().any(|xt| classify(xt.as_ref()) == ExtrinsicKind::Record)
}

/// Looks at the ready extrinsics of the transaction pool and says whether they justify
/// a block. `block_carried_records` is asked about the block a pending justification
/// refers to; it must answer `true` when it cannot tell.
pub fn pool_wants_block<I, X, F>(ready: I, mut block_carried_records: F) -> Option<Wanted>
where
    I: IntoIterator<Item = X>,
    X: AsRef<[u8]>,
    F: FnMut(&H256) -> bool,
{
    let mut wanted = None;
    for xt in ready {
        match classify(xt.as_ref()) {
            ExtrinsicKind::Justification(target) => {
                if block_carried_records(&target) {
                    wanted = Some(Wanted::Finality);
                }
            }
            // An inherent has no business in the pool; treat it like anything else
            // unexpected and author.
            ExtrinsicKind::Record | ExtrinsicKind::Inherent => return Some(Wanted::Records),
        }
    }
    wanted
}
