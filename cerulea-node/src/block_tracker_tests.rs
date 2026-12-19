use super::*;

#[test]
fn test_validator_block_stats() {
    let mut stats = ValidatorBlockStats::default();

    // Test initial state
    assert_eq!(stats.authored_blocks, 0);
    assert_eq!(stats.missed_blocks, 0);
    assert_eq!(stats.participation_rate, 100.0);

    // Test with some blocks
    stats.authored_blocks = 8;
    stats.missed_blocks = 2;
    stats.expected_blocks = 10;
    stats.calculate_participation_rate();

    assert_eq!(stats.participation_rate, 80.0);
    assert!(stats.is_underperforming(85.0));
    assert!(!stats.is_underperforming(75.0));

    // Test consecutive misses
    stats.consecutive_misses = 6;
    assert!(stats.has_concerning_misses(5));
    assert!(!stats.has_concerning_misses(10));
}

#[test]
fn test_block_tracker_config() {
    let config = BlockTrackerConfig::default();

    assert_eq!(config.underperformance_threshold, 85.0);
    assert_eq!(config.max_consecutive_misses, 5);
    assert!(config.enable_alerts);
}
