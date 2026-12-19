use super::*;
use sp_core::{Pair, H256};

type Pool = CommitVotePool<H256, [u8; 32]>;

fn vote(signer: u8, round: u32, height: u32, block: u8) -> CommitVoteMessage<H256, [u8; 32]> {
    CommitVoteMessage {
        epoch_id: 1,
        validator_set_id: 0,
        round_number: round,
        block_number: height,
        block_hash: H256::repeat_byte(block),
        validator_account_id: [signer; 32],
        validator_public_key: ed25519::Public::from_raw([signer; 32]),
        signature: ed25519::Signature::from_raw([0u8; 64]),
    }
}

fn timeout(
    signer: u8,
    round: u32,
    height: u32,
    voted: Option<u8>,
) -> RoundTimeoutMessage<H256, [u8; 32]> {
    RoundTimeoutMessage {
        epoch_id: 1,
        validator_set_id: 0,
        round_number: round,
        block_number: height,
        voted: voted.map(H256::repeat_byte),
        validator_account_id: [signer; 32],
        validator_public_key: ed25519::Public::from_raw([signer; 32]),
        signature: ed25519::Signature::from_raw([0u8; 64]),
    }
}

/// The gossip store keeps live messages and repeats only the current round.
///
/// The engine repeats its store to every peer three times every two
/// seconds. A store that kept and repeated every message since genesis
/// grew the traffic of each node without end. The store now drops what
/// fell below the committed head or out of the round window, and repeats
/// the current and the previous round alone.
#[test]
fn the_gossip_store_keeps_live_messages_and_repeats_the_current_round() {
    type Message = CommitMessage<H256, [u8; 32]>;
    let committed = 930;
    let round = 120;
    let fresh: Message = CommitMessage::Vote(vote(1, 120, 940, 7));
    let last_round: Message = CommitMessage::Vote(vote(1, 119, 940, 7));
    let older: Message = CommitMessage::Vote(vote(1, 100, 940, 7));
    let ancient: Message = CommitMessage::Vote(vote(1, 40, 940, 7));
    let committed_height: Message = CommitMessage::Vote(vote(1, 120, 930, 7));
    let statement: Message = CommitMessage::RoundTimeout(timeout(2, 119, 940, Some(7)));

    assert!(message_live(&fresh, committed, round));
    assert!(message_live(&older, committed, round));
    assert!(!message_live(&ancient, committed, round));
    assert!(!message_live(&committed_height, committed, round));
    assert!(message_live(&statement, committed, round));

    assert!(message_repeated(&fresh, committed, round));
    assert!(message_repeated(&last_round, committed, round));
    assert!(message_repeated(&statement, committed, round));
    assert!(!message_repeated(&older, committed, round));
    assert!(!message_repeated(&committed_height, committed, round));

    // The byte forms the gossip engine hands the validator.
    let bytes = fresh.encode();
    assert!(!message_expired_bytes::<H256, [u8; 32]>(
        &bytes, committed, round
    ));
    assert!(message_expired_bytes::<H256, [u8; 32]>(
        &ancient.encode(),
        committed,
        round
    ));
    assert!(message_expired_bytes::<H256, [u8; 32]>(
        &[9, 9, 9],
        committed,
        round
    ));
    assert!(message_allowed_bytes::<H256, [u8; 32]>(
        MessageIntent::Broadcast,
        &older.encode(),
        committed,
        round
    ));
    assert!(!message_allowed_bytes::<H256, [u8; 32]>(
        MessageIntent::PeriodicRebroadcast,
        &older.encode(),
        committed,
        round
    ));
    assert!(message_allowed_bytes::<H256, [u8; 32]>(
        MessageIntent::PeriodicRebroadcast,
        &bytes,
        committed,
        round
    ));
}

fn commitment(height: u32, round: u32) -> CommitMessage<H256, [u8; 32]> {
    CommitMessage::Commitment(CommitmentMessage {
        block_number: height,
        justification: CommitJustification {
            round_number: round,
            block_hash: H256::repeat_byte(7),
            votes: (1..=5)
                .map(|signer| vote(signer, round, height, 7))
                .collect(),
        },
    })
}

/// The newest commitment stays in the store and goes out once.
///
/// A validator cut off while the others committed reconnects and receives
/// the newest commitment from any peer, since every peer holds it in its
/// store and sends what the newcomer lacks.
#[test]
fn the_newest_commitment_stays_for_peers_that_reconnect() {
    let message = commitment(940, 116);
    assert!(message_live(&message, 930, 120));
    assert!(message_live(&message, 940, 120));
    assert!(!message_live(&message, 950, 120));
    // Sent once to each peer and to each peer that connects.
    assert!(!message_repeated(&message, 930, 120));
    let bytes = message.encode();
    assert!(message_allowed_bytes::<H256, [u8; 32]>(
        MessageIntent::Broadcast,
        &bytes,
        930,
        120
    ));
    assert!(!message_allowed_bytes::<H256, [u8; 32]>(
        MessageIntent::PeriodicRebroadcast,
        &bytes,
        930,
        120
    ));
    // A commitment carries a whole round of votes and crosses the
    // submission bound, larger than the bound of one vote.
    assert_eq!(bytes[0], COMMITMENT_MESSAGE_INDEX);
    assert!(bytes.len() > 256);
    assert!(admit_vote_message(&bytes).is_ok());
    assert_eq!(
        CommitMessage::<H256, [u8; 32]>::decode(&mut &bytes[..]).unwrap(),
        message
    );
}

/// A committed block goes out as one commitment, once.
#[test]
fn a_committed_block_goes_out_once_as_a_commitment() {
    let CommitMessage::Commitment(inner) = commitment(940, 116) else {
        unreachable!("the helper builds a commitment");
    };
    let encoded = inner.justification.encode();
    let bytes = commitment_bytes::<H256, [u8; 32]>(940, 930, Some(&encoded))
        .expect("a new commitment goes out");
    assert_eq!(bytes, commitment(940, 116).encode());
    // Already sent.
    assert!(commitment_bytes::<H256, [u8; 32]>(940, 940, Some(&encoded)).is_none());
    // Committed from the chain record, with no justification.
    assert!(commitment_bytes::<H256, [u8; 32]>(950, 940, None).is_none());
    // A justification that fails to decode.
    assert!(commitment_bytes::<H256, [u8; 32]>(950, 940, Some(&vec![1, 2])).is_none());
}

/// The node keeps the newest commitment a peer sent.
#[test]
fn the_node_keeps_the_newest_commitment_a_peer_sent() {
    let heard = |height: u32| HeardCommitment {
        block_number: height,
        block_hash: H256::repeat_byte(height as u8),
        justification: vec![height as u8],
    };
    let (held, newer) = newer_commitment(None, heard(940));
    assert!(newer);
    let (held, newer) = newer_commitment(held, heard(930));
    assert!(!newer);
    assert_eq!(held.as_ref().map(|h| h.block_number), Some(940));
    let (held, newer) = newer_commitment(held, heard(950));
    assert!(newer);
    assert_eq!(held.map(|h| h.block_number), Some(950));
}

/// The traffic one node sends, run through the gossip engine algorithm.
///
/// The model follows the engine: a new message goes to every peer lacking
/// it, the store drops expired messages, and every 750 milliseconds the
/// store goes out again to every peer, each message passing the allowed
/// check first. One node with eight peers runs 300 commitments. Each
/// commitment takes one round, and every fifth takes two, with a round
/// timeout statement from every validator. The answer is the largest store
/// and the sends to one peer per second, for the first and the last fifty
/// commitments.
fn gossip_traffic(
    expired: impl Fn(&[u8], u32, u32) -> bool,
    allowed: impl Fn(MessageIntent, &[u8], u32, u32) -> bool,
) -> (usize, f64, f64) {
    const VALIDATORS: u8 = 9;
    const PEERS: usize = 8;
    const INTERVAL: u32 = 10;
    const COMMITMENTS: u32 = 300;
    const TICKS_PER_ROUND: u32 = 8;
    let mut store: Vec<(H256, Vec<u8>)> = Vec::new();
    let mut known: Vec<HashSet<H256>> = vec![HashSet::new(); PEERS];
    let mut sends_per_commitment: Vec<u64> = Vec::new();
    let mut largest = 0usize;
    let mut round = 0u32;
    for index in 0..COMMITMENTS {
        let committed = index * INTERVAL;
        let target = committed + INTERVAL;
        let rounds = if index % 5 == 4 { 2 } else { 1 };
        let mut sends = 0u64;
        for step in 0..rounds {
            round += 1;
            let mut fresh: Vec<Vec<u8>> = (1..=VALIDATORS)
                .map(|signer| CommitMessage::Vote(vote(signer, round, target, 7)).encode())
                .collect();
            if step > 0 {
                fresh.extend((1..=VALIDATORS).map(|signer| {
                    CommitMessage::RoundTimeout(timeout(signer, round - 1, target, Some(7)))
                        .encode()
                }));
            }
            for bytes in fresh {
                let hash = H256(sp_core::hashing::blake2_256(&bytes));
                for peer in known.iter_mut() {
                    if allowed(MessageIntent::Broadcast, &bytes, committed, round) {
                        peer.insert(hash);
                        sends += 1;
                    }
                }
                store.push((hash, bytes));
            }
            for _ in 0..TICKS_PER_ROUND {
                store.retain(|(_, bytes)| !expired(bytes, committed, round));
                let held: HashSet<H256> = store.iter().map(|(hash, _)| *hash).collect();
                for peer in known.iter_mut() {
                    peer.retain(|hash| held.contains(hash));
                    for (hash, bytes) in &store {
                        let intent = if peer.contains(hash) {
                            MessageIntent::PeriodicRebroadcast
                        } else {
                            MessageIntent::Broadcast
                        };
                        if allowed(intent, bytes, committed, round) {
                            peer.insert(*hash);
                            sends += 1;
                        }
                    }
                }
                largest = largest.max(store.len());
            }
        }
        sends_per_commitment.push(sends);
    }
    // Sends to one peer per second: each tick is 750 milliseconds.
    let rate = |slice: &[u64], rounds: f64| -> f64 {
        let total: u64 = slice.iter().sum();
        total as f64 / PEERS as f64 / (rounds * TICKS_PER_ROUND as f64 * 0.75)
    };
    let rounds_per_fifty = 60.0;
    let first = rate(&sends_per_commitment[..50], rounds_per_fifty);
    let last = rate(&sends_per_commitment[250..], rounds_per_fifty);
    (largest, first, last)
}

/// The gossip store and the send rate stay bounded over 300 commitments.
///
/// Run with the expiry and the repeat rule of the validator, the store
/// never holds more than two rounds of votes and statements, and the
/// sends to one peer per second stay the same from the first fifty
/// commitments to the last. Run with the earlier rule, which kept every
/// message and repeated all of them, both grow with the length of the
/// chain.
#[test]
fn the_gossip_store_and_the_send_rate_stay_bounded_over_three_hundred_commitments() {
    let (largest, first, last) = gossip_traffic(
        |bytes, committed, round| {
            message_expired_bytes::<H256, [u8; 32]>(bytes, committed, round)
        },
        |intent, bytes, committed, round| {
            message_allowed_bytes::<H256, [u8; 32]>(intent, bytes, committed, round)
        },
    );
    // Two rounds of nine votes and nine statements at the open height.
    assert!(largest <= 27, "the store held {largest} messages");
    // About two votes a second per peer, and no growth.
    assert!(
        last <= first * 1.05 + 0.01,
        "rate grew from {first:.2} to {last:.2}"
    );
    assert!(last < 25.0, "rate {last:.2} sends per peer per second");

    let (largest_before, first_before, last_before) =
        gossip_traffic(|_, _, _| false, |_, _, _, _| true);
    assert!(largest_before > 3_000, "{largest_before}");
    assert!(
        last_before > first_before * 4.0,
        "{first_before:.2} to {last_before:.2}"
    );
}

/// A message the node cannot decide on yet waits once, within a ceiling.
#[test]
fn held_messages_wait_once_within_a_ceiling() {
    let mut held = HeldMessages::new();
    assert!(held.hold(vec![1]));
    assert!(!held.hold(vec![1]));
    assert!(held.hold(vec![2]));
    assert_eq!(held.len(), 2);
    assert_eq!(held.take_all(), vec![vec![1], vec![2]]);
    assert!(held.is_empty());
    for index in 0..=MAX_HELD_MESSAGES {
        held.hold((index as u32).to_le_bytes().to_vec());
    }
    assert_eq!(held.len(), MAX_HELD_MESSAGES);
    // The oldest message left first.
    assert_eq!(held.take_all()[0], 1u32.to_le_bytes().to_vec());
    // Only a missing block or a missing runtime answer holds a message.
    assert!(HOLD_REASONS.contains(&"target_not_imported"));
    assert!(HOLD_REASONS.contains(&"runtime_api_error"));
    assert!(!HOLD_REASONS.contains(&"epoch_mismatch"));
    assert!(!HOLD_REASONS.contains(&"stale_target"));
}

/// A stale, repeated or conflicting vote is discarded and never kept.
///
/// The gossip engine charges a peer only for the same bytes sent twice by
/// that peer, and a discarded message changes no standing. A peer relaying
/// the votes of a stall therefore keeps its standing.
#[test]
fn refused_votes_cost_the_relaying_peer_nothing() {
    let pool = Pool::new();
    let topic = H256::repeat_byte(3);
    let first = pool.offer_vote(vote(1, 9, 1440, 7));
    assert!(matches!(
        vote_verdict(Some(first), topic),
        ValidationResult::ProcessAndKeep(kept) if kept == topic
    ));
    let repeat = pool.offer_vote(vote(1, 9, 1440, 7));
    assert_eq!(repeat, VoteOffer::Repeated);
    assert!(matches!(
        vote_verdict(Some(repeat), topic),
        ValidationResult::Discard
    ));
    let conflicting = pool.offer_vote(vote(1, 9, 1440, 8));
    assert_eq!(conflicting, VoteOffer::Conflicting);
    assert!(matches!(
        vote_verdict(Some(conflicting), topic),
        ValidationResult::Discard
    ));
    // A vote the checks refused, such as one from an epoch below the
    // committed head.
    assert!(matches!(
        vote_verdict(None, topic),
        ValidationResult::Discard
    ));
}

/// P-05. A repeated vote from one voter is refused.
#[test]
fn a_repeated_vote_is_refused() {
    let pool = Pool::new();
    assert_eq!(pool.offer_vote(vote(1, 142, 1440, 7)), VoteOffer::Inserted);
    assert_eq!(pool.offer_vote(vote(1, 142, 1440, 7)), VoteOffer::Repeated);
    assert!(!pool.insert_vote(vote(1, 142, 1440, 7)));
    assert_eq!(pool.get_votes(142, &H256::repeat_byte(7)).len(), 1);
}

/// A second vote in one round for a different block is evidence.
#[test]
fn a_conflicting_vote_is_refused_and_kept_as_evidence() {
    let pool = Pool::new();
    assert_eq!(pool.offer_vote(vote(1, 142, 1440, 7)), VoteOffer::Inserted);
    assert_eq!(pool.offer_vote(vote(2, 142, 1440, 7)), VoteOffer::Inserted);
    assert_eq!(
        pool.offer_vote(vote(1, 142, 1440, 9)),
        VoteOffer::Conflicting
    );
    assert!(pool.equivocated(142, &[1u8; 32]));

    // The aggregator never counts the equivocator in that round.
    let counted = pool.get_votes(142, &H256::repeat_byte(7));
    assert_eq!(counted.len(), 1);
    assert_eq!(counted[0].validator_account_id, [2u8; 32]);
    assert!(pool.get_votes(142, &H256::repeat_byte(9)).is_empty());

    let evidence = pool.take_evidence();
    assert_eq!(evidence.len(), 1);
    assert_eq!(evidence[0].0.block_hash, H256::repeat_byte(7));
    assert_eq!(evidence[0].1.block_hash, H256::repeat_byte(9));
    assert!(pool.take_evidence().is_empty());
}

/// Pruning finalized heights keeps the one-vote-per-round record.
#[test]
fn pruning_by_height_keeps_the_round_record() {
    let pool = Pool::new();
    pool.offer_vote(vote(1, 142, 1440, 7));
    pool.prune_by_finalized_block(1450);
    assert_eq!(pool.total_votes(), 0);
    assert_eq!(
        pool.offer_vote(vote(1, 142, 1440, 9)),
        VoteOffer::Conflicting
    );
    pool.prune_by_round_age(200, 20);
    assert_eq!(pool.offer_vote(vote(1, 142, 1440, 9)), VoteOffer::Inserted);
}

/// A timeout that contradicts the vote the pool holds is refused.
#[test]
fn a_false_declaration_never_counts() {
    let pool = Pool::new();
    pool.offer_vote(vote(1, 5, 50, 7));
    assert!(!pool.offer_timeout(timeout(1, 5, 50, Some(9))));
    assert!(!pool.offer_timeout(timeout(1, 5, 50, None)));
    assert!(pool.offer_timeout(timeout(1, 5, 50, Some(7))));
    assert!(!pool.offer_timeout(timeout(1, 5, 50, Some(7))));
    assert!(pool.offer_timeout(timeout(2, 5, 50, None)));
    assert_eq!(pool.timeouts_for(5, 50).len(), 2);
}

/// A vote for an uncommitted height stays current across epochs.
#[test]
fn a_vote_stays_current_until_its_height_commits() {
    // The committed head sits in epoch 14 and the node runs epoch 16.
    assert!(epoch_is_current(14, 14, 16));
    assert!(epoch_is_current(15, 14, 16));
    assert!(epoch_is_current(17, 14, 16));
    assert!(!epoch_is_current(13, 14, 16));
    assert!(!epoch_is_current(18, 14, 16));
    // The rule the stall met: current or next epoch alone.
    let legacy = |vote: u32, current: u32| vote == current || vote == current + 1;
    assert!(!legacy(14, 16));
}

/// A signer key must match the account it names.
#[test]
fn a_vote_signed_for_another_account_is_refused() {
    let pair = ed25519::Pair::from_seed(&[4u8; 32]);
    assert!(signer_matches(&pair.public().0, &pair.public()));
    assert!(!signer_matches(&[9u8; 32], &pair.public()));
}

/// Pruning, size limits and the pool counters.
#[test]
fn the_pool_bounds_its_memory() {
    let pool = Pool::new();
    for round in 0..5u32 {
        pool.offer_vote(vote(1, round, 10, round as u8 + 1));
    }
    pool.offer_timeout(timeout(2, 1, 10, None));
    assert_eq!(pool.size(), 5);
    assert_eq!(pool.total_votes(), 5);
    assert_eq!(pool.get_candidate_blocks(3), vec![H256::repeat_byte(4)]);
    assert!(pool.get_candidate_blocks(9).is_empty());

    // The two oldest rounds leave first.
    assert_eq!(pool.enforce_max_size(3), 2);
    assert!(pool.get_votes(0, &H256::repeat_byte(1)).is_empty());
    assert!(pool.get_votes(1, &H256::repeat_byte(2)).is_empty());
    assert_eq!(pool.enforce_max_size(3), 0);

    pool.prune_older_rounds(4);
    assert_eq!(pool.size(), 1);
    assert!(pool.timeouts_for(1, 10).is_empty());
    assert!(pool.vote_of(3, &[1u8; 32]).is_none());
    assert!(pool.vote_of(4, &[1u8; 32]).is_some());

    pool.clear();
    assert_eq!(pool.size(), 0);
    assert!(pool.vote_of(4, &[1u8; 32]).is_none());
}

/// Evidence beyond the held ceiling is dropped, and the pair counts once.
#[test]
fn the_evidence_store_holds_inside_its_ceiling() {
    let pool = Pool::new();
    for signer in 0..=MAX_HELD_EVIDENCE as u32 {
        let mut first = vote(1, 7, 70, 1);
        first.validator_account_id = signer.to_le_bytes().repeat(8).try_into().unwrap();
        let mut second = first.clone();
        second.block_hash = H256::repeat_byte(2);
        pool.offer_vote(first);
        assert_eq!(pool.offer_vote(second), VoteOffer::Conflicting);
    }
    assert_eq!(pool.take_evidence().len(), MAX_HELD_EVIDENCE);
}

/// An equivocator states nothing in the round it equivocated in.
#[test]
fn an_equivocator_states_no_timeout_in_that_round() {
    let pool = Pool::new();
    pool.offer_vote(vote(1, 5, 50, 7));
    pool.offer_vote(vote(1, 5, 50, 8));
    assert!(!pool.offer_timeout(timeout(1, 5, 50, Some(7))));
    // A statement at another height in the same round stands apart from
    // the vote, as long as the signer did not equivocate.
    pool.offer_vote(vote(2, 6, 60, 7));
    assert!(pool.offer_timeout(timeout(2, 6, 70, None)));
}

/// A message the size bounds refuse never reaches the decoder.
#[test]
fn the_vote_message_bound_runs_before_decoding() {
    assert!(admit_vote_message(&[0u8; 256]).is_ok());
    let refusal = admit_vote_message(&[0u8; 257]).expect_err("the vote bound refuses it");
    assert!(refusal.to_string().contains("Fix:"), "{}", refusal);
    assert!(admit_vote_message(&vec![0u8; 9 * 1024]).is_err());
}

/// A short hash fills its tail with zeros.
#[test]
fn a_hash_reads_as_thirty_two_bytes() {
    assert_eq!(hash_bytes(&H256::repeat_byte(5)), [5u8; 32]);
    let mut expected = [0u8; 32];
    expected[..4].copy_from_slice(&7u32.to_le_bytes());
    assert_eq!(hash_bytes(&7u32), expected);
    assert_eq!(COMMIT_PROTOCOL_NAME, "/cerulea/commit/2");
}

/// A timeout signature never passes for a vote signature.
#[test]
fn the_timeout_payload_differs_from_the_vote_payload() {
    let statement = timeout(1, 5, 50, Some(7));
    let mut vote_payload = Vec::new();
    statement.epoch_id.encode_to(&mut vote_payload);
    statement.validator_set_id.encode_to(&mut vote_payload);
    statement.round_number.encode_to(&mut vote_payload);
    statement.block_number.encode_to(&mut vote_payload);
    H256::repeat_byte(7).encode_to(&mut vote_payload);
    statement.validator_account_id.encode_to(&mut vote_payload);
    assert_ne!(statement.payload(), vote_payload);
}
