use super::*;

/// The fatal standing the sync layer reports for a peer that disconnects
/// with a request in flight after its backoffs.
const FATAL: i32 = i32::MIN;

#[test]
fn a_reserved_peer_in_good_standing_is_left_alone() {
    let mut keeper = ReservedPeerKeeper::new();
    let now = Instant::now();
    assert_eq!(keeper.observe(&1u8, 0, now), None);
    assert_eq!(keeper.observe(&1u8, BANNED_THRESHOLD, now), None);
    assert_eq!(keeper.restores(&1u8), 0);
}

#[test]
fn a_banned_reserved_peer_is_restored_after_its_wait() {
    let mut keeper = ReservedPeerKeeper::new();
    let start = Instant::now();
    // The ban is seen; the first wait is one second.
    assert_eq!(keeper.observe(&1u8, FATAL, start), None);
    assert_eq!(
        keeper.observe(&1u8, FATAL, start + Duration::from_millis(500)),
        None
    );
    let change = keeper
        .observe(&1u8, FATAL, start + FIRST_BACKOFF)
        .expect("the peer is restored after one second");
    // The change brings the standing back to zero, out of the ban.
    assert_eq!(FATAL.saturating_add(change), -1);
    assert!(FATAL.saturating_add(change) >= BANNED_THRESHOLD);
    assert_eq!(keeper.restores(&1u8), 1);
}

#[test]
fn a_peer_banned_again_and_again_waits_longer_each_time() {
    let mut keeper = ReservedPeerKeeper::new();
    let mut now = Instant::now();
    let mut waits = Vec::new();
    for _ in 0..9 {
        let seen = now;
        assert_eq!(keeper.observe(&1u8, FATAL, seen), None);
        let wait = backoff_after(keeper.restores(&1u8));
        assert_eq!(
            keeper.observe(&1u8, FATAL, seen + wait - Duration::from_millis(1)),
            None
        );
        assert!(keeper.observe(&1u8, FATAL, seen + wait).is_some());
        waits.push(wait.as_secs());
        now = seen + wait + Duration::from_secs(1);
    }
    assert_eq!(waits, vec![1, 2, 4, 8, 16, 32, 60, 60, 60]);
}

#[test]
fn a_long_quiet_spell_starts_the_wait_again_at_its_shortest() {
    let mut keeper = ReservedPeerKeeper::new();
    let start = Instant::now();
    keeper.observe(&1u8, FATAL, start);
    keeper.observe(&1u8, FATAL, start + Duration::from_secs(1));
    keeper.observe(&1u8, FATAL, start + Duration::from_secs(2));
    keeper.observe(&1u8, FATAL, start + Duration::from_secs(4));
    assert_eq!(keeper.restores(&1u8), 2);
    // Good standing for less than the quiet spell keeps the count.
    keeper.observe(&1u8, 0, start + Duration::from_secs(60));
    assert_eq!(keeper.restores(&1u8), 2);
    // Good standing for the quiet spell resets it.
    keeper.observe(&1u8, 0, start + Duration::from_secs(4) + QUIET_RESET);
    assert_eq!(keeper.restores(&1u8), 0);
}

#[test]
fn peers_keep_separate_waits() {
    let mut keeper = ReservedPeerKeeper::new();
    let start = Instant::now();
    keeper.observe(&1u8, FATAL, start);
    assert!(keeper.observe(&1u8, FATAL, start + FIRST_BACKOFF).is_some());
    // The second peer starts its own first wait.
    assert_eq!(keeper.observe(&2u8, FATAL, start + FIRST_BACKOFF), None);
    assert!(keeper
        .observe(&2u8, FATAL, start + FIRST_BACKOFF * 2)
        .is_some());
    assert_eq!(keeper.restores(&1u8), 1);
    assert_eq!(keeper.restores(&2u8), 1);
}

#[test]
fn the_wait_saturates_at_one_minute() {
    assert_eq!(backoff_after(0), Duration::from_secs(1));
    assert_eq!(backoff_after(5), Duration::from_secs(32));
    assert_eq!(backoff_after(6), Duration::from_secs(60));
    assert_eq!(backoff_after(40), MAX_BACKOFF);
}
