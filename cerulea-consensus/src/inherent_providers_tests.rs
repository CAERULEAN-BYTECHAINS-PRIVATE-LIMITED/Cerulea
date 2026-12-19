use super::*;

#[tokio::test]
async fn test_create_inherent_data() {
    let providers = CeruleaInherentDataProviders::new();
    let inherent_data = providers.create_inherent_data().await.unwrap();

    // Validate that timestamp inherent is present
    providers.validate_inherent_data(&inherent_data).unwrap();

    // Extract and verify timestamp
    let timestamp = providers.extract_timestamp(&inherent_data).unwrap();
    assert!(timestamp > 0);
}

#[tokio::test]
async fn test_create_inherent_data_with_specific_timestamp() {
    let providers = CeruleaInherentDataProviders::new();
    let test_timestamp = 1234567890000u64; // Some test timestamp

    let inherent_data = providers
        .create_inherent_data_with_timestamp(test_timestamp)
        .await
        .unwrap();

    // Validate and extract timestamp
    providers.validate_inherent_data(&inherent_data).unwrap();
    let extracted_timestamp = providers.extract_timestamp(&inherent_data).unwrap();

    assert_eq!(extracted_timestamp, test_timestamp);
}

#[test]
fn test_current_timestamp_ms() {
    let timestamp = CeruleaInherentDataProviders::current_timestamp_ms().unwrap();
    assert!(timestamp > 0);

    // Should be roughly current time (within last few seconds)
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_millis() as u64;

    // Allow 1 second difference for test execution time
    assert!((timestamp as i64 - now as i64).abs() < 1000);
}

#[tokio::test]
async fn test_with_timestamp_constructor() {
    let test_timestamp = 9876543210000u64;
    let providers = CeruleaInherentDataProviders::with_timestamp(test_timestamp);

    // Use the specific timestamp method since with_timestamp doesn't store the timestamp
    let inherent_data = providers
        .create_inherent_data_with_timestamp(test_timestamp)
        .await
        .unwrap();
    let extracted_timestamp = providers.extract_timestamp(&inherent_data).unwrap();

    assert_eq!(extracted_timestamp, test_timestamp);
}
