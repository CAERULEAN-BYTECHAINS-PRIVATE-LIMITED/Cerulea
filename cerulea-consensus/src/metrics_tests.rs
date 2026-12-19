//! Unit and Prometheus registry tests for `crate::metrics::ConsensusMetrics`.

use crate::metrics::ConsensusMetrics;
use prometheus::Registry;
use std::sync::Arc;
use std::thread;
use std::time::Instant;

#[test]
fn test_consensus_metrics_creation() {
    let registry = Registry::new();
    let metrics = ConsensusMetrics::new(&registry).expect("Failed to create ConsensusMetrics");

    metrics.update_active_validators(5);
    metrics.update_current_epoch(10);
    metrics.update_validator_score("validator-1", 85.0);
}

#[test]
fn test_metrics_with_empty_registry() {
    let registry = Registry::new();
    let result = ConsensusMetrics::new(&registry);
    assert!(
        result.is_ok(),
        "Should be able to create metrics with empty registry"
    );
}

#[test]
fn test_metrics_recording() {
    let registry = Registry::new();
    let metrics = ConsensusMetrics::new(&registry).unwrap();

    for i in 1..=10 {
        metrics.update_validator_score("validator-1", (i * 10) as f64);
    }
}

#[test]
fn test_metrics_validator_updates() {
    let registry = Registry::new();
    let metrics = ConsensusMetrics::new(&registry).unwrap();

    for count in [1, 5, 10, 20, 50] {
        metrics.update_active_validators(count);
    }
}

#[test]
fn test_metrics_epoch_tracking() {
    let registry = Registry::new();
    let metrics = ConsensusMetrics::new(&registry).unwrap();

    for epoch in 0..100 {
        metrics.update_current_epoch(epoch);
        if epoch % 10 == 0 {
            metrics.record_epoch_transition();
        }
    }
}

#[test]
fn test_metrics_edge_cases() {
    let registry = Registry::new();
    let metrics = ConsensusMetrics::new(&registry).unwrap();

    metrics.update_active_validators(0);
    metrics.update_current_epoch(0);
    metrics.update_validator_score("validator-0", 0.0);

    metrics.update_active_validators(u32::MAX as u64);
    metrics.update_current_epoch(u32::MAX);
    metrics.update_validator_score("validator-max", 100.0);
}

#[test]
fn test_metrics_concurrent_access() {
    let registry = Registry::new();
    let metrics = Arc::new(ConsensusMetrics::new(&registry).unwrap());
    let mut handles = vec![];

    for thread_id in 0..5 {
        let metrics_clone = Arc::clone(&metrics);
        let handle = thread::spawn(move || {
            for i in 0..100 {
                metrics_clone.update_active_validators(thread_id * 100 + i);
                metrics_clone.update_validator_score("validator-1", ((thread_id * 100 + i) % 100) as f64);

                if i % 10 == 0 {
                    metrics_clone.update_current_epoch((thread_id * 100 + i) as u32);
                }
            }
        });
        handles.push(handle);
    }

    for handle in handles {
        handle.join().unwrap();
    }
}

#[test]
fn test_metrics_performance() {
    let registry = Registry::new();
    let metrics = ConsensusMetrics::new(&registry).unwrap();

    let start = Instant::now();
    for i in 0..10000 {
        metrics.update_active_validators(i % 100);
        if i % 100 == 0 {
            metrics.update_current_epoch((i / 100) as u32);
        }
        if i % 1000 == 0 {
            metrics.record_epoch_transition();
        }
    }

    let duration = start.elapsed();
    assert!(
        duration.as_secs() < 5,
        "Metrics updates took too long: {:?}",
        duration
    );
}

#[test]
fn test_metrics_registry_integration() {
    let registry = Registry::new();
    let metrics = ConsensusMetrics::new(&registry).expect("Failed to create metrics");

    metrics.update_active_validators(10);
    metrics.update_current_epoch(5);
    metrics.record_epoch_transition();

    let metric_families = registry.gather();
    assert!(!metric_families.is_empty());
}

#[test]
fn test_prometheus_metrics_registration() {
    let registry = Registry::new();
    let metrics = ConsensusMetrics::new(&registry).expect("Failed to create metrics");

    metrics.update_validator_score("test_validator", 50.0);
    metrics.record_rpc_request_duration("test_method", 0.1);

    let metric_families = registry.gather();
    let metric_names: Vec<String> = metric_families
        .iter()
        .map(|mf| mf.get_name().to_string())
        .collect();

    assert!(metric_names.contains(&"cerulea_author_mismatch_total".to_string()));
    assert!(metric_names.contains(&"cerulea_epoch_transitions_total".to_string()));
    assert!(metric_names.contains(&"cerulea_validator_score".to_string()));
    assert!(metric_names.contains(&"cerulea_block_production_time_seconds".to_string()));
    assert!(metric_names.contains(&"cerulea_rpc_request_duration_seconds".to_string()));
}

#[test]
fn test_author_mismatch_counter() {
    let registry = Registry::new();
    let metrics = ConsensusMetrics::new(&registry).expect("Failed to create metrics");

    metrics.record_author_mismatch();
    metrics.record_author_mismatch();
    metrics.record_author_mismatch();

    let metric_families = registry.gather();
    let author_mismatch_metric = metric_families
        .iter()
        .find(|mf| mf.get_name() == "cerulea_author_mismatch_total")
        .expect("Author mismatch metric not found");

    let counter_value = author_mismatch_metric.get_metric()[0]
        .get_counter()
        .get_value();
    assert_eq!(counter_value, 3.0);
}

#[test]
fn test_epoch_transitions_counter() {
    let registry = Registry::new();
    let metrics = ConsensusMetrics::new(&registry).expect("Failed to create metrics");

    metrics.record_epoch_transition();
    metrics.record_epoch_transition();

    let metric_families = registry.gather();
    let epoch_transitions_metric = metric_families
        .iter()
        .find(|mf| mf.get_name() == "cerulea_epoch_transitions_total")
        .expect("Epoch transitions metric not found");

    let counter_value = epoch_transitions_metric.get_metric()[0]
        .get_counter()
        .get_value();
    assert_eq!(counter_value, 2.0);
}

#[test]
fn test_validator_score_gauge() {
    let registry = Registry::new();
    let metrics = ConsensusMetrics::new(&registry).expect("Failed to create metrics");

    metrics.update_validator_score("validator1", 85.0);
    metrics.update_validator_score("validator2", 92.0);
    metrics.update_validator_score("validator1", 88.0);

    let metric_families = registry.gather();
    let validator_score_metric = metric_families
        .iter()
        .find(|mf| mf.get_name() == "cerulea_validator_score")
        .expect("Validator score metric not found");

    assert_eq!(validator_score_metric.get_metric().len(), 2);

    for metric in validator_score_metric.get_metric() {
        let validator_id = metric.get_label()[0].get_value();
        let score = metric.get_gauge().get_value();

        if validator_id == "validator1" {
            assert_eq!(score, 88.0);
        } else if validator_id == "validator2" {
            assert_eq!(score, 92.0);
        } else {
            panic!("Unexpected validator ID: {}", validator_id);
        }
    }
}

#[test]
fn test_block_production_time_histogram() {
    let registry = Registry::new();
    let metrics = ConsensusMetrics::new(&registry).expect("Failed to create metrics");

    metrics.record_block_production_time(0.5);
    metrics.record_block_production_time(1.2);
    metrics.record_block_production_time(0.8);

    let metric_families = registry.gather();
    let block_production_metric = metric_families
        .iter()
        .find(|mf| mf.get_name() == "cerulea_block_production_time_seconds")
        .expect("Block production time metric not found");

    let histogram = block_production_metric.get_metric()[0].get_histogram();
    assert_eq!(histogram.get_sample_count(), 3);
    assert!((histogram.get_sample_sum() - 2.5).abs() < 0.001);
}

#[test]
fn test_rpc_request_duration_histogram() {
    let registry = Registry::new();
    let metrics = ConsensusMetrics::new(&registry).expect("Failed to create metrics");

    metrics.record_rpc_request_duration("dcf_getTrustScore", 0.01);
    metrics.record_rpc_request_duration("dcf_getValidatorProfile", 0.02);
    metrics.record_rpc_request_duration("dcf_getTrustScore", 0.015);

    let metric_families = registry.gather();
    let rpc_duration_metric = metric_families
        .iter()
        .find(|mf| mf.get_name() == "cerulea_rpc_request_duration_seconds")
        .expect("RPC request duration metric not found");

    assert_eq!(rpc_duration_metric.get_metric().len(), 2);

    for metric in rpc_duration_metric.get_metric() {
        let method = metric.get_label()[0].get_value();
        let histogram = metric.get_histogram();

        if method == "dcf_getTrustScore" {
            assert_eq!(histogram.get_sample_count(), 2);
            assert!((histogram.get_sample_sum() - 0.025).abs() < 0.001);
        } else if method == "dcf_getValidatorProfile" {
            assert_eq!(histogram.get_sample_count(), 1);
            assert!((histogram.get_sample_sum() - 0.02).abs() < 0.001);
        } else {
            panic!("Unexpected method: {}", method);
        }
    }
}

#[test]
fn test_all_prometheus_metrics_together() {
    let registry = Registry::new();
    let metrics = ConsensusMetrics::new(&registry).expect("Failed to create metrics");

    metrics.record_author_mismatch();
    metrics.record_epoch_transition();
    metrics.update_validator_score("test_validator", 75.0);
    metrics.record_block_production_time(1.5);
    metrics.record_rpc_request_duration("test_method", 0.05);

    let metric_families = registry.gather();
    let expected_metrics = [
        "cerulea_author_mismatch_total",
        "cerulea_epoch_transitions_total",
        "cerulea_validator_score",
        "cerulea_block_production_time_seconds",
        "cerulea_rpc_request_duration_seconds",
    ];

    for metric_name in &expected_metrics {
        assert!(
            metric_families
                .iter()
                .any(|mf| mf.get_name() == *metric_name),
            "Metric {} not found",
            metric_name
        );
    }
}
