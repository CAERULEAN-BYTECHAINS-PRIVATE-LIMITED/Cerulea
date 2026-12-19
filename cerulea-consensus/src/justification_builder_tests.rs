//! Construction and verification of Commit Engine justifications.
//!
//! Three validators hold five, three and two tenths of the weight. The
//! threshold asks for sixty seven percent, a weight of 670.

use super::*;
use crate::test_support::{AccountId, Block, TestChain, Voter};
use sp_core::{Pair as _, H256};
use sp_runtime::Perbill;

type Pool = CommitVotePool<H256, AccountId>;
type Builder = JustificationBuilder<Block, TestChain, AccountId>;

struct Scene {
    chain: Arc<TestChain>,
    pool: Arc<Pool>,
    builder: Builder,
    voters: [Voter; 3],
    target: H256,
}

fn scene() -> Scene {
    let chain = TestChain::with_blocks(12);
    let voters = [
        Voter::from_seed(1),
        Voter::from_seed(2),
        Voter::from_seed(3),
    ];
    chain.answers.set(
        "CommitApi_get_finality_threshold_perbill",
        (),
        Perbill::from_percent(67),
    );
    chain.answers.set(
        "CommitApi_get_validator_weights",
        (),
        vec![
            (voters[0].account.clone(), 500u128),
            (voters[1].account.clone(), 300u128),
            (voters[2].account.clone(), 200u128),
        ],
    );
    chain.answers.set(
        "CommitApi_get_validator_set",
        (),
        voters
            .iter()
            .map(|voter| voter.account.clone())
            .collect::<Vec<_>>(),
    );
    let pool = Pool::new();
    let builder = Builder::new(chain.clone(), pool.clone());
    let target = chain.hash_at(10);
    Scene {
        chain,
        pool,
        builder,
        voters,
        target,
    }
}

fn signed(scene: &Scene, index: usize) -> CommitVoteMessage<H256, AccountId> {
    scene.voters[index].vote(1, 4, 5, 10, scene.target)
}

fn justification(
    scene: &Scene,
    votes: Vec<CommitVoteMessage<H256, AccountId>>,
) -> CommitJustification<H256, AccountId> {
    CommitJustification {
        round_number: 5,
        block_hash: scene.target,
        votes,
    }
}

#[test]
fn construction_takes_the_heaviest_votes_until_the_threshold() {
    let scene = scene();
    for index in [2, 0, 1] {
        scene.pool.insert_vote(signed(&scene, index));
    }

    let built = scene
        .builder
        .construct_justification(5, scene.target)
        .expect("the votes reach the threshold");

    assert_eq!(built.round_number, 5);
    assert_eq!(built.block_hash, scene.target);
    let signers: Vec<AccountId> = built
        .votes
        .iter()
        .map(|vote| vote.validator_account_id.clone())
        .collect();
    // Five tenths alone falls short. Five and three tenths cross 670.
    assert_eq!(
        signers,
        vec![
            scene.voters[0].account.clone(),
            scene.voters[1].account.clone()
        ]
    );
    assert_eq!(scene.builder.verify_justification(&built), Ok(()));
}

#[test]
fn construction_without_votes_names_the_gap() {
    let scene = scene();
    assert_eq!(
        scene.builder.construct_justification(5, scene.target),
        Err("No votes found for block".to_string())
    );
}

#[test]
fn construction_from_validators_without_weight_names_the_gap() {
    let scene = scene();
    scene
        .pool
        .insert_vote(Voter::from_seed(9).vote(1, 4, 5, 10, scene.target));
    assert_eq!(
        scene.builder.construct_justification(5, scene.target),
        Err("No valid votes with weights found".to_string())
    );
}

#[test]
fn construction_below_the_threshold_states_both_weights() {
    let scene = scene();
    scene.pool.insert_vote(signed(&scene, 0));
    assert_eq!(
        scene.builder.construct_justification(5, scene.target),
        Err("Accumulated weight 500 does not meet threshold 670".to_string())
    );
}

#[test]
fn construction_holds_the_votes_inside_the_active_set_size() {
    let scene = scene();
    scene.pool.insert_vote(signed(&scene, 0));
    scene.pool.insert_vote(signed(&scene, 1));
    scene.chain.answers.set(
        "CommitApi_get_validator_set",
        (),
        vec![scene.voters[0].account.clone()],
    );
    assert_eq!(
        scene.builder.construct_justification(5, scene.target),
        Err("Justification has 2 votes but only 1 active validators".to_string())
    );
}

#[test]
fn construction_names_each_missing_runtime_answer() {
    let cases = [
        (
            "CommitApi_get_validator_weights",
            "Failed to get validator weights: ",
        ),
        (
            "CommitApi_get_finality_threshold_perbill",
            "Failed to get finality threshold: ",
        ),
        ("CommitApi_get_validator_set", "Failed to get validator set: "),
    ];
    for (call, opening) in cases {
        let scene = scene();
        scene.pool.insert_vote(signed(&scene, 0));
        scene.pool.insert_vote(signed(&scene, 1));
        scene.chain.answers.forget(call);
        let reason = scene
            .builder
            .construct_justification(5, scene.target)
            .expect_err("the construction stops at the missing answer");
        assert!(reason.starts_with(opening), "{call}: {reason}");
    }
}

#[test]
fn a_builder_with_metrics_keeps_them() {
    let scene = scene();
    let registry = prometheus::Registry::new();
    let metrics = Arc::new(CommitMetrics::new(&registry).expect("the metrics register"));
    let builder = Builder::new(scene.chain.clone(), scene.pool.clone()).with_metrics(metrics);
    assert!(builder.metrics.is_some());
    assert!(scene.builder.metrics.is_none());
}

#[test]
fn verification_refuses_an_empty_justification() {
    let scene = scene();
    assert_eq!(
        scene
            .builder
            .verify_justification(&justification(&scene, Vec::new())),
        Err(
            "The justification carries no votes. Fix: gather votes before submitting."
                .to_string()
        )
    );
}

#[test]
fn verification_refuses_more_votes_than_one_submission_carries() {
    let scene = scene();
    let vote = signed(&scene, 0);
    let votes = vec![vote; MAX_SUBMITTED_VOTES + 1];
    assert_eq!(
        scene.builder.verify_justification(&justification(&scene, votes)),
        Err(format!(
            "The justification carries {} votes and the limit is {}. Fix: send one justification built from the validator set of that round.",
            MAX_SUBMITTED_VOTES + 1,
            MAX_SUBMITTED_VOTES
        ))
    );
}

#[test]
fn verification_refuses_one_validator_counted_twice() {
    let scene = scene();
    let votes = vec![signed(&scene, 0), signed(&scene, 0)];
    assert_eq!(
        scene
            .builder
            .verify_justification(&justification(&scene, votes)),
        Err(format!(
            "Duplicate validator {:?} in justification",
            scene.voters[0].account
        ))
    );
}

#[test]
fn verification_refuses_a_forged_signature() {
    let scene = scene();
    let mut forged = signed(&scene, 1);
    forged.signature = scene.voters[0].pair.sign(b"another payload");
    assert_eq!(
        scene
            .builder
            .verify_justification(&justification(&scene, vec![forged])),
        Err(format!(
            "Invalid signature for validator {:?}",
            scene.voters[1].account
        ))
    );
}

#[test]
fn verification_refuses_votes_from_two_validator_sets() {
    let scene = scene();
    let votes = vec![
        signed(&scene, 0),
        scene.voters[1].vote(1, 5, 5, 10, scene.target),
    ];
    assert_eq!(
        scene
            .builder
            .verify_justification(&justification(&scene, votes)),
        Err("Validator set ID mismatch: expected 4, got 5".to_string())
    );
}

#[test]
fn verification_refuses_a_vote_from_another_round() {
    let scene = scene();
    let votes = vec![scene.voters[0].vote(1, 4, 6, 10, scene.target)];
    assert_eq!(
        scene
            .builder
            .verify_justification(&justification(&scene, votes)),
        Err("Round mismatch: expected 5, got 6".to_string())
    );
}

#[test]
fn verification_refuses_a_vote_for_another_block() {
    let scene = scene();
    let votes = vec![scene.voters[0].vote(1, 4, 5, 11, scene.chain.hash_at(11))];
    assert_eq!(
        scene
            .builder
            .verify_justification(&justification(&scene, votes)),
        Err(format!(
            "Block hash mismatch in vote from validator {:?}",
            scene.voters[0].account
        ))
    );
}

#[test]
fn verification_refuses_a_validator_outside_the_active_set() {
    let scene = scene();
    let outsider = Voter::from_seed(9);
    let votes = vec![outsider.vote(1, 4, 5, 10, scene.target)];
    assert_eq!(
        scene
            .builder
            .verify_justification(&justification(&scene, votes)),
        Err(format!(
            "Validator {:?} is not in active set",
            outsider.account
        ))
    );
}

#[test]
fn verification_refuses_an_active_validator_without_weight() {
    let scene = scene();
    let unweighted = Voter::from_seed(9);
    let mut active: Vec<AccountId> = scene
        .voters
        .iter()
        .map(|voter| voter.account.clone())
        .collect();
    active.push(unweighted.account.clone());
    scene
        .chain
        .answers
        .set("CommitApi_get_validator_set", (), active);
    let votes = vec![unweighted.vote(1, 4, 5, 10, scene.target)];
    assert_eq!(
        scene
            .builder
            .verify_justification(&justification(&scene, votes)),
        Err(format!("Validator {:?} has no weight", unweighted.account))
    );
}

#[test]
fn verification_refuses_weight_below_the_threshold() {
    let scene = scene();
    let votes = vec![signed(&scene, 1), signed(&scene, 2)];
    assert_eq!(
        scene
            .builder
            .verify_justification(&justification(&scene, votes)),
        Err("Accumulated weight 500 does not meet threshold 670".to_string())
    );
}

#[test]
fn verification_names_each_missing_runtime_answer() {
    let cases = [
        ("CommitApi_get_validator_set", "Failed to get validator set: "),
        (
            "CommitApi_get_validator_weights",
            "Failed to get validator weights: ",
        ),
        (
            "CommitApi_get_finality_threshold_perbill",
            "Failed to get finality threshold: ",
        ),
    ];
    for (call, opening) in cases {
        let scene = scene();
        let votes = vec![signed(&scene, 0), signed(&scene, 1)];
        scene.chain.answers.forget(call);
        let reason = scene
            .builder
            .verify_justification(&justification(&scene, votes))
            .expect_err("the check stops at the missing answer");
        assert!(reason.starts_with(opening), "{call}: {reason}");
    }
}
