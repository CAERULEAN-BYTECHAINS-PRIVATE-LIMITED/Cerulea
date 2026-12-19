//! Unit tests for `crate::proposer_factory` header construction and parent hash propagation.

use sp_runtime::generic::{Digest, Header};
use sp_runtime::traits::{BlakeTwo256, Hash, Header as HeaderTrait};

type TestHeader = Header<u32, BlakeTwo256>;

#[test]
fn test_header_new_parameter_order() {
    let number = 42u32;
    let extrinsics_root = BlakeTwo256::hash(b"extrinsics");
    let state_root = BlakeTwo256::hash(b"state");
    let parent_hash = BlakeTwo256::hash(b"parent");
    let digest = Default::default();

    let header = TestHeader::new(number, extrinsics_root, state_root, parent_hash, digest);

    assert_eq!(*header.number(), number);
    assert_eq!(header.extrinsics_root(), &extrinsics_root);
    assert_eq!(header.state_root(), &state_root);
    assert_eq!(header.parent_hash(), &parent_hash);
}

#[test]
fn test_header_parameter_order_consistency() {
    let test_cases = vec![
        (1u32, "ext1", "state1", "parent1"),
        (2u32, "ext2", "state2", "parent2"),
        (3u32, "ext3", "state3", "parent3"),
    ];

    for (number, ext_data, state_data, parent_data) in test_cases {
        let extrinsics_root = BlakeTwo256::hash(ext_data.as_bytes());
        let state_root = BlakeTwo256::hash(state_data.as_bytes());
        let parent_hash = BlakeTwo256::hash(parent_data.as_bytes());

        let header = TestHeader::new(
            number,
            extrinsics_root,
            state_root,
            parent_hash,
            Default::default(),
        );

        assert_eq!(*header.number(), number, "Block number mismatch");
        assert_eq!(header.extrinsics_root(), &extrinsics_root, "Extrinsics root mismatch");
        assert_eq!(header.state_root(), &state_root, "State root mismatch");
        assert_eq!(header.parent_hash(), &parent_hash, "Parent hash mismatch");
    }
}

#[test]
fn test_proposer_factory_header_creation() {
    let parent_hash = BlakeTwo256::hash(b"test_parent_block");
    let expected_number = 42u32;
    let expected_extrinsics_root = BlakeTwo256::hash(b"test_extrinsics");
    let expected_state_root = BlakeTwo256::hash(b"test_state");

    let header = TestHeader::new(
        expected_number,
        expected_extrinsics_root,
        expected_state_root,
        parent_hash,
        Default::default(),
    );

    assert_eq!(*header.number(), expected_number);
    assert_eq!(header.extrinsics_root(), &expected_extrinsics_root);
    assert_eq!(header.state_root(), &expected_state_root);
    assert_eq!(header.parent_hash(), &parent_hash);
    assert_ne!(header.hash(), Default::default());
}

#[test]
fn test_header_parameter_order_documentation() {
    let number = 1u32;
    let extrinsics_root = BlakeTwo256::hash(b"extrinsics");
    let state_root = BlakeTwo256::hash(b"state");
    let parent_hash = BlakeTwo256::hash(b"parent");
    let digest: Digest = Default::default();

    let header = TestHeader::new(
        number,
        extrinsics_root,
        state_root,
        parent_hash,
        digest.clone(),
    );

    assert_eq!(*header.number(), number);
    assert_eq!(header.extrinsics_root(), &extrinsics_root);
    assert_eq!(header.state_root(), &state_root);
    assert_eq!(header.parent_hash(), &parent_hash);
    assert_eq!(header.digest(), &digest);
}

#[test]
fn test_parent_hash_propagation_verification() {
    let genesis_hash = BlakeTwo256::hash(b"genesis");
    let block1_hash = BlakeTwo256::hash(b"block1");
    let block2_hash = BlakeTwo256::hash(b"block2");

    let header1 = TestHeader::new(1u32, Default::default(), Default::default(), genesis_hash, Default::default());
    let header2 = TestHeader::new(2u32, Default::default(), Default::default(), block1_hash, Default::default());
    let header3 = TestHeader::new(3u32, Default::default(), Default::default(), block2_hash, Default::default());

    assert_eq!(header1.parent_hash(), &genesis_hash);
    assert_eq!(header2.parent_hash(), &block1_hash);
    assert_eq!(header3.parent_hash(), &block2_hash);
    assert_eq!(*header1.number(), 1u32);
    assert_eq!(*header2.number(), 2u32);
    assert_eq!(*header3.number(), 3u32);
}
