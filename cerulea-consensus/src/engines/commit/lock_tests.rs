use super::*;

const X: [u8; 32] = [1u8; 32];
const Y: [u8; 32] = [2u8; 32];

fn vote(round: u32, height: u32, hash: [u8; 32]) -> CastVote {
    CastVote {
        round,
        height,
        hash,
    }
}

fn statement(index: u8, weight: u128, voted: Option<[u8; 32]>) -> TimeoutStatement {
    TimeoutStatement {
        signer: [index; 32],
        weight,
        voted,
    }
}

fn same_hash(candidate: [u8; 32]) -> impl Fn(&CastVote) -> bool {
    move |lock: &CastVote| lock.hash == candidate
}

#[test]
fn a_second_request_in_one_round_repeats_the_first_vote() {
    let mut ledger = VoteLedger::new();
    ledger.record(vote(142, 1440, X)).unwrap();
    let choice = choose_vote(&ledger, 142, 1440, Y, same_hash(Y), |_| Some(None));
    assert_eq!(choice, VoteChoice::Repeat(vote(142, 1440, X)));
    assert_eq!(choice.target(), Some((1440, X)));
    assert_eq!(choice.as_vote(142), Some(vote(142, 1440, X)));
}

#[test]
fn the_ledger_refuses_a_conflicting_vote_in_one_round() {
    let mut ledger = VoteLedger::new();
    ledger.record(vote(3, 30, X)).unwrap();
    ledger.record(vote(3, 30, X)).unwrap();
    assert!(matches!(
        ledger.record(vote(3, 30, Y)),
        Err(LedgerError::ConflictingVote { .. })
    ));
    assert_eq!(ledger.len(), 1);
}

#[test]
fn a_locked_validator_repeats_its_block_without_a_certificate() {
    let mut ledger = VoteLedger::new();
    ledger.record(vote(4, 40, X)).unwrap();
    assert_eq!(
        choose_vote(&ledger, 5, 40, Y, same_hash(Y), |_| None),
        VoteChoice::Locked {
            height: 40,
            hash: X
        }
    );
}

#[test]
fn a_certificate_releases_the_lock() {
    let mut ledger = VoteLedger::new();
    ledger.record(vote(4, 40, X)).unwrap();
    let choice = choose_vote(&ledger, 5, 40, Y, same_hash(Y), |lock| {
        assert_eq!(*lock, vote(4, 40, X));
        Some(None)
    });
    assert_eq!(
        choice,
        VoteChoice::Released {
            height: 40,
            hash: Y
        }
    );

    // A certificate that stands behind a block moves the node there.
    let choice = choose_vote(&ledger, 5, 40, Y, same_hash(Y), |_| Some(Some([7u8; 32])));
    assert_eq!(
        choice,
        VoteChoice::Released {
            height: 40,
            hash: [7u8; 32]
        }
    );
}

#[test]
fn a_descendant_of_the_lock_needs_no_certificate() {
    let mut ledger = VoteLedger::new();
    ledger.record(vote(4, 40, X)).unwrap();
    let choice = choose_vote(&ledger, 5, 50, Y, |_| true, |_| None);
    assert_eq!(
        choice,
        VoteChoice::Fresh {
            height: 50,
            hash: Y
        }
    );
}

#[test]
fn a_block_off_the_locked_chain_holds_the_lock() {
    let mut ledger = VoteLedger::new();
    ledger.record(vote(4, 40, X)).unwrap();
    ledger.record(vote(5, 50, Y)).unwrap();
    // The candidate at fifty sits off both locked chains. The latest lock
    // holds.
    let choice = choose_vote(&ledger, 6, 50, [7u8; 32], |_| false, |_| None);
    assert_eq!(
        choice,
        VoteChoice::Locked {
            height: 50,
            hash: Y
        }
    );
}

#[test]
fn a_vote_in_an_earlier_round_than_the_lock_repeats_the_lock() {
    let mut ledger = VoteLedger::new();
    ledger.record(vote(9, 90, X)).unwrap();
    assert_eq!(
        choose_vote(&ledger, 8, 90, Y, same_hash(Y), |_| Some(None)),
        VoteChoice::Locked {
            height: 90,
            hash: X
        }
    );
}

#[test]
fn the_certificate_needs_more_than_one_third_against_the_lock() {
    // Nine validators of equal weight, a total of nine.
    let three: Vec<_> = (0..3).map(|index| statement(index, 1, Some(Y))).collect();
    assert!(!certificate_holds(X, &three, 9));
    let four: Vec<_> = (0..4).map(|index| statement(index, 1, Some(Y))).collect();
    assert!(certificate_holds(X, &four, 9));
    let four_silent: Vec<_> = (0..4).map(|index| statement(index, 1, None)).collect();
    assert!(certificate_holds(X, &four_silent, 9));
}

#[test]
fn a_release_stands_behind_the_block_with_the_most_declared_weight() {
    let mut statements: Vec<_> = (0..6).map(|index| statement(index, 1, Some(X))).collect();
    statements.extend((6..9).map(|index| statement(index, 1, Some(Y))));
    // Against Y: six of nine declared otherwise. The certificate points to X.
    assert_eq!(certificate_release(Y, &statements, 9), Some(Some(X)));
    // Against X: three of nine is one third exactly, short of the rule.
    assert_eq!(certificate_release(X, &statements, 9), None);
}

#[test]
fn a_locked_node_waits_only_while_the_certificate_is_undecided() {
    // Nine of equal weight. Six have stated for the lock: no later
    // statement can form a certificate, so the node votes at once.
    let six: Vec<_> = (0..6).map(|index| statement(index, 1, Some(X))).collect();
    assert!(!certificate_undecided(X, &six, 9));
    // Four have stated against: the certificate formed, but the five
    // unheard could still stand behind the lock and lead.
    let four: Vec<_> = (0..4).map(|index| statement(index, 1, Some(Y))).collect();
    assert!(certificate_undecided(X, &four, 9));
    // Five behind Y and three behind the lock, one unheard: Y leads for
    // good, so every node that hears the round moves to Y.
    let mut settled: Vec<_> = (0..5).map(|index| statement(index, 1, Some(Y))).collect();
    settled.extend((5..8).map(|index| statement(index, 1, Some(X))));
    assert!(!certificate_undecided(X, &settled, 9));
    assert_eq!(certificate_release(X, &settled, 9), Some(Some(Y)));
    // Four behind Y and three behind the lock, two unheard: the lead is open.
    let mut open: Vec<_> = (0..4).map(|index| statement(index, 1, Some(Y))).collect();
    open.extend((4..7).map(|index| statement(index, 1, Some(X))));
    assert!(certificate_undecided(X, &open, 9));
    // Three for the lock and two against: four unheard could tip it.
    let mut mixed: Vec<_> = (0..3).map(|index| statement(index, 1, Some(X))).collect();
    mixed.extend((3..5).map(|index| statement(index, 1, Some(Y))));
    assert!(certificate_undecided(X, &mixed, 9));
    // Nothing heard yet: the count is open.
    assert!(certificate_undecided(X, &[], 9));
}

#[test]
fn a_declaration_for_the_locked_block_counts_for_the_lock() {
    let mut statements: Vec<_> = (0..6).map(|index| statement(index, 1, Some(X))).collect();
    statements.extend((6..9).map(|index| statement(index, 1, None)));
    assert!(!certificate_holds(X, &statements, 9));
}

/// A split round converges on one block from both sides.
///
/// Three of five stand behind X and two behind Y. The certificate holds
/// against both locks and stands behind X. A node locked on X keeps X
/// although its own chain carries Y, and a node locked on Y moves to X.
#[test]
fn both_sides_of_a_split_round_reach_the_leading_block() {
    let mut statements: Vec<_> = (0..3).map(|index| statement(index, 1, Some(X))).collect();
    statements.extend((3..5).map(|index| statement(index, 1, Some(Y))));
    assert_eq!(certificate_release(X, &statements, 5), Some(Some(X)));
    assert_eq!(certificate_release(Y, &statements, 5), Some(Some(X)));

    let mut on_x = VoteLedger::new();
    on_x.record(vote(7, 1440, X)).unwrap();
    let keep = choose_vote(&on_x, 8, 1440, Y, same_hash(Y), |lock| {
        certificate_release(lock.hash, &statements, 5)
    });
    assert_eq!(keep.as_vote(8), Some(vote(8, 1440, X)));

    let mut on_y = VoteLedger::new();
    on_y.record(vote(7, 1440, Y)).unwrap();
    let moved = choose_vote(&on_y, 8, 1440, Y, same_hash(Y), |lock| {
        certificate_release(lock.hash, &statements, 5)
    });
    assert_eq!(moved.as_vote(8), Some(vote(8, 1440, X)));
}

#[test]
fn a_signer_counts_once_in_a_certificate() {
    let statements: Vec<_> = (0..6).map(|_| statement(1, 1, Some(Y))).collect();
    assert!(!certificate_holds(X, &statements, 9));
}

#[test]
fn the_ledger_survives_a_restart() {
    let folder = tempfile::tempdir().unwrap();
    let store = LedgerStore::under(folder.path());
    assert!(store.load().unwrap().is_empty());
    store.record_before_signing(vote(142, 1440, X)).unwrap();
    let reopened = LedgerStore::under(folder.path());
    let ledger = reopened.load().unwrap();
    assert_eq!(ledger.vote_in_round(142), Some(vote(142, 1440, X)));
    assert!(matches!(
        reopened.record_before_signing(vote(142, 1440, Y)),
        Err(LedgerError::ConflictingVote { .. })
    ));
    assert_eq!(
        choose_vote(
            &reopened.load().unwrap(),
            142,
            1440,
            Y,
            same_hash(Y),
            |_| Some(None)
        ),
        VoteChoice::Repeat(vote(142, 1440, X))
    );
}

#[test]
fn a_released_lock_stays_released_across_rounds() {
    let mut ledger = VoteLedger::new();
    ledger.record(vote(3, 40, X)).unwrap();
    ledger.record(vote(4, 40, X)).unwrap();
    let blocking = blocking_locks(&ledger, same_hash(Y));
    assert_eq!(blocking, vec![vote(4, 40, X)]);
    for lock in &blocking {
        ledger.release(lock);
    }
    assert!(blocking_locks(&ledger, same_hash(Y)).is_empty());
    ledger.record(vote(5, 40, Y)).unwrap();
    assert_eq!(ledger.lock_at(40), Some(vote(5, 40, Y)));
    assert_eq!(
        choose_vote(&ledger, 6, 40, X, same_hash(X), |_| None),
        VoteChoice::Locked {
            height: 40,
            hash: Y
        }
    );
}

#[test]
fn a_round_stated_as_silent_takes_no_vote() {
    let mut ledger = VoteLedger::new();
    ledger.abstain(8).unwrap();
    assert_eq!(
        choose_vote(&ledger, 8, 80, X, same_hash(X), |_| None),
        VoteChoice::Silent
    );
    assert_eq!(VoteChoice::Silent.as_vote(8), None);
    assert!(matches!(
        ledger.record(vote(8, 80, X)),
        Err(LedgerError::AbstainedRound { round: 8 })
    ));
    ledger.record(vote(9, 80, X)).unwrap();
    assert!(ledger.abstain(9).is_err());
    assert_eq!(ledger.statement_for(9, 80), Some(X));
    assert_eq!(ledger.statement_for(9, 90), None);
    // A silent round after the vote still states the lock.
    assert_eq!(ledger.statement_for(12, 80), Some(X));
    assert_eq!(ledger.statement_for(8, 80), None);
}

#[test]
fn pruning_drops_committed_heights() {
    let mut ledger = VoteLedger::new();
    ledger.record(vote(1, 10, X)).unwrap();
    ledger.record(vote(2, 20, Y)).unwrap();
    ledger.prune_through(10);
    assert_eq!(ledger.len(), 1);
    assert_eq!(ledger.lock_at(20), Some(vote(2, 20, Y)));
    assert_eq!(ledger.lock_at(10), None);

    // A dropped round never takes a vote again.
    assert!(ledger.below_floor(1));
    assert_eq!(ledger.highest_round(), Some(2));
    assert_eq!(
        choose_vote(&ledger, 1, 30, X, same_hash(X), |_| None),
        VoteChoice::Silent
    );
    assert!(ledger.record(vote(1, 30, X)).is_err());
}

#[test]
fn the_timeout_payload_carries_its_own_domain() {
    let payload = round_timeout_payload(1, 2, 3, 4, &Some(X), &[9u8; 32]);
    assert!(payload.starts_with(ROUND_TIMEOUT_DOMAIN));
    assert_ne!(
        payload,
        round_timeout_payload(1, 2, 3, 4, &None, &[9u8; 32])
    );
}
