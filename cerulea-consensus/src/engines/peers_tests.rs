use super::*;

fn peer(name: &str, address: [u8; 4]) -> PeerRecord {
    PeerRecord::new(name, PeerAddress::V4(address), None)
}

fn seated(name: &str, address: [u8; 4], key: u8) -> PeerRecord {
    PeerRecord::new(name, PeerAddress::V4(address), Some([key; 32]))
}

/// A healthy set holds four peers across four ranges.
fn healthy_set() -> PeerSet {
    let mut set = PeerSet::new(DiversityPolicy::public_chain());
    for index in 0..4u8 {
        set.admit(peer(&format!("peer-{}", index), [10, 0, index, 5]))
            .expect("a public chain admits every peer");
    }
    set
}

#[test]
fn two_addresses_in_one_range_share_one_prefix() {
    let one = PeerAddress::V4([10, 0, 1, 5]);
    let two = PeerAddress::V4([10, 0, 1, 200]);
    let other = PeerAddress::V4([10, 0, 2, 5]);
    assert_eq!(one.prefix(), two.prefix());
    assert_ne!(one.prefix(), other.prefix());
}

#[test]
fn an_address_of_the_sixth_version_counts_by_six_bytes() {
    let one = PeerAddress::V6([
        0x20, 0x01, 0x0d, 0xb8, 0x00, 0x01, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
    ]);
    let two = PeerAddress::V6([
        0x20, 0x01, 0x0d, 0xb8, 0x00, 0x01, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9,
    ]);
    let other = PeerAddress::V6([
        0x20, 0x01, 0x0d, 0xb8, 0x00, 0x02, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
    ]);
    assert_eq!(one.prefix(), two.prefix());
    assert_ne!(one.prefix(), other.prefix());
    assert_eq!(one.prefix().family, 6);
}

#[test]
fn a_text_address_reads_back_into_a_peer_address() {
    assert_eq!(
        PeerAddress::parse("192.168.4.7"),
        Some(PeerAddress::V4([192, 168, 4, 7]))
    );
    assert!(PeerAddress::parse("2001:db8::1").is_some());
    assert!(PeerAddress::parse("not an address").is_none());
}

#[test]
fn a_healthy_peer_set_authors() {
    let set = healthy_set();
    let assessment = set.assess();
    assert_eq!(assessment.peers, 4);
    assert_eq!(assessment.prefixes, 4);
    assert!(assessment.authoring_allowed());
    assert!(assessment.alert().is_none());
    assert!(set.authoring_allowed());
}

/// An eclipsed node halts authoring and raises an alert.
#[test]
fn a_node_behind_one_address_range_halts_authoring() {
    let mut set = PeerSet::new(DiversityPolicy::public_chain());
    for index in 0..8u8 {
        set.admit(peer(&format!("peer-{}", index), [10, 0, 1, index]))
            .expect("a public chain admits every peer");
    }
    let assessment = set.assess();
    assert_eq!(assessment.peers, 8);
    assert_eq!(assessment.prefixes, 1);
    assert!(!assessment.authoring_allowed());
    let alert = assessment.alert().expect("the node raises an alert");
    assert!(alert.contains("Fix:"));
    assert!(alert.contains("Reading stays open"));
    assert_eq!(
        assessment.eclipse,
        Some(EclipseReason::TooFewPrefixes {
            held: 1,
            needed: DEFAULT_MIN_PREFIXES
        })
    );
}

#[test]
fn a_node_holding_too_few_peers_halts_authoring() {
    let mut set = PeerSet::new(DiversityPolicy::public_chain());
    set.admit(peer("peer-0", [10, 0, 1, 1]))
        .expect("a public chain admits every peer");
    let assessment = set.assess();
    assert!(!assessment.authoring_allowed());
    assert_eq!(
        assessment.eclipse,
        Some(EclipseReason::TooFewPeers {
            held: 1,
            needed: DEFAULT_MIN_PEERS
        })
    );
    assert!(assessment
        .alert()
        .expect("the node raises an alert")
        .contains("Fix:"));
}

#[test]
fn a_node_resumes_authoring_once_the_peer_set_recovers() {
    let mut set = PeerSet::new(DiversityPolicy::public_chain());
    for index in 0..8u8 {
        set.admit(peer(&format!("peer-{}", index), [10, 0, 1, index]))
            .expect("a public chain admits every peer");
    }
    assert!(!set.authoring_allowed());
    set.admit(peer("peer-a", [10, 0, 2, 1]))
        .expect("a public chain admits every peer");
    set.admit(peer("peer-b", [10, 0, 3, 1]))
        .expect("a public chain admits every peer");
    assert!(set.authoring_allowed());
    assert_eq!(set.distinct_prefixes(), 3);
}

#[test]
fn dropping_peers_returns_a_node_to_the_eclipsed_state() {
    let mut set = healthy_set();
    assert!(set.authoring_allowed());
    assert!(set.drop_peer("peer-0"));
    assert!(!set.authoring_allowed());
    assert!(!set.drop_peer("peer-0"));
}

/// A private chain admits the validators the registry names.
#[test]
fn a_private_chain_refuses_a_peer_outside_the_allow_list() {
    let mut set = PeerSet::new(DiversityPolicy::private_chain());
    set.set_allow_list([[1u8; 32], [2u8; 32]]);
    set.admit(seated("peer-1", [10, 0, 1, 1], 1))
        .expect("the allow-list names this validator");
    let error = set
        .admit(seated("peer-9", [10, 0, 9, 1], 9))
        .expect_err("the allow-list leaves this validator out");
    assert!(matches!(error, EngineError::PeerOutsideAllowList { .. }));
    assert!(error.to_string().contains("Fix:"));
    assert_eq!(set.len(), 1);
    assert_eq!(set.refusals(), 1);
}

#[test]
fn a_private_chain_with_reserved_peers_checks_network_identity() {
    let mut set = PeerSet::with_reserved_peers(["reserved".to_owned()]);

    assert!(set.admit(peer("reserved", [10, 0, 0, 1])).is_ok());
    assert!(set.admit(peer("unlisted", [10, 0, 1, 1])).is_err());
    assert_eq!(set.len(), 1);
}

#[test]
fn a_private_chain_refuses_a_peer_presenting_no_validator_key() {
    let mut set = PeerSet::new(DiversityPolicy::private_chain());
    set.set_allow_list([[1u8; 32]]);
    assert!(set.admit(peer("peer-0", [10, 0, 1, 1])).is_err());
    assert!(set.is_empty());
}

#[test]
fn a_private_chain_counts_its_validator_peers() {
    let mut set = PeerSet::new(DiversityPolicy::private_chain());
    set.set_allow_list([[1u8; 32], [2u8; 32], [3u8; 32], [4u8; 32]]);
    for index in 1..=4u8 {
        set.admit(seated(&format!("peer-{}", index), [10, 0, index, 1], index))
            .expect("the allow-list names this validator");
    }
    let assessment = set.assess();
    assert_eq!(assessment.validator_peers, 4);
    assert!(assessment.authoring_allowed());
    assert_eq!(set.allow_list().len(), 4);
}

#[test]
fn a_public_chain_admits_a_peer_with_no_validator_key() {
    let mut set = PeerSet::new(DiversityPolicy::public_chain());
    assert!(set.admit(peer("peer-0", [10, 0, 1, 1])).is_ok());
    assert_eq!(set.len(), 1);
    assert_eq!(set.refusals(), 0);
}

#[test]
fn one_peer_admitted_twice_counts_once() {
    let mut set = healthy_set();
    let before = set.len();
    set.admit(peer("peer-0", [10, 0, 0, 5]))
        .expect("a public chain admits every peer");
    assert_eq!(set.len(), before);
}

#[test]
fn the_starting_policy_holds_its_stated_figures() {
    let policy = DiversityPolicy::public_chain();
    assert_eq!(policy.min_peers, DEFAULT_MIN_PEERS);
    assert_eq!(policy.min_prefixes, DEFAULT_MIN_PREFIXES);
    assert!(!policy.private_chain);
    assert!(DiversityPolicy::private_chain().private_chain);
    assert_eq!(DiversityPolicy::default(), DiversityPolicy::public_chain());
    let custom = DiversityPolicy::new(9, 5, true);
    assert_eq!(custom.min_peers, 9);
    assert_eq!(custom.min_prefixes, 5);
}
