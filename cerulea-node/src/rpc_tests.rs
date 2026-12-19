use super::weighted_trust;

#[test]
fn each_component_counts_in_proportion_to_its_weight() {
    assert_eq!(weighted_trust(80, 40, 1, 1).expect("defined"), 60);
    assert_eq!(weighted_trust(80, 40, 3, 1).expect("defined"), 70);
    assert_eq!(weighted_trust(80, 40, 0, 5).expect("defined"), 40);
    assert_eq!(weighted_trust(80, 40, 5, 0).expect("defined"), 80);
}

#[test]
fn two_zero_weights_answer_with_the_fix() {
    let fault = weighted_trust(80, 40, 0, 0).expect_err("no score is defined");
    assert_eq!(fault.code(), -32000);
    assert!(fault
        .message()
        .ends_with("Raise one weight above zero through a governance proposal."));
}

#[test]
fn a_large_score_saturates_rather_than_wrapping() {
    let held = weighted_trust(u64::MAX, u64::MAX, 2, 2).expect("defined");
    assert_eq!(held, u64::MAX / 4);
}
