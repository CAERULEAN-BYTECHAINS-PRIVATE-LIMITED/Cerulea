use super::*;

#[test]
fn a_new_message_reports_itself_as_new() {
    let mut set: MessageSet<u32> = MessageSet::with_capacity(4);
    assert!(!set.record(1));
    assert!(set.record(1));
    assert_eq!(set.len(), 1);
    assert!(set.holds(&1));
    assert!(!set.holds(&2));
    assert!(!set.is_empty());
}

#[test]
fn the_set_evicts_at_capacity_and_memory_stays_bounded() {
    let mut set: MessageSet<u32> = MessageSet::with_capacity(16);
    for message in 0..10_000u32 {
        set.record(message);
        assert!(
            set.len() <= 16,
            "the set never holds more than its capacity"
        );
    }
    assert_eq!(set.len(), 16);
    assert_eq!(set.capacity(), 16);
    assert_eq!(set.evictions(), 10_000 - 16);
    // The last sixteen messages remain. Every earlier message is gone.
    for message in 9_984..10_000u32 {
        assert!(set.holds(&message));
    }
    for message in 0..9_984u32 {
        assert!(!set.holds(&message));
    }
}

#[test]
fn the_message_that_went_longest_without_a_hit_goes_first() {
    let mut set: MessageSet<u32> = MessageSet::with_capacity(3);
    set.record(1);
    set.record(2);
    set.record(3);
    assert_eq!(set.oldest(), Some(&1));
    // A hit on one moves it to the newest position.
    assert!(set.record(1));
    assert_eq!(set.oldest(), Some(&2));
    assert_eq!(set.newest(), Some(&1));
    set.record(4);
    assert!(!set.holds(&2), "the oldest entry went first");
    assert!(set.holds(&1));
    assert!(set.holds(&3));
    assert!(set.holds(&4));
}

#[test]
fn a_hit_leaves_the_length_unchanged() {
    let mut set: MessageSet<u32> = MessageSet::with_capacity(8);
    for message in 0..5u32 {
        set.record(message);
    }
    for _ in 0..100 {
        assert!(set.record(2));
    }
    assert_eq!(set.len(), 5);
    assert_eq!(set.evictions(), 0);
}

#[test]
fn the_evicted_slots_return_to_use() {
    let mut set: MessageSet<u32> = MessageSet::with_capacity(4);
    for message in 0..40u32 {
        set.record(message);
    }
    // Four live slots serve forty messages, so the store holds four keys.
    assert_eq!(set.len(), 4);
    assert_eq!(set.keys.len(), 4);
}

#[test]
fn a_capacity_of_zero_rises_to_one() {
    let mut set: MessageSet<u32> = MessageSet::with_capacity(0);
    assert_eq!(set.capacity(), 1);
    set.record(1);
    set.record(2);
    assert_eq!(set.len(), 1);
    assert!(set.holds(&2));
    assert!(!set.holds(&1));
}

#[test]
fn the_set_forgets_everything_on_request() {
    let mut set: MessageSet<u32> = MessageSet::with_capacity(4);
    set.record(1);
    set.record(2);
    set.clear();
    assert!(set.is_empty());
    assert_eq!(set.oldest(), None);
    assert_eq!(set.newest(), None);
    assert!(!set.record(1), "a cleared set treats the message as new");
}

#[test]
fn the_default_capacity_holds_its_stated_value() {
    let set: MessageSet<u32> = MessageSet::new();
    assert_eq!(set.capacity(), DEFAULT_MESSAGE_CAPACITY);
    let fallback: MessageSet<u32> = MessageSet::default();
    assert_eq!(fallback.capacity(), DEFAULT_MESSAGE_CAPACITY);
}

#[test]
fn the_set_holds_a_hash_shaped_key() {
    let mut set: MessageSet<[u8; 32]> = MessageSet::with_capacity(2);
    assert!(!set.record([1u8; 32]));
    assert!(set.record([1u8; 32]));
    assert!(!set.record([2u8; 32]));
    assert!(!set.record([3u8; 32]));
    assert!(!set.holds(&[1u8; 32]));
    assert_eq!(set.len(), 2);
}

#[test]
fn a_single_slot_set_holds_the_last_message() {
    let mut set: MessageSet<u32> = MessageSet::with_capacity(1);
    for message in 0..50u32 {
        set.record(message);
        assert_eq!(set.len(), 1);
        assert!(set.holds(&message));
    }
    assert_eq!(set.evictions(), 49);
}
