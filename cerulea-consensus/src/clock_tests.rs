use super::*;

#[test]
fn the_offset_reads_from_its_text() {
    assert_eq!(parse_offset(None), 0);
    assert_eq!(parse_offset(Some("30000")), 30_000);
    assert_eq!(parse_offset(Some(" -1500 ")), -1_500);
    assert_eq!(parse_offset(Some("soon")), 0);
}

#[test]
fn a_release_build_applies_no_offset() {
    assert_eq!(applied_offset(Some("30000"), true), 30_000);
    assert_eq!(applied_offset(Some("30000"), false), 0);
    assert_eq!(applied_offset(None, true), 0);
}

#[test]
fn the_offset_moves_the_clock_both_ways() {
    assert_eq!(shifted(1_000, 30_000), 31_000);
    assert_eq!(shifted(1_000, -400), 600);
    assert_eq!(shifted(100, -400), 0);
    assert_eq!(shifted(u64::MAX, 1), u64::MAX);
}

#[test]
fn a_moment_before_the_epoch_reads_zero() {
    let before = UNIX_EPOCH - std::time::Duration::from_secs(5);
    assert_eq!(since_epoch(before), 0);
    let after = UNIX_EPOCH + std::time::Duration::from_millis(1_234);
    assert_eq!(since_epoch(after), 1_234);
}

#[test]
fn the_clock_reads_close_to_the_system_clock() {
    let system = system_ms();
    let cerulea = now_ms();
    let offset = offset_ms();
    let expected = shifted(system, offset);
    assert!(cerulea.abs_diff(expected) < 1_000);
}
