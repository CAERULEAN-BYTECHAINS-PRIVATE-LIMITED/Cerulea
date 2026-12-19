use super::*;

fn transfer_action() -> ActionDescription {
    ActionDescription::new(
        "transfer parcel",
        TransactionClass::Financial,
        vec![AccessSpec::new(
            "holder",
            KeyExpression::parameter("from_holder"),
        )],
        vec![
            AccessSpec::new("parcel", KeyExpression::parameter("parcel_id")),
            AccessSpec::new(
                "ledger",
                KeyExpression::Exact(vec![
                    KeyPart::Literal(b"entry-".to_vec()),
                    KeyPart::Parameter("parcel_id".to_string()),
                ]),
            ),
        ],
    )
}

fn transfer_parameters() -> TransactionParameters {
    TransactionParameters::new()
        .bind("parcel_id", ParameterValue::Text("parcel-1".to_string()))
        .bind("from_holder", ParameterValue::Identity([9u8; 32]))
}

#[test]
fn derivation_reads_the_collections_the_action_names() {
    let manifest =
        derive_manifest(&transfer_action(), &transfer_parameters()).expect("derivation lands");
    assert_eq!(manifest.class, TransactionClass::Financial);
    assert_eq!(manifest.reads.len(), 1);
    assert_eq!(manifest.writes.len(), 2);
    assert!(manifest.permits_write(&CollectionId::from_name("parcel"), b"parcel-1"));
    assert!(manifest.permits_read(&CollectionId::from_name("holder"), &[9u8; 32]));
}

#[test]
fn a_literal_prefix_joins_with_a_parameter_value() {
    let manifest =
        derive_manifest(&transfer_action(), &transfer_parameters()).expect("derivation lands");
    assert!(manifest.permits_write(&CollectionId::from_name("ledger"), b"entry-parcel-1"));
    assert!(!manifest.permits_write(&CollectionId::from_name("ledger"), b"entry-parcel-2"));
}

#[test]
fn derivation_repeats_for_every_node() {
    let action = transfer_action();
    let parameters = transfer_parameters();
    let first = derive_manifest(&action, &parameters).expect("derivation lands");
    let second = derive_manifest(&action, &parameters).expect("derivation lands");
    assert_eq!(first, second);
}

#[test]
fn two_parameter_values_produce_two_manifests() {
    let action = transfer_action();
    let first = derive_manifest(&action, &transfer_parameters()).expect("derivation lands");
    let second = derive_manifest(
        &action,
        &TransactionParameters::new()
            .bind("parcel_id", ParameterValue::Text("parcel-2".to_string()))
            .bind("from_holder", ParameterValue::Identity([9u8; 32])),
    )
    .expect("derivation lands");
    assert_ne!(first, second);
    assert!(!first.writes_intersect(&second));
}

#[test]
fn an_absent_parameter_names_the_fix() {
    let error = derive_manifest(&transfer_action(), &TransactionParameters::new())
        .expect_err("the derivation reports the absent parameter");
    match &error {
        EngineError::ParameterAbsent { parameter, action } => {
            assert_eq!(parameter, "from_holder");
            assert_eq!(action, "transfer parcel");
        }
        other => panic!("the derivation names the absent parameter: {:?}", other),
    }
    assert!(error.to_string().contains("Fix:"));
}

#[test]
fn an_empty_key_expression_names_the_fix() {
    let action = ActionDescription::new(
        "record scan",
        TransactionClass::Routine,
        vec![],
        vec![AccessSpec::new("scan", KeyExpression::Exact(vec![]))],
    );
    let error = derive_manifest(&action, &TransactionParameters::new())
        .expect_err("an empty expression reports a problem");
    match &error {
        EngineError::KeyExpressionEmpty { action, collection } => {
            assert_eq!(action, "record scan");
            assert_eq!(collection, "scan");
        }
        other => panic!("the derivation names the empty expression: {:?}", other),
    }
    assert!(error.to_string().contains("Fix:"));
}

#[test]
fn a_whole_collection_expression_covers_every_key() {
    let action = ActionDescription::new(
        "rebuild index",
        TransactionClass::Structural,
        vec![],
        vec![AccessSpec::new("parcel", KeyExpression::Whole)],
    );
    let manifest =
        derive_manifest(&action, &TransactionParameters::new()).expect("derivation lands");
    assert!(manifest.permits_write(&CollectionId::from_name("parcel"), b"any key at all"));
}

#[test]
fn a_prefix_expression_covers_the_keys_beneath_it() {
    let action = ActionDescription::new(
        "close district",
        TransactionClass::Structural,
        vec![],
        vec![AccessSpec::new(
            "parcel",
            KeyExpression::Prefix(vec![
                KeyPart::Literal(b"district-".to_vec()),
                KeyPart::Parameter("district".to_string()),
            ]),
        )],
    );
    let parameters =
        TransactionParameters::new().bind("district", ParameterValue::Text("north".into()));
    let manifest = derive_manifest(&action, &parameters).expect("derivation lands");
    let parcel = CollectionId::from_name("parcel");
    assert!(manifest.permits_write(&parcel, b"district-north-1"));
    assert!(!manifest.permits_write(&parcel, b"district-south-1"));
}

#[test]
fn every_parameter_value_carries_a_settled_encoding() {
    assert_eq!(
        ParameterValue::Text("abc".into()).key_bytes(),
        b"abc".to_vec()
    );
    assert_eq!(
        ParameterValue::Bytes(vec![1, 2, 3]).key_bytes(),
        vec![1, 2, 3]
    );
    assert_eq!(ParameterValue::Truth(true).key_bytes(), vec![1]);
    assert_eq!(ParameterValue::Truth(false).key_bytes(), vec![0]);
    assert_eq!(ParameterValue::Identity([4u8; 32]).key_bytes().len(), 32);
    let low = ParameterValue::Integer(-5).key_bytes();
    let high = ParameterValue::Integer(5).key_bytes();
    assert_eq!(low.len(), 16);
    assert!(low < high, "the byte order matches the numeric order");
}

#[test]
fn a_describing_type_derives_through_the_trait() {
    let action = transfer_action();
    let through_trait =
        derive_manifest_from(&action, &transfer_parameters()).expect("derivation lands");
    let direct = derive_manifest(&action, &transfer_parameters()).expect("derivation lands");
    assert_eq!(through_trait, direct);
}

#[test]
fn a_parameter_set_reads_back_its_bindings() {
    let parameters = transfer_parameters();
    assert_eq!(parameters.len(), 2);
    assert!(!parameters.is_empty());
    assert_eq!(
        parameters.get("parcel_id"),
        Some(&ParameterValue::Text("parcel-1".to_string()))
    );
    assert_eq!(parameters.get("absent"), None);
    let mut mutable = TransactionParameters::new();
    mutable.set("one", ParameterValue::Integer(1));
    assert_eq!(mutable.len(), 1);
}
