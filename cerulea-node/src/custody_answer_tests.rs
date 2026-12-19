use super::*;
use pallet_cerulea_custody::RecordRef;

fn account(byte: u8) -> AccountId {
    AccountId::from([byte; 32])
}

fn challenge(target: u8, deadline: BlockNumber) -> Challenge<AccountId, BlockNumber> {
    Challenge {
        target: account(target),
        block: 4,
        record: RecordRef {
            block: 4,
            index: 1,
            collection: [0u8; 16],
            key: Default::default(),
        },
        issued: deadline - 3,
        deadline,
    }
}

#[test]
fn the_node_answers_only_its_own_open_challenges() {
    let local = vec![account(1)];
    let mut answered = BTreeSet::new();
    assert!(challenge_to_answer(&local, None, &answered, 10).is_none());
    let mine = Some((7, challenge(1, 13)));
    assert_eq!(
        challenge_to_answer(&local, mine.clone(), &answered, 10).map(|(id, _)| id),
        Some(7)
    );
    // Another validator's challenge.
    assert!(challenge_to_answer(&local, Some((8, challenge(2, 13))), &answered, 10).is_none());
    // Past the deadline.
    assert!(challenge_to_answer(&local, mine.clone(), &answered, 14).is_none());
    // Already answered.
    answered.insert(7);
    assert!(challenge_to_answer(&local, mine, &answered, 10).is_none());
}

#[test]
fn the_answer_comes_from_the_local_entries_and_verifies() {
    let entries: Vec<Vec<u8>> = (0..5u8).map(|byte| vec![byte; 40]).collect();
    let parent = [9u8; 32];
    let store: std::collections::HashMap<Vec<u8>, Vec<u8>> = entries
        .iter()
        .enumerate()
        .map(|(index, entry)| {
            (
                pallet_cerulea_custody::primitives::local_entry_key(4, &parent, index as u32),
                entry.clone(),
            )
        })
        .collect();
    let read = local_entries(|key| store.get(key).cloned(), 4, &parent, 5)
        .expect("every entry sits in the store");
    assert_eq!(read, entries);
    // A missing entry: the node lacks the history.
    assert!(local_entries(|key| store.get(key).cloned(), 4, &parent, 6).is_none());
    // Another fork at the same height holds nothing here.
    assert!(local_entries(|key| store.get(key).cloned(), 4, &[8u8; 32], 5).is_none());

    let root = pallet_cerulea_custody::respond::local_record_root(&entries);
    let answer = build_answer(&read, 3, root).expect("the answer builds");
    assert!(pallet_cerulea_custody::verify::verify_against_root(
        root,
        3,
        &answer.value,
        &answer.proof
    )
    .is_ok());
    // A copy that differs from the chain answers nothing.
    assert!(build_answer(&read, 3, H256::repeat_byte(1)).is_err());
    // A position past the block.
    assert!(build_answer(&read, 9, root).is_err());
}

#[test]
fn storage_keys_follow_the_runtime_layout() {
    let plain = value_key(b"Custody", b"PublishedChallenge");
    assert_eq!(plain.len(), 32);
    let entry = map_key(b"Custody", b"RecordCounts", &4u32.encode());
    assert_eq!(&entry[..32], &value_key(b"Custody", b"RecordCounts")[..]);
    assert_eq!(&entry[48..], &4u32.encode()[..]);
}

#[test]
fn the_answer_call_names_the_challenge() {
    let entries: Vec<Vec<u8>> = (0..2u8).map(|byte| vec![byte; 8]).collect();
    let root = pallet_cerulea_custody::respond::local_record_root(&entries);
    let answer = build_answer(&entries, 0, root).expect("the answer builds");
    match answer_call(11, answer.clone()) {
        runtime::RuntimeCall::Custody(pallet_cerulea_custody::Call::answer_challenge {
            id,
            answer: carried,
        }) => {
            assert_eq!(id, 11);
            assert_eq!(carried, answer);
        }
        _ => panic!("the call answers a custody challenge"),
    }
}
