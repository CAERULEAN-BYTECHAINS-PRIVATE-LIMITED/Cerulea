use std::collections::BTreeSet;
use cerulea_enterprise_modules::all_modules;

#[test]
fn registers_all_90_distinct_modules() {
    let all = all_modules();
    assert_eq!(all.len(), 90);
    let unique: BTreeSet<&str> = all.iter().map(|m| m.id).collect();
    assert_eq!(unique.len(), 90);
}
