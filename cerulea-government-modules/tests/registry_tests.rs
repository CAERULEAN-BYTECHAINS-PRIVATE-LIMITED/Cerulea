use std::collections::BTreeSet;
use cerulea_government_modules::all_modules;

#[test]
fn registers_all_17_distinct_modules() {
    let all = all_modules();
    assert_eq!(all.len(), 17);
    let unique: BTreeSet<&str> = all.iter().map(|m| m.id).collect();
    assert_eq!(unique.len(), 17);
}
