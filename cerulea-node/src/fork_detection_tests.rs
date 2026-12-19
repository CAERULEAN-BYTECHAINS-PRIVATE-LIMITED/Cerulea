use super::*;

#[test]
fn test_fork_report_creation() {
    let report = ForkReport {
        peer_id: "test-peer".to_string(),
        local_best: 100,
        peer_best: 95,
        divergence: 5,
    };

    assert_eq!(report.peer_id, "test-peer");
    assert_eq!(report.local_best, 100);
    assert_eq!(report.peer_best, 95);
    assert_eq!(report.divergence, 5);
}

#[test]
fn test_block_info_creation() {
    let info = BlockInfo {
        number: 100,
        hash: "0x123".to_string(),
        finalized_number: 95,
        finalized_hash: "0x456".to_string(),
    };

    assert_eq!(info.number, 100);
    assert_eq!(info.hash, "0x123");
    assert_eq!(info.finalized_number, 95);
    assert_eq!(info.finalized_hash, "0x456");
}
