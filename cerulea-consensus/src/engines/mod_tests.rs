use super::*;

#[test]
fn the_default_threshold_table_carries_the_four_classes() {
    assert_eq!(DEFAULT_THRESHOLD_TABLE.len(), 4);
    assert_eq!(DEFAULT_THRESHOLD_TABLE[0], (TransactionClass::Routine, 51));
    assert_eq!(
        DEFAULT_THRESHOLD_TABLE[1],
        (TransactionClass::Financial, 67)
    );
    assert_eq!(
        DEFAULT_THRESHOLD_TABLE[2],
        (TransactionClass::Structural, 80)
    );
    assert_eq!(
        DEFAULT_THRESHOLD_TABLE[3],
        (TransactionClass::Constitutional, 90)
    );
    for (class, percent) in DEFAULT_THRESHOLD_TABLE {
        assert_eq!(class.default_threshold_percent(), percent);
    }
}

#[test]
fn a_constitutional_change_waits_the_delay_window() {
    assert!(TransactionClass::Constitutional.waits_delay_window());
    assert!(!TransactionClass::Routine.waits_delay_window());
    assert!(!TransactionClass::Financial.waits_delay_window());
    assert!(!TransactionClass::Structural.waits_delay_window());
}

#[test]
fn the_class_order_runs_routine_through_constitutional() {
    assert!(TransactionClass::Routine < TransactionClass::Financial);
    assert!(TransactionClass::Financial < TransactionClass::Structural);
    assert!(TransactionClass::Structural < TransactionClass::Constitutional);
}

#[test]
fn the_fault_bound_rejects_a_set_that_is_too_small() {
    assert!(participants_exceed_three_times_faulty(4, 1));
    assert!(!participants_exceed_three_times_faulty(3, 1));
    assert!(participants_exceed_three_times_faulty(100, 33));
    assert!(!participants_exceed_three_times_faulty(99, 33));
}

#[test]
fn the_tolerated_faulty_count_respects_the_fault_bound() {
    assert_eq!(max_faulty(0), 0);
    assert_eq!(max_faulty(1), 0);
    assert_eq!(max_faulty(4), 1);
    assert_eq!(max_faulty(7), 2);
    assert_eq!(max_faulty(100), 33);
    for total in 1u32..500 {
        assert!(participants_exceed_three_times_faulty(
            total,
            max_faulty(total)
        ));
    }
}

#[test]
fn two_collection_names_take_two_identifiers() {
    let parcel = CollectionId::from_name("parcel");
    let holder = CollectionId::from_name("holder");
    assert_ne!(parcel, holder);
    assert_eq!(parcel, CollectionId::from_name("parcel"));
    assert_eq!(parcel.as_bytes().len(), 16);
}

#[test]
fn a_full_range_overlaps_every_range() {
    let full = KeyRange::Full;
    assert!(full.overlaps(&KeyRange::Full));
    assert!(full.overlaps(&KeyRange::Exact(b"one".to_vec())));
    assert!(full.overlaps(&KeyRange::Prefix(b"one".to_vec())));
    assert!(KeyRange::Exact(b"one".to_vec()).overlaps(&full));
}

#[test]
fn two_exact_keys_overlap_only_where_they_match() {
    let left = KeyRange::Exact(b"parcel-1".to_vec());
    let right = KeyRange::Exact(b"parcel-1".to_vec());
    let other = KeyRange::Exact(b"parcel-2".to_vec());
    assert!(left.overlaps(&right));
    assert!(!left.overlaps(&other));
}

#[test]
fn a_prefix_overlaps_the_keys_beneath_it() {
    let prefix = KeyRange::Prefix(b"parcel-".to_vec());
    assert!(prefix.overlaps(&KeyRange::Exact(b"parcel-1".to_vec())));
    assert!(!prefix.overlaps(&KeyRange::Exact(b"holder-1".to_vec())));
    assert!(prefix.overlaps(&KeyRange::Prefix(b"parcel-north".to_vec())));
    assert!(!prefix.overlaps(&KeyRange::Prefix(b"holder".to_vec())));
}

#[test]
fn a_range_covers_the_keys_it_names() {
    assert!(KeyRange::Full.covers(b"anything"));
    assert!(KeyRange::Exact(b"parcel-1".to_vec()).covers(b"parcel-1"));
    assert!(!KeyRange::Exact(b"parcel-1".to_vec()).covers(b"parcel-2"));
    assert!(KeyRange::Prefix(b"parcel-".to_vec()).covers(b"parcel-9"));
    assert!(!KeyRange::Prefix(b"parcel-".to_vec()).covers(b"holder-9"));
}

#[test]
fn a_trust_score_holds_inside_range() {
    assert_eq!(TrustScore::from_parts_per_million(2_000_000).0, 1_000_000);
    assert_eq!(TrustScore::from_percent(50).0, 500_000);
    assert_eq!(TrustScore::from_percent(100).0, 1_000_000);
    assert_eq!(TrustScore::from_percent(0).weight(), 0);
}

#[test]
fn a_rank_maps_to_a_committee_position() {
    assert_eq!(Rank::FIRST.index(), 0);
    assert_eq!(Rank::FIRST.next(), Rank(2));
    assert_eq!(Rank::from_index(0), Rank::FIRST);
    assert_eq!(Rank::from_index(4), Rank(5));
}

#[test]
fn a_committee_reads_back_by_rank_and_by_validator() {
    let committee = Committee {
        slot: Slot(9),
        members: vec![
            CommitteeMember {
                validator: 11u32,
                rank: Rank(1),
                weighted_draw: 5,
            },
            CommitteeMember {
                validator: 22u32,
                rank: Rank(2),
                weighted_draw: 9,
            },
        ],
    };
    assert_eq!(committee.at_rank(Rank(1)), Some(&11));
    assert_eq!(committee.at_rank(Rank(2)), Some(&22));
    assert_eq!(committee.at_rank(Rank(3)), None);
    assert_eq!(committee.rank_of(&22), Some(Rank(2)));
    assert!(committee.holds(&11));
    assert!(!committee.holds(&33));
    assert_eq!(committee.len(), 2);
    assert!(!committee.is_empty());
    assert!(Committee::<u32>::empty(Slot(1)).is_empty());
}

#[test]
fn every_engine_carries_a_name() {
    assert_eq!(EngineKind::ALL.len(), 8);
    for kind in EngineKind::ALL {
        assert!(kind.name().ends_with("Engine"));
    }
    assert_eq!(EngineKind::Commit.name(), "Commit Engine");
}

#[test]
fn every_engine_error_names_a_fix() {
    let errors = [
        EngineError::ManifestTooLarge {
            count: 70,
            limit: 64,
        },
        EngineError::KeyRangeTooLong {
            length: 300,
            limit: 128,
        },
        EngineError::EmptyValidatorSet,
        EngineError::FaultBoundCrossed {
            total: 3,
            faulty: 1,
            needed: 4,
        },
    ];
    for error in errors {
        let text = error.to_string();
        assert!(text.contains("Fix:"), "the message names a fix: {}", text);
    }
}

#[test]
fn the_committee_size_and_delay_bound_hold_their_stated_values() {
    assert_eq!(COMMITTEE_SIZE, 5);
    assert_eq!(FAULT_MULTIPLE, 3);
}
