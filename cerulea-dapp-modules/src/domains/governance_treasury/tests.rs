use std::collections::BTreeSet;

use super::handlers::{GovernanceBallot, TreasuryLedger, VoteChoice};
use super::MODULES;

#[test]
fn governance_treasury_registry_voting_and_payouts_work() {
    let ids: BTreeSet<&str> = MODULES.iter().map(|m| m.id).collect();
    assert_eq!(ids.len(), MODULES.len());

    let mut ballot = GovernanceBallot::default();
    ballot.cast("p1", "alice", VoteChoice::For, 10).unwrap();
    assert!(ballot.cast("p1", "alice", VoteChoice::Against, 5).is_err());
    let (f, a, _ab, passed) = ballot.tally("p1", 5);
    assert_eq!((f, a, passed), (10, 0, true));

    let mut treasury = TreasuryLedger::default();
    treasury.deposit("USD", 500).unwrap();
    assert_eq!(treasury.payout("USD", 200).unwrap(), 300);
    assert!(treasury.payout("USD", 400).is_err());
}
