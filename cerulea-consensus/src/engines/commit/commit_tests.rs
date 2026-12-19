use super::*;
use crate::engines::commit::collect::{cast_vote, SignatureCollector};
use crate::engines::DEFAULT_THRESHOLD_TABLE;
use crate::CERULEA_KEY_TYPE;
use sp_keystore::testing::MemoryKeystore;
use sp_keystore::{Keystore, KeystorePtr};
use std::sync::Arc;

const SLOT: Slot = Slot(120);
const BLOCK: [u8; 32] = [31u8; 32];

struct Network {
    keystores: Vec<KeystorePtr>,
    keys: Vec<ed25519::Public>,
    weights: Vec<TrustScore>,
}

fn build(count: usize) -> Network {
    let mut keystores = Vec::new();
    let mut keys = Vec::new();
    for index in 0..count {
        let memory = MemoryKeystore::new();
        let key = memory
            .ed25519_generate_new(
                CERULEA_KEY_TYPE,
                Some(&format!("//Cerulea//commit//{}", index)),
            )
            .expect("the keystore generates a key");
        keystores.push(Arc::new(memory) as KeystorePtr);
        keys.push(key);
    }
    let weights = vec![TrustScore::from_percent(100); count];
    Network {
        keystores,
        keys,
        weights,
    }
}

fn committer(network: &Network) -> DomainCommitter {
    DomainCommitter::over_set(SLOT, BLOCK, &network.weights, ThresholdTable::standard())
        .expect("the tally opens")
}

fn sign_into(network: &Network, committer: &mut DomainCommitter, count: usize) {
    for index in 0..count {
        committer
            .add_signer(network.keys[index], network.weights[index])
            .expect("the signer counts");
    }
}

#[test]
fn the_standard_table_holds_the_four_thresholds() {
    let table = ThresholdTable::standard();
    assert_eq!(table.entries(), DEFAULT_THRESHOLD_TABLE);
    assert_eq!(table.percent_for(TransactionClass::Routine), 51);
    assert_eq!(table.percent_for(TransactionClass::Financial), 67);
    assert_eq!(table.percent_for(TransactionClass::Structural), 80);
    assert_eq!(table.percent_for(TransactionClass::Constitutional), 90);
    assert!(table.respects_the_floor());
    assert_eq!(ThresholdTable::default(), table);
}

#[test]
fn a_threshold_below_the_floor_rises_to_the_floor() {
    let table = ThresholdTable::new(10, 20, 30, 200);
    assert_eq!(table.percent_for(TransactionClass::Routine), 51);
    assert_eq!(table.percent_for(TransactionClass::Constitutional), 100);
    assert!(table.respects_the_floor());
}

#[test]
fn a_routine_domain_commits_before_a_constitutional_domain() {
    let network = build(100);
    let mut committer = committer(&network);
    let domains = vec![
        ConflictDomain {
            members: vec![0],
            highest_class: TransactionClass::Routine,
        },
        ConflictDomain {
            members: vec![1],
            highest_class: TransactionClass::Constitutional,
        },
    ];
    sign_into(&network, &mut committer, 60);
    let settled = committer.settle_all(&domains);
    assert!(settled[0].committed, "the routine domain commits at sixty");
    assert!(
        !settled[1].committed,
        "the constitutional domain still waits at sixty"
    );
    assert_eq!(settled[0].required_percent, 51);
    assert_eq!(settled[1].required_percent, 90);

    sign_into(&network, &mut committer, 90);
    let settled = committer.settle_all(&domains);
    assert!(settled[0].committed);
    assert!(
        settled[1].committed,
        "ninety carries the constitutional domain"
    );
}

#[test]
fn each_class_crosses_at_its_own_share() {
    let network = build(100);
    let mut committer = committer(&network);
    sign_into(&network, &mut committer, 51);
    assert!(committer.crossed(TransactionClass::Routine));
    assert!(!committer.crossed(TransactionClass::Financial));
    sign_into(&network, &mut committer, 67);
    assert!(committer.crossed(TransactionClass::Financial));
    assert!(!committer.crossed(TransactionClass::Structural));
    sign_into(&network, &mut committer, 80);
    assert!(committer.crossed(TransactionClass::Structural));
    assert!(!committer.crossed(TransactionClass::Constitutional));
    sign_into(&network, &mut committer, 90);
    assert!(committer.crossed(TransactionClass::Constitutional));
    assert_eq!(committer.signer_count(), 90);
    assert_eq!(committer.signed_percent(), 90);
}

#[test]
fn a_second_signature_from_one_validator_leaves_the_tally_unchanged() {
    let network = build(10);
    let mut committer = committer(&network);
    assert!(committer
        .add_signer(network.keys[0], network.weights[0])
        .expect("the signer counts"));
    assert!(!committer
        .add_signer(network.keys[0], network.weights[0])
        .expect("the signer counts"));
    assert_eq!(committer.signer_count(), 1);
}

#[test]
fn two_conflicting_blocks_never_both_commit_at_one_height() {
    let network = build(9);
    let other_block = [32u8; 32];
    // Every validator signs one block of the two. The two tallies split the
    // set in every way, so the test walks each split.
    for pattern in 0u16..(1 << 9) {
        let mut first = DomainCommitter::over_set(
            SLOT,
            BLOCK,
            &network.weights,
            ThresholdTable::standard(),
        )
        .expect("the tally opens");
        let mut second = DomainCommitter::over_set(
            SLOT,
            other_block,
            &network.weights,
            ThresholdTable::standard(),
        )
        .expect("the tally opens");
        for index in 0..9 {
            if pattern & (1 << index) == 0 {
                first
                    .add_signer(network.keys[index], network.weights[index])
                    .expect("the signer counts");
            } else {
                second
                    .add_signer(network.keys[index], network.weights[index])
                    .expect("the signer counts");
            }
        }
        let both = first.crossed(TransactionClass::Routine)
            && second.crossed(TransactionClass::Routine);
        assert!(!both, "two conflicting blocks never both commit");
    }
}

#[test]
fn a_domain_commits_at_the_highest_class_it_carries() {
    let network = build(100);
    let mut committer = committer(&network);
    sign_into(&network, &mut committer, 70);
    let mixed = ConflictDomain {
        members: vec![0, 1],
        highest_class: TransactionClass::Structural,
    };
    let settled = committer.settle(0, mixed.highest_class);
    assert_eq!(settled.required_percent, 80);
    assert!(!settled.committed);
    assert_eq!(settled.highest_class, TransactionClass::Structural);
    assert_eq!(settled.signed_weight, 70 * TrustScore::FULL as u128);
    assert_eq!(settled.total_weight, 100 * TrustScore::FULL as u128);
}

#[test]
fn a_published_aggregate_carries_its_signers_into_the_tally() {
    let network = build(6);
    let set: Vec<(ed25519::Public, TrustScore)> = network
        .keys
        .iter()
        .zip(network.weights.iter())
        .map(|(key, weight)| (*key, *weight))
        .collect();
    let mut collector =
        SignatureCollector::open(SLOT, BLOCK, &set, 0, 1_000).expect("the collector opens");
    let members = collector.members().to_vec();
    for member in &members {
        let position = network
            .keys
            .iter()
            .position(|key| key == member)
            .expect("the member sits in the set");
        let vote = cast_vote(&network.keystores[position], member, SLOT, BLOCK)
            .expect("the validator signs");
        collector.accept(vote, 1).expect("the vote lands");
    }
    let aggregate = AggregateSignature::assemble(&collector).expect("the envelope assembles");
    let weights = vec![TrustScore::from_percent(100); members.len()];
    let mut committer =
        DomainCommitter::over_set(SLOT, BLOCK, &weights, ThresholdTable::standard())
            .expect("the tally opens");
    let taken = committer
        .absorb_aggregate(&aggregate, &members, &weights)
        .expect("the aggregate lands");
    assert_eq!(taken, 6);
    assert!(committer.crossed(TransactionClass::Constitutional));
    // A second pass counts nothing twice.
    assert_eq!(
        committer
            .absorb_aggregate(&aggregate, &members, &weights)
            .expect("the aggregate lands"),
        0
    );
}

#[test]
fn an_aggregate_for_another_block_is_rejected() {
    let network = build(3);
    let set: Vec<(ed25519::Public, TrustScore)> = network
        .keys
        .iter()
        .map(|key| (*key, TrustScore::from_percent(100)))
        .collect();
    let collector = SignatureCollector::open(SLOT, [77u8; 32], &set, 0, 1_000)
        .expect("the collector opens");
    let aggregate = AggregateSignature::assemble(&collector).expect("the envelope assembles");
    let members = collector.members().to_vec();
    let weights = vec![TrustScore::from_percent(100); members.len()];
    let mut committer =
        DomainCommitter::over_set(SLOT, BLOCK, &weights, ThresholdTable::standard())
            .expect("the tally opens");
    let error = committer
        .absorb_aggregate(&aggregate, &members, &weights)
        .expect_err("another block fails");
    assert!(matches!(error, EngineError::VoteBlockMismatch { .. }));
}

#[test]
fn a_tally_over_an_empty_set_names_the_fix() {
    let error = DomainCommitter::over_set(SLOT, BLOCK, &[], ThresholdTable::standard())
        .expect_err("an empty set reports a problem");
    assert_eq!(error, EngineError::EmptyValidatorSet);
}

#[test]
fn the_crossing_check_rounds_no_vote_away() {
    // Three validators of equal weight. Two of three is sixty six percent,
    // which crosses fifty one and falls short of sixty seven.
    assert!(crosses(2, 3, 51));
    assert!(!crosses(2, 3, 67));
    assert!(crosses(3, 3, 100));
    assert!(!crosses(0, 3, 51));
    assert!(!crosses(1, 0, 51));
}

#[test]
fn the_engine_names_itself() {
    assert_eq!(DomainCommitter::KIND, EngineKind::Commit);
    assert_eq!(DomainCommitter::engine_name(), "Commit Engine");
    let network = build(3);
    let committer = committer(&network);
    assert_eq!(committer.slot(), SLOT);
    assert_eq!(committer.block_hash(), BLOCK);
    assert_eq!(committer.table(), ThresholdTable::standard());
    assert_eq!(committer.total_weight(), 3 * TrustScore::FULL as u128);
}

#[test]
fn domain_committer_settles_with_bls_aggregate_signature() {
    use crate::engines::commit::collect::{
        cast_bls_vote, BlsSecretKey, BlsSignatureCollector,
    };
    let mut secrets = Vec::new();
    let mut bls_set = Vec::new();
    let mut seal_ids = Vec::new();
    for i in 0..3u8 {
        let mut seed = [0u8; 32];
        seed[0] = i + 1;
        let (sk, pk) = BlsSecretKey::from_seed(&seed).expect("BLS keygen");
        secrets.push(sk);
        bls_set.push((pk, TrustScore::from_percent(100)));
        seal_ids.push(ed25519::Public::from_raw([i + 1; 32]));
    }
    let mut collector = BlsSignatureCollector::open(SLOT, BLOCK, &bls_set, 0, 1_000)
        .expect("BLS collector opens");
    let members = collector.members().to_vec();
    // Order secrets to match sorted members.
    let ordered_secrets: Vec<_> = members
        .iter()
        .map(|pk| {
            secrets
                .iter()
                .find(|sk| &sk.public_key() == pk)
                .unwrap()
                .clone()
        })
        .collect();
    for sk in &ordered_secrets {
        collector
            .accept(cast_bls_vote(sk, SLOT, BLOCK), 10)
            .expect("vote admitted");
    }
    let aggregate = AggregateSignature::assemble_bls(&collector).expect("BLS aggregate assembles");
    assert_eq!(aggregate.scheme, crate::engines::commit::SCHEME_BLS_V2);
    let weights = vec![TrustScore::from_percent(100); members.len()];
    let mut committer =
        DomainCommitter::over_set(SLOT, BLOCK, &weights, ThresholdTable::standard())
            .expect("tally opens");
    let taken = committer
        .absorb_aggregate_bls(&aggregate, &members, &seal_ids, &weights)
        .expect("BLS aggregate verifies and is absorbed");
    assert_eq!(taken, 3);
    let settled = committer.settle(0, TransactionClass::Constitutional);
    assert!(settled.committed);
}
