use super::*;

fn schedule() -> SlotSchedule {
    SlotSchedule::new(Slot(42), 10_000, AuthoringPolicy::standard())
}

#[test]
fn the_standard_policy_holds_its_stated_values() {
    let policy = AuthoringPolicy::standard();
    assert_eq!(policy.rank_timeout_ms, DEFAULT_RANK_TIMEOUT_MS);
    assert_eq!(policy.committee_size, COMMITTEE_SIZE);
    assert_eq!(policy.slot_span_ms(), 1_500 * 5);
    assert_eq!(AuthoringPolicy::default(), policy);
}

#[test]
fn a_policy_holds_at_least_one_rank_and_one_millisecond() {
    let policy = AuthoringPolicy::new(0, 0);
    assert_eq!(policy.rank_timeout_ms, 1);
    assert_eq!(policy.committee_size, 1);
}

#[test]
fn rank_one_holds_the_slot_from_the_start() {
    let schedule = schedule();
    assert_eq!(schedule.rank_at(10_000), Some(Rank::FIRST));
    assert_eq!(schedule.rank_at(11_499), Some(Rank::FIRST));
    assert!(schedule.claim_open(Rank::FIRST, 10_000));
    assert!(schedule.claim_open(Rank::FIRST, 11_499));
}

#[test]
fn an_unclaimed_slot_passes_to_rank_two_within_the_timeout() {
    let schedule = schedule();
    let mut tracker = FallbackTracker::new(schedule);
    assert_eq!(tracker.holder_at(10_000), Some(Rank::FIRST));
    assert!(!tracker.passed_on(10_000));
    // The rank one window closes one timeout after the slot opened.
    let handover = 10_000 + DEFAULT_RANK_TIMEOUT_MS;
    assert_eq!(tracker.holder_at(handover), Some(Rank(2)));
    assert!(tracker.passed_on(handover));
    assert!(schedule.claim_open(Rank(2), handover));
    assert!(!schedule.claim_open(Rank::FIRST, handover));
    assert!(tracker.waiting());
    assert!(tracker.record_claim(Rank(2)));
    assert!(!tracker.waiting());
    assert_eq!(tracker.claimed_by(), Some(Rank(2)));
    assert_eq!(tracker.holder_at(handover), None);
}

#[test]
fn a_claimed_slot_stays_with_the_rank_that_claimed_it() {
    let mut tracker = FallbackTracker::new(schedule());
    assert!(tracker.record_claim(Rank::FIRST));
    assert!(!tracker.record_claim(Rank(2)));
    assert_eq!(tracker.claimed_by(), Some(Rank::FIRST));
    assert!(!tracker.passed_on(20_000));
}

#[test]
fn the_slot_walks_down_every_rank_of_the_committee() {
    let schedule = schedule();
    for position in 0..COMMITTEE_SIZE {
        let moment = 10_000 + DEFAULT_RANK_TIMEOUT_MS * position as u64;
        assert_eq!(schedule.rank_at(moment), Some(Rank::from_index(position)));
    }
    assert_eq!(schedule.rank_at(schedule.closes_ms()), None);
    assert_eq!(schedule.closes_ms(), 10_000 + 1_500 * 5);
}

#[test]
fn a_moment_before_the_slot_opens_holds_no_rank() {
    let schedule = schedule();
    assert_eq!(schedule.rank_at(9_999), None);
    assert!(!schedule.claim_open(Rank::FIRST, 9_999));
}

#[test]
fn a_rank_outside_the_committee_holds_no_window() {
    let schedule = schedule();
    assert!(schedule.window(Rank(0)).is_none());
    assert!(schedule.window(Rank(6)).is_none());
    assert!(schedule.window(Rank(5)).is_some());
    assert!(!schedule.claim_open(Rank(6), 10_000));
}

#[test]
fn each_rank_window_opens_where_the_one_before_it_closes() {
    let schedule = schedule();
    let first = schedule
        .window(Rank::FIRST)
        .expect("rank one holds a window");
    let second = schedule.window(Rank(2)).expect("rank two holds a window");
    assert_eq!(first.closes_ms, second.opens_ms);
    assert!(first.holds(first.opens_ms));
    assert!(!first.holds(first.closes_ms));
}

#[test]
fn the_last_rank_lets_the_slot_pass_to_nothing() {
    let schedule = schedule();
    assert_eq!(schedule.next_rank(Rank::FIRST), Some(Rank(2)));
    assert_eq!(schedule.next_rank(Rank(4)), Some(Rank(5)));
    assert_eq!(schedule.next_rank(Rank(5)), None);
}

#[test]
fn a_shorter_timeout_hands_over_sooner() {
    let quick = SlotSchedule::new(Slot(1), 0, AuthoringPolicy::new(200, 3));
    assert_eq!(quick.rank_at(0), Some(Rank::FIRST));
    assert_eq!(quick.rank_at(199), Some(Rank::FIRST));
    assert_eq!(quick.rank_at(200), Some(Rank(2)));
    assert_eq!(quick.rank_at(400), Some(Rank(3)));
    assert_eq!(quick.rank_at(600), None);
    assert_eq!(quick.closes_ms(), 600);
}

#[test]
fn a_tracker_reads_back_its_schedule() {
    let tracker = FallbackTracker::new(schedule());
    assert_eq!(tracker.schedule(), schedule());
}
