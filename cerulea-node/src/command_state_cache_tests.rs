use super::{state_cache_bytes, state_cache_flag_passed, STATE_CACHE_BYTES};

#[test]
fn the_cerulea_bound_applies_where_the_operator_passes_no_figure() {
    assert_eq!(
        state_cache_bytes(false, Some(1024 * 1024 * 1024)),
        Some(STATE_CACHE_BYTES)
    );
    assert_eq!(state_cache_bytes(false, None), Some(STATE_CACHE_BYTES));
    assert_eq!(STATE_CACHE_BYTES, 134_217_728);
}

#[test]
fn a_figure_the_operator_passed_stands() {
    assert_eq!(state_cache_bytes(true, Some(64 << 20)), Some(64 << 20));
    assert_eq!(state_cache_bytes(true, Some(0)), Some(0));
    assert_eq!(state_cache_bytes(true, None), None);
}

#[test]
fn the_flag_is_read_in_both_spellings() {
    let args = |list: &[&str]| list.iter().map(|part| part.to_string()).collect::<Vec<_>>();
    assert!(state_cache_flag_passed(args(&[
        "cerulea-node",
        "--trie-cache-size",
        "67108864"
    ])));
    assert!(state_cache_flag_passed(args(&[
        "cerulea-node",
        "--trie-cache-size=67108864"
    ])));
    assert!(!state_cache_flag_passed(args(&[
        "cerulea-node",
        "--validator"
    ])));
    assert!(!state_cache_flag_passed(args(&[])));
}
