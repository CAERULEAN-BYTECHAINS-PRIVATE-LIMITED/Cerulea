use super::*;
use crate::engines::TransactionClass;
use crate::types::BlockT;

fn commitment(domain: usize, committed: bool) -> DomainCommitment {
    DomainCommitment {
        domain,
        highest_class: TransactionClass::Routine,
        required_percent: 51,
        signed_weight: if committed { 60 } else { 10 },
        total_weight: 100,
        committed,
    }
}

fn record(number: u32, committed: bool) -> CommitRecord<BlockT> {
    CommitRecord {
        slot: Slot(number as u64),
        block_number: number,
        block_hash: Default::default(),
        signer_count: 6,
        signed_weight: 60,
        total_weight: 100,
        domains: vec![commitment(0, committed), commitment(1, true)],
    }
}

#[test]
fn the_ledger_records_one_commitment_once() {
    let mut ledger: CommitLedger<BlockT> = CommitLedger::new();
    assert!(ledger.is_empty());
    assert!(ledger.record(record(4, true)));
    assert!(!ledger.record(record(4, true)));
    assert_eq!(ledger.len(), 1);
    assert_eq!(ledger.highest_committed(), Some(4));
}

#[test]
fn the_ledger_answers_whether_a_block_is_irreversible() {
    let mut ledger: CommitLedger<BlockT> = CommitLedger::new();
    assert!(!ledger.committed(1));
    ledger.record(record(7, true));
    assert!(ledger.committed(7));
    assert!(ledger.committed(3));
    assert!(!ledger.committed(8));
}

#[test]
fn the_highest_commitment_never_falls() {
    let mut ledger: CommitLedger<BlockT> = CommitLedger::new();
    ledger.record(record(9, true));
    ledger.record(record(5, true));
    assert_eq!(ledger.highest_committed(), Some(9));
}

#[test]
fn the_ledger_holds_a_bounded_window() {
    let mut ledger: CommitLedger<BlockT> = CommitLedger::with_depth(16);
    for number in 0..500u32 {
        ledger.record(record(number, true));
        assert!(ledger.len() <= 16);
    }
    assert_eq!(ledger.len(), 16);
    assert_eq!(ledger.depth(), 16);
    assert_eq!(ledger.highest_committed(), Some(499));
    assert!(ledger.record_of(499).is_some());
    assert!(ledger.record_of(1).is_none());
}

#[test]
fn a_depth_of_zero_rises_to_one() {
    let mut ledger: CommitLedger<BlockT> = CommitLedger::with_depth(0);
    assert_eq!(ledger.depth(), 1);
    ledger.record(record(1, true));
    ledger.record(record(2, true));
    assert_eq!(ledger.len(), 1);
}

#[test]
fn a_record_reports_the_domains_that_committed() {
    let full = record(3, true);
    assert_eq!(full.committed_domains(), 2);
    assert!(full.whole_block_committed());
    let partial = record(4, false);
    assert_eq!(partial.committed_domains(), 1);
    assert!(!partial.whole_block_committed());
}

#[test]
fn the_records_read_back_in_block_order() {
    let mut ledger: CommitLedger<BlockT> = CommitLedger::with_depth(8);
    for number in [5u32, 1, 3] {
        ledger.record(record(number, true));
    }
    let numbers: Vec<u32> = ledger
        .records()
        .iter()
        .map(|record| record.block_number)
        .collect();
    assert_eq!(numbers, vec![1, 3, 5]);
}

#[test]
fn the_default_ledger_holds_the_stated_depth() {
    let ledger: CommitLedger<BlockT> = CommitLedger::default();
    assert_eq!(ledger.depth(), DEFAULT_LEDGER_DEPTH);
}

#[tokio::test]
async fn every_subscriber_hears_each_commitment() {
    let notifier: FinalityNotifier<BlockT> = FinalityNotifier::new();
    let mut first = notifier.subscribe().await;
    let mut second = notifier.subscribe().await;
    notifier
        .notify(FinalityNotification {
            block_number: 12,
            block_hash: Default::default(),
            round_id: 3,
        })
        .await;
    let heard = first.recv().await.expect("the first subscriber hears it");
    assert_eq!(heard.block_number, 12);
    assert_eq!(heard.round_id, 3);
    assert_eq!(
        second
            .recv()
            .await
            .expect("the second subscriber hears it")
            .block_number,
        12
    );
}
