use super::*;

#[test]
fn test_cerulea_log_formatter_creation() {
    let formatter = CeruleaLogFormatter::new(true, true);
    assert!(formatter.enable_colors);
    assert!(formatter.enable_timestamps);

    let formatter_no_color = CeruleaLogFormatter::new(false, false);
    assert!(!formatter_no_color.enable_colors);
    assert!(!formatter_no_color.enable_timestamps);
}

#[test]
fn test_validator_log_formatting() {
    let formatter = CeruleaLogFormatter::new(false, true);
    let result = formatter.format_validator_log("Validator Alice is active");
    assert!(result.contains("[Cerulea-VAL]"));
    assert!(result.contains("Validator Alice is active"));
}

#[test]
fn test_epoch_log_formatting() {
    let formatter = CeruleaLogFormatter::new(false, true);
    let result = formatter.format_epoch_log("Epoch 42 started");
    assert!(result.contains("[Cerulea-EPOCH]"));
    assert!(result.contains("Epoch 42 started"));
}

#[test]
fn test_consensus_log_formatting() {
    let formatter = CeruleaLogFormatter::new(false, true);
    let result = formatter.format_consensus_log("Block author selected");
    assert!(result.contains("[Cerulea-CONSENSUS]"));
    assert!(result.contains("Block author selected"));
}

#[test]
fn test_color_formatting() {
    let formatter = CeruleaLogFormatter::new(true, true);
    let result = formatter.format_log_with_level(&Level::Error, "Test error");
    assert!(result.contains("\x1b[31m")); // Red color for error
    assert!(result.contains("\x1b[0m")); // Reset color

    let formatter_no_color = CeruleaLogFormatter::new(false, true);
    let result_no_color = formatter_no_color.format_log_with_level(&Level::Error, "Test error");
    assert!(!result_no_color.contains("\x1b[31m"));
}

#[test]
fn test_configure_rust_log() {
    let config_quiet = configure_rust_log(false, true);
    assert!(config_quiet.contains("warn,"));
    assert!(config_quiet.contains("cerulea_node=info"));

    let config_cerulea_only = configure_rust_log(true, false);
    assert!(config_cerulea_only.contains("cerulea_node=info"));
    assert!(config_cerulea_only.contains("pallet_cerulea_dcf=info"));
    assert!(!config_cerulea_only.contains("warn,"));

    let config_all = configure_rust_log(false, false);
    assert!(config_all.contains("info,"));
    assert!(config_all.contains("cerulea_node=info"));
}

#[test]
fn test_log_level_colors() {
    let formatter = CeruleaLogFormatter::new(true, true);

    assert_eq!(formatter.color_for_level(&Level::Error), "\x1b[31m");
    assert_eq!(formatter.color_for_level(&Level::Warn), "\x1b[33m");
    assert_eq!(formatter.color_for_level(&Level::Info), "\x1b[32m");
    assert_eq!(formatter.color_for_level(&Level::Debug), "\x1b[36m");
    assert_eq!(formatter.color_for_level(&Level::Trace), "\x1b[37m");

    let formatter_no_color = CeruleaLogFormatter::new(false, true);
    assert_eq!(formatter_no_color.color_for_level(&Level::Error), "");
}

#[test]
fn test_log_deduplicator() {
    let deduplicator = LogDeduplicator::new(1); // 1 second window

    // First occurrence should not be deduplicated
    assert!(deduplicator.should_deduplicate("Test message").is_none());

    // Second occurrence should be deduplicated
    assert_eq!(deduplicator.should_deduplicate("Test message"), Some(2));

    // Third occurrence should be deduplicated
    assert_eq!(deduplicator.should_deduplicate("Test message"), Some(3));

    // Different message should not be deduplicated
    assert!(deduplicator
        .should_deduplicate("Different message")
        .is_none());
}

#[test]
fn test_log_file_writer_creation() {
    // Test without file path
    let writer = LogFileWriter::new(None).unwrap();
    assert!(!writer.is_file_logging());

    // Test with file path (using temp directory)
    let temp_dir = std::env::temp_dir();
    let log_path = temp_dir.join("test_cerulea.log");
    let writer = LogFileWriter::new(Some(log_path.to_string_lossy().to_string())).unwrap();
    assert!(writer.is_file_logging());

    // Clean up
    let _ = std::fs::remove_file(log_path);
}

#[test]
fn test_startup_info() {
    let mut startup_info = StartupInfo::new(
        "1.0.0".to_string(),
        "0.1.0".to_string(),
        "Cerulea Testnet".to_string(),
        "Full Node".to_string(),
    );

    assert_eq!(startup_info.runtime_version, "1.0.0");
    assert_eq!(startup_info.node_version, "0.1.0");
    assert_eq!(startup_info.chain_name, "Cerulea Testnet");
    assert_eq!(startup_info.node_role, "Full Node");
    assert!(startup_info.peer_id.is_none());
    assert!(startup_info.network_latency.is_none());

    startup_info.set_peer_id("12D3KooWTest".to_string());
    startup_info.set_network_latency(Duration::from_millis(50));

    assert_eq!(startup_info.peer_id, Some("12D3KooWTest".to_string()));
    assert_eq!(
        startup_info.network_latency,
        Some(Duration::from_millis(50))
    );
}
