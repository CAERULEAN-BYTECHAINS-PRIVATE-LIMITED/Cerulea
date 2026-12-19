//! Commit Engine vote gossip.
//!
//! Validators exchange two kinds of message on the commit protocol. A vote
//! names one block at one checkpoint height in one round. A round timeout
//! states that the signer saw no commitment in one round at one height and
//! names the block the signer was locked on at that height as of that round. The round timeouts of more than one
//! third of the Trust Score weight form the round change certificate the
//! Commit Engine lock reads. See [`crate::engines::commit::lock`].
//!
//! The pool holds one vote per validator per round. A second vote from the
//! same validator in the same round is refused. Where the second vote names a
//! different block, the pool keeps both votes as equivocation evidence, stops
//! counting that validator in that round and hands the pair to the aggregator,
//! which reports it to the chain.

use crate::engines::commit::gossip::MessageSet;
use crate::engines::commit::lock::round_timeout_payload;
use crate::metrics::CommitMetrics;
use codec::{Decode, Encode};
use log::{debug, info, warn};
use pallet_cerulea_dcf::DcfApi as RuntimeDcfApi;
use pallet_cerulea_registry::CommitApi as RuntimeCommitApi;
use parking_lot::RwLock;
use sc_network::PeerId;
use sc_network_gossip::{MessageIntent, ValidationResult, ValidatorContext};
use sp_api::ProvideRuntimeApi;
use sp_blockchain::HeaderBackend;
use sp_core::ed25519;
use sp_runtime::traits::{Block as BlockT, NumberFor};
use std::collections::{HashMap, HashSet};
use std::sync::Arc;

/// The protocol ID for Commit Engine Vote Gossiping.
pub const COMMIT_PROTOCOL_NAME: &str = "/cerulea/commit/2";

/// The structure of a Commit Engine Vote gossiped over the P2P network.
#[derive(Debug, Clone, Encode, Decode, PartialEq, Eq)]
pub struct CommitVoteMessage<Hash, AccountId> {
    /// Epoch ID
    pub epoch_id: u32,
    /// Validator set ID
    pub validator_set_id: u32,
    /// Round number
    pub round_number: u32,
    /// Block number
    pub block_number: u32,
    /// Block hash
    pub block_hash: Hash,
    /// Validator account ID
    pub validator_account_id: AccountId,
    /// Validator public key
    pub validator_public_key: ed25519::Public,
    /// Signature
    pub signature: ed25519::Signature,
}

/// One round timeout statement.
///
/// The signer states that it saw no commitment at one height in one round and
/// names the block it was locked on at that height as of that round, if any.
/// The signature
/// covers every field under its own domain tag, so a timeout never passes for
/// a vote.
#[derive(Debug, Clone, Encode, Decode, PartialEq, Eq)]
pub struct RoundTimeoutMessage<Hash, AccountId> {
    /// Epoch ID
    pub epoch_id: u32,
    /// Validator set ID
    pub validator_set_id: u32,
    /// The round that closed with no commitment the signer saw.
    pub round_number: u32,
    /// The checkpoint height the statement covers.
    pub block_number: u32,
    /// The block the signer was locked on at that height as of that round.
    pub voted: Option<Hash>,
    /// The signer account.
    pub validator_account_id: AccountId,
    /// The signer seal key.
    pub validator_public_key: ed25519::Public,
    /// The signature over the statement.
    pub signature: ed25519::Signature,
}

impl<Hash: Encode, AccountId: Encode> RoundTimeoutMessage<Hash, AccountId> {
    /// The bytes the signature covers.
    pub fn payload(&self) -> Vec<u8> {
        let voted = self.voted.as_ref().map(hash_bytes);
        round_timeout_payload(
            self.epoch_id,
            self.validator_set_id,
            self.round_number,
            self.block_number,
            &voted,
            &self.validator_account_id.encode(),
        )
    }
}

/// Read a block hash as thirty two bytes.
///
/// Every Cerulea block hash encodes as thirty two bytes. A shorter encoding
/// fills the tail with zeros.
pub fn hash_bytes<Hash: Encode>(hash: &Hash) -> [u8; 32] {
    let encoded = hash.encode();
    let mut bytes = [0u8; 32];
    let length = encoded.len().min(32);
    bytes[..length].copy_from_slice(&encoded[..length]);
    bytes
}

/// The messages the commit protocol carries.
#[derive(Debug, Clone, Encode, Decode, PartialEq, Eq)]
pub enum CommitMessage<Hash, AccountId> {
    /// One vote.
    Vote(CommitVoteMessage<Hash, AccountId>),
    /// One round timeout statement.
    RoundTimeout(RoundTimeoutMessage<Hash, AccountId>),
    /// One commitment: the votes that committed a block.
    Commitment(CommitmentMessage<Hash, AccountId>),
}

/// One commitment, the justification that committed one block.
///
/// A node that commits a block sends the commitment to every peer. The gossip
/// store keeps the newest commitment, so a peer that connects or reconnects
/// receives it at once. A validator that missed the votes of a round, or was
/// cut off while the others committed, then commits the block from any one
/// peer that holds the commitment.
#[derive(Debug, Clone, Encode, Decode, PartialEq, Eq)]
pub struct CommitmentMessage<Hash, AccountId> {
    /// The height of the committed block.
    pub block_number: u32,
    /// The votes that committed the block.
    pub justification: CommitJustification<Hash, AccountId>,
}

/// The first byte of an encoded commitment message.
pub const COMMITMENT_MESSAGE_INDEX: u8 = 2;

/// The commitment message one committed block goes out as.
///
/// Nothing goes out for a block at or below the last one sent. Nothing goes
/// out for a block committed without a Commit Engine justification either, as
/// a block committed from the chain record is.
pub fn commitment_bytes<Hash: Encode + Decode, AccountId: Encode + Decode>(
    number: u32,
    last_sent: u32,
    justification: Option<&Vec<u8>>,
) -> Option<Vec<u8>> {
    if number <= last_sent {
        return None;
    }
    let encoded = justification?;
    let justification = CommitJustification::<Hash, AccountId>::decode(&mut &encoded[..]).ok()?;
    Some(
        CommitMessage::Commitment(CommitmentMessage {
            block_number: number,
            justification,
        })
        .encode(),
    )
}

/// The rounds a vote or a round timeout statement stays in the gossip store.
///
/// The lock reads statements as far back as its statement window, so the
/// store keeps messages that long. Older messages leave the store, and so do
/// messages at or below the committed head.
pub const GOSSIP_KEEP_ROUNDS: u32 = crate::engines::commit::lock::STATEMENT_WINDOW_ROUNDS;

/// The rounds a message is sent again to peers that already hold it.
///
/// The gossip engine repeats its store to every peer three times every two
/// seconds. Only the messages of the current and the previous round are
/// repeated, so a message lost in transit arrives again while the rest of the
/// store costs nothing.
pub const GOSSIP_REPEAT_ROUNDS: u32 = 1;

/// Report whether one message still belongs in the gossip store.
///
/// `committed` is the committed head and `round` the current round.
pub fn message_live<Hash, AccountId>(
    message: &CommitMessage<Hash, AccountId>,
    committed: u32,
    round: u32,
) -> bool {
    match message {
        CommitMessage::Vote(vote) => {
            vote.block_number > committed
                && vote.round_number.saturating_add(GOSSIP_KEEP_ROUNDS) >= round
        }
        CommitMessage::RoundTimeout(statement) => {
            statement.block_number > committed
                && statement.round_number.saturating_add(GOSSIP_KEEP_ROUNDS) >= round
        }
        // The newest commitment stays for peers that connect later.
        CommitMessage::Commitment(commitment) => commitment.block_number >= committed,
    }
}

/// Report whether the gossip store drops one encoded message.
///
/// A message the node cannot read leaves the store at once.
pub fn message_expired_bytes<Hash: Decode, AccountId: Decode>(
    data: &[u8],
    committed: u32,
    round: u32,
) -> bool {
    match CommitMessage::<Hash, AccountId>::decode(&mut &data[..]) {
        Ok(message) => !message_live(&message, committed, round),
        Err(_) => true,
    }
}

/// Report whether the gossip engine sends one encoded message to a peer.
///
/// A peer lacking the message always receives it. The periodic repeat to a
/// peer that already holds it covers the current and the previous round
/// alone.
pub fn message_allowed_bytes<Hash: Decode, AccountId: Decode>(
    intent: MessageIntent,
    data: &[u8],
    committed: u32,
    round: u32,
) -> bool {
    match intent {
        MessageIntent::Broadcast | MessageIntent::ForcedBroadcast => true,
        MessageIntent::PeriodicRebroadcast => {
            match CommitMessage::<Hash, AccountId>::decode(&mut &data[..]) {
                Ok(message) => message_repeated(&message, committed, round),
                Err(_) => false,
            }
        }
    }
}

/// Report whether one message is sent again to a peer that already holds it.
pub fn message_repeated<Hash, AccountId>(
    message: &CommitMessage<Hash, AccountId>,
    committed: u32,
    round: u32,
) -> bool {
    match message {
        CommitMessage::Vote(vote) => {
            vote.block_number > committed
                && vote.round_number.saturating_add(GOSSIP_REPEAT_ROUNDS) >= round
        }
        CommitMessage::RoundTimeout(statement) => {
            statement.block_number > committed
                && statement.round_number.saturating_add(GOSSIP_REPEAT_ROUNDS) >= round
        }
        // A commitment goes out once to each peer, and to each peer that
        // connects, never on the periodic repeat.
        CommitMessage::Commitment(_) => false,
    }
}

/// The structure of a Commit Engine Justification containing a threshold of votes
#[derive(Debug, Clone, Encode, Decode, PartialEq, Eq)]
pub struct CommitJustification<Hash, AccountId> {
    /// Round number for this justification
    pub round_number: u32,
    /// Block hash being justified
    pub block_hash: Hash,
    /// Collection of votes that justify this block
    pub votes: Vec<CommitVoteMessage<Hash, AccountId>>,
}

/// What the pool did with one offered vote.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum VoteOffer {
    /// The pool took the vote.
    Inserted,
    /// The pool already holds this exact vote. The repeat is refused.
    Repeated,
    /// The pool holds a different vote from the same validator in the same
    /// round. The pool kept both as equivocation evidence.
    Conflicting,
}

/// The answer gossip gives for one offered vote.
///
/// `offer` is what the pool did with the vote, or nothing where the checks
/// refused it: a stale round, an epoch outside the current range, a signer
/// outside the active set. A refused vote is discarded. The gossip engine
/// changes the standing of a peer for a kept or processed message, which
/// earns standing, and for the same bytes sent twice by one peer. A discarded
/// vote therefore costs the sending peer nothing. A peer that relays old or
/// repeated votes during a stall keeps its standing and its connection.
pub fn vote_verdict<H>(offer: Option<VoteOffer>, topic: H) -> ValidationResult<H> {
    match offer {
        Some(VoteOffer::Inserted) => ValidationResult::ProcessAndKeep(topic),
        Some(VoteOffer::Repeated) | Some(VoteOffer::Conflicting) | None => {
            ValidationResult::Discard
        }
    }
}

/// Two votes one validator signed in one round, naming different blocks.
pub type VoteEvidence<Hash, AccountId> = (
    CommitVoteMessage<Hash, AccountId>,
    CommitVoteMessage<Hash, AccountId>,
);

/// A thread-safe, in-memory pool storing Commit Engine votes.
pub struct CommitVotePool<Hash, AccountId> {
    votes: RwLock<VoteIndex<Hash, AccountId>>,
    participation: RwLock<HashMap<u32, HashSet<AccountId>>>,
    by_voter: RwLock<HashMap<(u32, AccountId), CommitVoteMessage<Hash, AccountId>>>,
    equivocators: RwLock<HashSet<(u32, AccountId)>>,
    evidence: RwLock<Vec<VoteEvidence<Hash, AccountId>>>,
    timeouts: RwLock<TimeoutIndex<Hash, AccountId>>,
}

/// Votes held for one round and one candidate block.
type VoteIndex<Hash, AccountId> = HashMap<(u32, Hash), Vec<CommitVoteMessage<Hash, AccountId>>>;

/// Round timeout statements held for one round and one height, by signer.
type TimeoutIndex<Hash, AccountId> =
    HashMap<(u32, u32), HashMap<AccountId, RoundTimeoutMessage<Hash, AccountId>>>;

impl<
        Hash: std::cmp::Eq + std::hash::Hash + Clone,
        AccountId: std::cmp::Eq + std::hash::Hash + Clone,
    > CommitVotePool<Hash, AccountId>
{
    /// Creates a new Commit Engine Vote Pool.
    pub fn new() -> Arc<Self> {
        Arc::new(Self {
            votes: RwLock::new(HashMap::new()),
            participation: RwLock::new(HashMap::new()),
            by_voter: RwLock::new(HashMap::new()),
            equivocators: RwLock::new(HashSet::new()),
            evidence: RwLock::new(Vec::new()),
            timeouts: RwLock::new(HashMap::new()),
        })
    }

    /// Offer one vote to the pool.
    ///
    /// One validator holds one vote per round. A repeat of the held vote is
    /// refused. A different vote in the same round is equivocation. The pool
    /// keeps both votes as evidence and stops counting that validator in that
    /// round.
    pub fn offer_vote(&self, vote: CommitVoteMessage<Hash, AccountId>) -> VoteOffer {
        let key = (vote.round_number, vote.validator_account_id.clone());
        let mut by_voter = self.by_voter.write();
        if let Some(held) = by_voter.get(&key) {
            if held.block_number == vote.block_number && held.block_hash == vote.block_hash {
                return VoteOffer::Repeated;
            }
            let pair = (held.clone(), vote);
            drop(by_voter);
            self.equivocators.write().insert(key);
            let mut evidence = self.evidence.write();
            if evidence.len() < MAX_HELD_EVIDENCE {
                evidence.push(pair);
            }
            return VoteOffer::Conflicting;
        }
        by_voter.insert(key, vote.clone());
        drop(by_voter);

        self.participation
            .write()
            .entry(vote.round_number)
            .or_default()
            .insert(vote.validator_account_id.clone());
        self.votes
            .write()
            .entry((vote.round_number, vote.block_hash.clone()))
            .or_default()
            .push(vote);
        VoteOffer::Inserted
    }

    /// Inserts a vote into the pool.
    ///
    /// The answer reads true where the pool took the vote.
    pub fn insert_vote(&self, vote: CommitVoteMessage<Hash, AccountId>) -> bool {
        matches!(self.offer_vote(vote), VoteOffer::Inserted)
    }

    /// The vote one validator cast in one round, as the pool holds it.
    pub fn vote_of(
        &self,
        round: u32,
        validator: &AccountId,
    ) -> Option<CommitVoteMessage<Hash, AccountId>> {
        self.by_voter
            .read()
            .get(&(round, validator.clone()))
            .cloned()
    }

    /// Report whether one validator equivocated in one round.
    pub fn equivocated(&self, round: u32, validator: &AccountId) -> bool {
        self.equivocators
            .read()
            .contains(&(round, validator.clone()))
    }

    /// Take every evidence pair the pool holds.
    pub fn take_evidence(&self) -> Vec<VoteEvidence<Hash, AccountId>> {
        std::mem::take(&mut *self.evidence.write())
    }

    /// Offer one round timeout statement.
    ///
    /// The pool refuses a statement whose declared vote contradicts the vote
    /// it holds from the same signer in the same round at the same height, so
    /// a false declaration never counts toward a certificate.
    pub fn offer_timeout(&self, statement: RoundTimeoutMessage<Hash, AccountId>) -> bool {
        let key = (
            statement.round_number,
            statement.validator_account_id.clone(),
        );
        if self.equivocators.read().contains(&key) {
            return false;
        }
        if let Some(held) = self.by_voter.read().get(&key) {
            // A vote at the same height in the same round is the lock as of
            // that round, so the statement must name it.
            let declared_matches = held.block_number != statement.block_number
                || statement.voted.as_ref() == Some(&held.block_hash);
            if !declared_matches {
                return false;
            }
        }
        let mut timeouts = self.timeouts.write();
        let held = timeouts
            .entry((statement.round_number, statement.block_number))
            .or_default();
        if held.contains_key(&statement.validator_account_id) {
            return false;
        }
        held.insert(statement.validator_account_id.clone(), statement);
        true
    }

    /// The round timeout statements for one round at one height.
    pub fn timeouts_for(
        &self,
        round: u32,
        height: u32,
    ) -> Vec<RoundTimeoutMessage<Hash, AccountId>> {
        self.timeouts
            .read()
            .get(&(round, height))
            .map(|held| held.values().cloned().collect())
            .unwrap_or_default()
    }

    /// Gets votes for a specific round and block hash.
    ///
    /// A validator the pool holds equivocation evidence against in that round
    /// counts for nothing.
    pub fn get_votes(&self, round: u32, block_hash: &Hash) -> Vec<CommitVoteMessage<Hash, AccountId>> {
        let equivocators = self.equivocators.read();
        let votes = self.votes.read();
        let mut seen: HashSet<AccountId> = HashSet::new();
        votes
            .get(&(round, block_hash.clone()))
            .map(|held| {
                held.iter()
                    .filter(|vote| {
                        !equivocators.contains(&(round, vote.validator_account_id.clone()))
                            && seen.insert(vote.validator_account_id.clone())
                    })
                    .cloned()
                    .collect()
            })
            .unwrap_or_default()
    }

    /// Gets all candidate blocks (block hashes) for a specific round.
    pub fn get_candidate_blocks(&self, round: u32) -> Vec<Hash> {
        let votes = self.votes.read();
        votes
            .keys()
            .filter(|(r, _)| *r == round)
            .map(|(_, hash)| hash.clone())
            .collect()
    }

    /// Prunes the records of rounds older than the given round.
    ///
    /// The argument is a round number. A block number belongs in
    /// [`Self::prune_by_finalized_block`].
    pub fn prune_older_rounds(&self, oldest_kept_round: u32) {
        self.votes
            .write()
            .retain(|&(round, _), _| round >= oldest_kept_round);
        self.participation
            .write()
            .retain(|&round, _| round >= oldest_kept_round);
        self.by_voter
            .write()
            .retain(|(round, _), _| *round >= oldest_kept_round);
        self.equivocators
            .write()
            .retain(|(round, _)| *round >= oldest_kept_round);
        self.timeouts
            .write()
            .retain(|(round, _), _| *round >= oldest_kept_round);
    }

    /// Prunes votes for rounds older than (current_round - retention_rounds).
    ///
    /// This implements round-based pruning to prevent unbounded memory growth.
    /// Removes votes, the one-vote-per-round record and the timeout statements
    /// for old rounds.
    pub fn prune_by_round_age(&self, current_round: u32, retention_rounds: u32) -> usize {
        let cutoff_round = current_round.saturating_sub(retention_rounds);
        let initial_count = self.votes.read().len();
        self.prune_older_rounds(cutoff_round);
        initial_count - self.votes.read().len()
    }

    /// Prunes votes for blocks older than the finalized block number.
    ///
    /// The one-vote-per-round record stays until the round leaves the
    /// retention window, so a second vote in a round the pool pruned here is
    /// still refused.
    pub fn prune_by_finalized_block(&self, finalized_block_number: u32) -> usize {
        let mut votes = self.votes.write();
        let initial_count = votes.len();

        // Votes for the finalized checkpoint itself stay, so the aggregator can
        // still act on them during this pruning cycle.
        votes.retain(|_, vote_list| {
            vote_list.retain(|vote| vote.block_number >= finalized_block_number);
            !vote_list.is_empty()
        });
        self.timeouts
            .write()
            .retain(|(_, height), _| *height >= finalized_block_number);

        initial_count - votes.len()
    }

    /// Enforces maximum pool size by pruning oldest votes first.
    pub fn enforce_max_size(&self, max_size: usize) -> usize {
        let mut votes = self.votes.write();

        if votes.len() <= max_size {
            return 0;
        }

        let mut entries: Vec<_> = votes
            .iter()
            .map(|((round, hash), _)| (*round, hash.clone()))
            .collect();
        entries.sort_by_key(|(round, _)| *round);
        let to_remove = votes.len() - max_size;
        for (round, hash) in entries.iter().take(to_remove) {
            votes.remove(&(*round, hash.clone()));
        }

        to_remove
    }

    /// Gets the current size of the vote pool (number of vote entries).
    pub fn size(&self) -> usize {
        self.votes.read().len()
    }

    /// Gets the total number of votes across all entries.
    pub fn total_votes(&self) -> usize {
        self.votes.read().values().map(|v| v.len()).sum()
    }

    /// Clears all votes and participation tracking (used on validator set changes).
    pub fn clear(&self) {
        self.votes.write().clear();
        self.participation.write().clear();
        self.by_voter.write().clear();
        self.equivocators.write().clear();
        self.timeouts.write().clear();
    }
}

/// Check the length of one commit vote message before any decoding.
///
/// The message crosses two bounds. The propagation layer bound covers every
/// message on the path. The commit vote bound covers the one vote or round
/// timeout statement the message carries. A message longer than either bound
/// is refused on the length alone.
pub fn admit_vote_message(bytes: &[u8]) -> Result<u64, crate::engines::EngineError> {
    // A commitment carries the votes of a whole round, so it crosses the
    // bound of a submission rather than the bound of one vote.
    if bytes.first() == Some(&COMMITMENT_MESSAGE_INDEX) {
        let admitted = crate::engines::bounds::admit(
            crate::engines::bounds::MessagePath::CommitSubmission,
            bytes.len(),
        )?;
        return Ok(admitted.cost);
    }
    let gossip_admitted = crate::engines::bounds::admit(
        crate::engines::bounds::MessagePath::GossipMessage,
        bytes.len(),
    )?;
    let vote_admitted =
        crate::engines::bounds::admit(crate::engines::bounds::MessagePath::CommitVote, bytes.len())?;
    Ok(gossip_admitted.cost.saturating_add(vote_admitted.cost))
}

/// Report whether a vote of one epoch is still current.
///
/// A vote belongs to a height that has yet to commit, and the validator set
/// that holds that height stays valid for it until it commits. The vote
/// therefore stays current from the epoch of the committed head up to one
/// epoch past the epoch the node runs now, whatever epoch the wall clock has
/// reached in between.
pub fn epoch_is_current(vote_epoch: u32, committed_epoch: u32, current_epoch: u32) -> bool {
    vote_epoch >= committed_epoch.min(current_epoch)
        && vote_epoch <= current_epoch.saturating_add(1)
}

/// The most evidence pairs the pool holds before the aggregator reports them.
pub const MAX_HELD_EVIDENCE: usize = 1024;

/// The refusal reasons that hold a message for a later try.
///
/// Each one says the node lacks something it needs to decide: the block a
/// vote names, or an answer from the runtime. Neither says anything against
/// the message itself, so the message waits for the next block import.
pub const HOLD_REASONS: [&str; 2] = ["target_not_imported", "runtime_api_error"];

/// The most messages the gossip validator holds for a later try.
pub const MAX_HELD_MESSAGES: usize = 1024;

/// Messages held until the node can decide on them, oldest first.
#[derive(Debug, Default)]
pub struct HeldMessages {
    queue: std::collections::VecDeque<Vec<u8>>,
}

impl HeldMessages {
    /// An empty hold.
    pub fn new() -> Self {
        Self::default()
    }

    /// Hold one message and report whether it was new to the hold.
    ///
    /// A message already held stays once. At capacity the oldest message
    /// leaves first, so the hold stays inside a stated ceiling.
    pub fn hold(&mut self, bytes: Vec<u8>) -> bool {
        if self.queue.iter().any(|held| *held == bytes) {
            return false;
        }
        if self.queue.len() >= MAX_HELD_MESSAGES {
            self.queue.pop_front();
        }
        self.queue.push_back(bytes);
        true
    }

    /// Take every held message, oldest first, and leave the hold empty.
    pub fn take_all(&mut self) -> Vec<Vec<u8>> {
        self.queue.drain(..).collect()
    }

    /// The number of messages held.
    pub fn len(&self) -> usize {
        self.queue.len()
    }

    /// Report whether the hold is empty.
    pub fn is_empty(&self) -> bool {
        self.queue.is_empty()
    }
}

/// One commitment a peer sent that checked out.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HeardCommitment<Hash> {
    /// The height of the committed block.
    pub block_number: u32,
    /// The hash of the committed block.
    pub block_hash: Hash,
    /// The encoded justification, as the node stores it with the block.
    pub justification: Vec<u8>,
}

/// Keep the newer of two commitments.
///
/// A commitment at a height the held one already reaches changes nothing.
pub fn newer_commitment<Hash>(
    held: Option<HeardCommitment<Hash>>,
    heard: HeardCommitment<Hash>,
) -> (Option<HeardCommitment<Hash>>, bool) {
    match held {
        Some(known) if known.block_number >= heard.block_number => (Some(known), false),
        _ => (Some(heard), true),
    }
}

/// Validator for Commit Engine gossip messages.
/// Filters, validates, and manages routing of commit protocol messages across peers.
pub struct CommitGossipValidator<B: BlockT, C, AccountId> {
    pool: Arc<CommitVotePool<B::Hash, AccountId>>,
    /// The messages this node has already seen.
    ///
    /// The set carries a capacity limit with least recently used eviction,
    /// so node memory stays inside a stated ceiling whatever the peers send.
    known_messages: RwLock<MessageSet<B::Hash>>,
    /// Messages the node could not decide on yet, tried again on import.
    held: RwLock<HeldMessages>,
    /// The committed head and the current round, which decide what the
    /// gossip store keeps and repeats.
    window: RwLock<(u32, u32)>,
    /// The newest commitment a peer sent that checked out, waiting for the
    /// node to commit the block it names.
    heard_commitment: RwLock<Option<HeardCommitment<B::Hash>>>,
    client: Arc<C>,
    metrics: Option<Arc<CommitMetrics>>,
}

impl<B, C, AccountId> CommitGossipValidator<B, C, AccountId>
where
    B: BlockT,
    AccountId: std::cmp::Eq + std::hash::Hash + Clone + Encode + Decode + std::fmt::Debug,
    C: ProvideRuntimeApi<B> + HeaderBackend<B> + Send + Sync + 'static,
    C::Api: RuntimeDcfApi<B, AccountId, u128, NumberFor<B>>
        + RuntimeCommitApi<B, NumberFor<B>, AccountId, B::Hash>,
{
    /// Creates a new Commit Engine Gossip Validator.
    pub fn new(pool: Arc<CommitVotePool<B::Hash, AccountId>>, client: Arc<C>) -> Self {
        Self {
            pool,
            known_messages: RwLock::new(MessageSet::new()),
            held: RwLock::new(HeldMessages::new()),
            window: RwLock::new((0, 0)),
            heard_commitment: RwLock::new(None),
            client,
            metrics: None,
        }
    }

    /// Record the committed head and the current round.
    ///
    /// The node calls this after each import and each commitment. The gossip
    /// store then drops what fell below the window and repeats only the
    /// current round.
    pub fn set_window(&self, committed: u32, round: u32) {
        *self.window.write() = (committed, round);
    }

    /// The committed head and the current round the store reads.
    pub fn window(&self) -> (u32, u32) {
        *self.window.read()
    }

    /// Take the newest commitment a peer sent, where it names a block above
    /// the committed head.
    pub fn take_commitment(&self) -> Option<HeardCommitment<B::Hash>> {
        let committed = self.window().0;
        self.heard_commitment
            .write()
            .take()
            .filter(|heard| heard.block_number > committed)
    }

    /// The number of messages held for a later try.
    pub fn held_count(&self) -> usize {
        self.held.read().len()
    }

    /// The epoch range a vote must fall in: the epoch of the committed head
    /// and the epoch at the best block.
    ///
    /// A runtime API instance answers for one block only, so each block gets
    /// its own instance. Where the committed head is the best block, as at
    /// genesis, one answer serves both. Where the committed head cannot answer,
    /// the range falls back to the epoch at the best block, the narrower rule.
    fn epoch_window(&self, best_hash: B::Hash) -> Result<(u32, u32), String> {
        let current =
            <C::Api as RuntimeCommitApi<B, NumberFor<B>, AccountId, B::Hash>>::get_current_epoch(
                &self.client.runtime_api(),
                best_hash,
            )
            .map_err(|reason| format!("the epoch at the best block: {:?}", reason))?;
        let finalized_hash = self.client.info().finalized_hash;
        if finalized_hash == best_hash {
            return Ok((current, current));
        }
        let committed =
            match <C::Api as RuntimeCommitApi<B, NumberFor<B>, AccountId, B::Hash>>::get_current_epoch(
                &self.client.runtime_api(),
                finalized_hash,
            ) {
                Ok(epoch) => epoch,
                Err(reason) => {
                    debug!(
                    "Commit Engine Gossip: the epoch at the committed head is unavailable ({:?}); the epoch at the best block decides",
                    reason
                );
                    current
                }
            };
        Ok((committed, current))
    }

    /// Sets the metrics for this validator
    pub fn with_metrics(mut self, metrics: Arc<CommitMetrics>) -> Self {
        self.metrics = Some(metrics);
        self
    }

    fn reject(&self, reason: &'static str) -> &'static str {
        if let Some(ref metrics) = self.metrics {
            metrics.record_vote_rejection(reason);
        }
        reason
    }

    /// Check that one signer belongs to the active set in the stated epoch and
    /// validator set.
    fn check_membership(
        &self,
        epoch_id: u32,
        validator_set_id: u32,
        validator: &AccountId,
    ) -> Result<(), &'static str> {
        let api = self.client.runtime_api();
        let best_hash = self.client.info().best_hash;

        match api.get_active_validators(best_hash) {
            Ok(active_validators) => {
                if !active_validators.contains(validator) {
                    warn!(
                        "Commit Engine Gossip: message from inactive validator {:?}",
                        validator
                    );
                    return Err(self.reject("inactive_validator"));
                }
            }
            Err(e) => {
                warn!(
                    "Commit Engine Gossip: Failed to fetch active validators: {:?}",
                    e
                );
                return Err(self.reject("runtime_api_error"));
            }
        }

        // A vote stays current from the epoch of the committed head onward,
        // so a stall that crosses an epoch boundary keeps its votes.
        match self.epoch_window(best_hash) {
            Ok((committed_epoch, current_epoch)) => {
                if !epoch_is_current(epoch_id, committed_epoch, current_epoch) {
                    debug!(
                        "Commit Engine Gossip: epoch {} sits outside {} to {}",
                        epoch_id,
                        committed_epoch,
                        current_epoch.saturating_add(1)
                    );
                    return Err(self.reject("epoch_mismatch"));
                }
            }
            Err(reason) => {
                warn!(
                    "Commit Engine Gossip: the epoch check could not run: {}. The message is held for the next import.",
                    reason
                );
                return Err(self.reject("runtime_api_error"));
            }
        }

        match api.get_validator_set_id(best_hash) {
            Ok(current_validator_set_id) => {
                if validator_set_id != current_validator_set_id {
                    let is_grace_period =
                        if validator_set_id == current_validator_set_id.saturating_sub(1) {
                            match api.get_validator_set_id_changed_at(best_hash) {
                                Ok(Some(changed_at)) => {
                                    let current_block = self.client.info().best_number;
                                    current_block <= changed_at + 1u32.into()
                                }
                                _ => false,
                            }
                        } else {
                            false
                        };
                    if !is_grace_period {
                        warn!(
                            "Commit Engine Gossip: validator set mismatch. Expected {}, got {} from validator {:?}",
                            current_validator_set_id, validator_set_id, validator
                        );
                        return Err(self.reject("validator_set_mismatch"));
                    }
                    debug!(
                        "Commit Engine Gossip: accepted previous validator set {} during grace period",
                        validator_set_id
                    );
                }
            }
            Err(reason) => {
                warn!(
                    "Commit Engine Gossip: the validator set check could not run: {:?}. The message is held for the next import.",
                    reason
                );
                return Err(self.reject("runtime_api_error"));
            }
        }
        Ok(())
    }

    /// Check that the node holds the block one vote names.
    ///
    /// A vote can arrive before its block. Such a vote is held and tried again
    /// once the block imports. A vote for an unknown block at or below the
    /// committed head names a fork the chain left behind, and is refused.
    fn check_target(&self, height: u32, block: B::Hash) -> Result<(), &'static str> {
        use sp_runtime::SaturatedConversion;
        match self.client.header(block) {
            Ok(Some(_)) => Ok(()),
            Ok(None) => {
                let committed: u32 = self.client.info().finalized_number.saturated_into();
                if height <= committed {
                    Err(self.reject("stale_target"))
                } else {
                    Err(self.reject("target_not_imported"))
                }
            }
            Err(reason) => {
                warn!(
                    "Commit Engine Gossip: the block a vote names could not be read: {:?}. The vote is held for the next import.",
                    reason
                );
                Err(self.reject("target_not_imported"))
            }
        }
    }

    /// Internal validation core.
    fn validate_core(
        &self,
        message_data: &[u8],
    ) -> Result<CommitMessage<B::Hash, AccountId>, &'static str> {
        // The size bounds of the propagation path and the vote path run before
        // the decoding, so an oversized message costs two length comparisons.
        let _admitted_cost = match admit_vote_message(message_data) {
            Ok(cost) => cost,
            Err(reason) => {
                warn!("Commit Engine Gossip: {}", reason);
                return Err(self.reject("above_bound"));
            }
        };

        let message =
            CommitMessage::<B::Hash, AccountId>::decode(&mut &message_data[..]).map_err(|_| {
                warn!("Commit Engine Gossip: Failed to decode incoming commit protocol message");
                self.reject("invalid_encoding")
            })?;

        match &message {
            CommitMessage::Vote(vote) => {
                let mut encoded_payload = Vec::new();
                vote.epoch_id.encode_to(&mut encoded_payload);
                vote.validator_set_id.encode_to(&mut encoded_payload);
                vote.round_number.encode_to(&mut encoded_payload);
                vote.block_number.encode_to(&mut encoded_payload);
                vote.block_hash.encode_to(&mut encoded_payload);
                vote.validator_account_id.encode_to(&mut encoded_payload);
                if !signer_matches(&vote.validator_account_id, &vote.validator_public_key)
                    || !sp_io::crypto::ed25519_verify(
                        &vote.signature,
                        &encoded_payload,
                        &vote.validator_public_key,
                    )
                {
                    warn!(
                        "Commit Engine Gossip: Invalid signature on vote from {:?}",
                        vote.validator_account_id
                    );
                    return Err(self.reject("invalid_signature"));
                }
                self.check_membership(
                    vote.epoch_id,
                    vote.validator_set_id,
                    &vote.validator_account_id,
                )?;
                self.check_target(vote.block_number, vote.block_hash)?;
            }
            CommitMessage::Commitment(commitment) => {
                use sp_runtime::traits::Header as _;
                use sp_runtime::SaturatedConversion;
                let committed: u32 = self.client.info().finalized_number.saturated_into();
                if commitment.block_number <= committed {
                    return Err(self.reject("stale_commitment"));
                }
                // The signatures and the weight are checked once the block is
                // known, against the state of the node.
                match self.client.header(commitment.justification.block_hash) {
                    Ok(Some(header)) => {
                        let height: u32 = (*header.number()).saturated_into();
                        if height != commitment.block_number {
                            return Err(self.reject("commitment_mismatch"));
                        }
                    }
                    Ok(None) | Err(_) => return Err(self.reject("target_not_imported")),
                }
            }
            CommitMessage::RoundTimeout(statement) => {
                if !signer_matches(
                    &statement.validator_account_id,
                    &statement.validator_public_key,
                ) || !sp_io::crypto::ed25519_verify(
                    &statement.signature,
                    &statement.payload(),
                    &statement.validator_public_key,
                ) {
                    warn!(
                        "Commit Engine Gossip: Invalid signature on round timeout from {:?}",
                        statement.validator_account_id
                    );
                    return Err(self.reject("invalid_signature"));
                }
                self.check_membership(
                    statement.epoch_id,
                    statement.validator_set_id,
                    &statement.validator_account_id,
                )?;
            }
        }
        Ok(message)
    }
}

/// Report whether a signer key belongs to the account it names.
///
/// A Cerulea validator account is the thirty two bytes of its seal key. A
/// message naming one account and carrying the key of another is refused, so
/// one validator never signs in the name of another.
pub fn signer_matches<AccountId: Encode>(account: &AccountId, key: &ed25519::Public) -> bool {
    account.encode() == key.0.to_vec()
}

impl<B, C, AccountId> sc_network_gossip::Validator<B> for CommitGossipValidator<B, C, AccountId>
where
    B: BlockT + sp_runtime::traits::Block,
    AccountId: std::cmp::Eq
        + std::hash::Hash
        + Clone
        + Encode
        + Decode
        + Send
        + Sync
        + std::fmt::Debug
        + 'static,
    C: ProvideRuntimeApi<B> + HeaderBackend<B> + Send + Sync + 'static,
    C::Api: RuntimeDcfApi<B, AccountId, u128, NumberFor<B>>
        + RuntimeCommitApi<B, NumberFor<B>, AccountId, B::Hash>,
{
    fn validate(
        &self,
        _context: &mut dyn ValidatorContext<B>,
        _sender: &PeerId,
        data: &[u8],
    ) -> ValidationResult<B::Hash> {
        let msg_hash_b = message_hash::<B>(data);
        {
            let mut known = self.known_messages.write();
            if known.holds(&msg_hash_b) {
                known.record(msg_hash_b);
                return ValidationResult::ProcessAndDiscard(msg_hash_b);
            }
        }
        // A held message waits for the next import, and costs the peer nothing.
        self.admit(data, msg_hash_b)
            .unwrap_or(ValidationResult::Discard)
    }

    /// A message leaves the gossip store once it falls below the committed
    /// head or out of the round window, so the store stays small however long
    /// the chain runs.
    fn message_expired<'a>(&'a self) -> Box<dyn FnMut(B::Hash, &[u8]) -> bool + 'a> {
        let (committed, round) = self.window();
        Box::new(move |_hash, data| {
            message_expired_bytes::<B::Hash, AccountId>(data, committed, round)
        })
    }

    /// A peer receives every message it lacks. A message a peer already holds
    /// goes out again only while it belongs to the current or the previous
    /// round, so the periodic repeat of the gossip engine never resends the
    /// whole store.
    fn message_allowed<'a>(
        &'a self,
    ) -> Box<dyn FnMut(&PeerId, MessageIntent, &B::Hash, &[u8]) -> bool + 'a> {
        let (committed, round) = self.window();
        Box::new(move |_who, intent, _hash, data| {
            message_allowed_bytes::<B::Hash, AccountId>(intent, data, committed, round)
        })
    }
}

/// The identifier the validator keeps for one message: the hash of its bytes.
fn message_hash<B: BlockT>(data: &[u8]) -> B::Hash {
    let hash = sp_core::hashing::blake2_256(data);
    B::Hash::decode(&mut &hash[..]).unwrap_or_default()
}

impl<B, C, AccountId> CommitGossipValidator<B, C, AccountId>
where
    B: BlockT + sp_runtime::traits::Block,
    AccountId: std::cmp::Eq
        + std::hash::Hash
        + Clone
        + Encode
        + Decode
        + Send
        + Sync
        + std::fmt::Debug
        + 'static,
    C: ProvideRuntimeApi<B> + HeaderBackend<B> + Send + Sync + 'static,
    C::Api: RuntimeDcfApi<B, AccountId, u128, NumberFor<B>>
        + RuntimeCommitApi<B, NumberFor<B>, AccountId, B::Hash>,
{
    /// Try every held message again.
    ///
    /// The node calls this after each block import. A vote that arrived before
    /// its block, or while the runtime could not answer, then counts once the
    /// node can decide on it. A message that still waits stays held. The answer
    /// is the number of messages decided.
    pub fn retry_held(&self) -> usize {
        let waiting = self.held.write().take_all();
        let mut decided = 0;
        for bytes in waiting {
            let hash = message_hash::<B>(&bytes);
            if self.known_messages.read().holds(&hash) {
                continue;
            }
            if self.admit(&bytes, hash).is_some() {
                decided += 1;
            }
        }
        decided
    }

    /// Check one message and hand it to the pool.
    ///
    /// The answer is the gossip verdict, or nothing where the message is held
    /// for a later try.
    fn admit(&self, data: &[u8], msg_hash_b: B::Hash) -> Option<ValidationResult<B::Hash>> {
        let checked = self.validate_core(data);
        if let Err(reason) = checked {
            if HOLD_REASONS.contains(&reason) {
                if self.held.write().hold(data.to_vec()) {
                    debug!(
                        "Commit Engine Gossip Validator: message held for the next import, reason: {}",
                        reason
                    );
                }
                return None;
            }
        }
        self.known_messages.write().record(msg_hash_b);
        Some(match checked {
            Ok(CommitMessage::Vote(msg)) => {
                if let Some(ref metrics) = self.metrics {
                    metrics.record_vote_received(msg.round_number);
                }
                let offer = self.pool.offer_vote(msg.clone());
                match offer {
                    VoteOffer::Inserted => {
                        info!(
                            "Commit Engine Gossip Validator: Accepted vote for block #{} ({:?}) from validator {:?} (round: {})",
                            msg.block_number, msg.block_hash, msg.validator_account_id, msg.round_number
                        );
                    }
                    VoteOffer::Repeated => {
                        debug!(
                            "Commit Engine Gossip Validator: Repeated vote from validator {:?} in round {} refused",
                            msg.validator_account_id, msg.round_number
                        );
                        self.reject("repeated_vote");
                    }
                    VoteOffer::Conflicting => {
                        warn!(
                            "Commit Engine Gossip Validator: validator {:?} signed two votes in round {}. The second vote is refused and the pair is kept as equivocation evidence.",
                            msg.validator_account_id, msg.round_number
                        );
                        if let Some(ref metrics) = self.metrics {
                            metrics.record_double_vote_detection();
                        }
                        self.reject("double_vote");
                    }
                }
                vote_verdict(Some(offer), msg_hash_b)
            }
            Ok(CommitMessage::RoundTimeout(statement)) => {
                if self.pool.offer_timeout(statement) {
                    ValidationResult::ProcessAndKeep(msg_hash_b)
                } else {
                    self.reject("round_timeout_refused");
                    ValidationResult::Discard
                }
            }
            Ok(CommitMessage::Commitment(commitment)) => {
                // The same check the node runs on any justification: every
                // signature, every signer in the active set, and the weight
                // above the threshold.
                let checker = crate::justification_builder::JustificationBuilder::new(
                    self.client.clone(),
                    self.pool.clone(),
                );
                match checker.verify_justification(&commitment.justification) {
                    Ok(()) => {
                        let heard = HeardCommitment {
                            block_number: commitment.block_number,
                            block_hash: commitment.justification.block_hash,
                            justification: commitment.justification.encode(),
                        };
                        let number = heard.block_number;
                        let mut held = self.heard_commitment.write();
                        let (kept, newer) = newer_commitment(held.take(), heard);
                        *held = kept;
                        if newer {
                            info!(
                                "Commit Engine Gossip Validator: a peer sent the commitment of block #{}",
                                number
                            );
                        }
                        ValidationResult::ProcessAndKeep(msg_hash_b)
                    }
                    Err(reason) => {
                        warn!(
                            "Commit Engine Gossip Validator: a commitment for block #{} failed its check: {}",
                            commitment.block_number, reason
                        );
                        self.reject("invalid_commitment");
                        ValidationResult::Discard
                    }
                }
            }
            Err(reason) => {
                // A stale or out of range vote is ordinary during a stall, so
                // the refusal stays at debug level and costs the peer nothing.
                debug!(
                    "Commit Engine Gossip Validator: message refused, reason: {}",
                    reason
                );
                vote_verdict(None, msg_hash_b)
            }
        })
    }
}

#[cfg(test)]
#[path = "commit_gossip_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "commit_gossip_validator_tests.rs"]
mod validator_tests;
