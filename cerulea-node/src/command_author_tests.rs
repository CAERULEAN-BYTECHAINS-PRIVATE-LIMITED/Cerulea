use super::parse_author;
use sp_core::crypto::{AccountId32, Ss58Codec};

#[test]
fn an_ss58_address_and_its_hex_form_read_as_one_account() {
    let account = AccountId32::from([7u8; 32]);
    assert_eq!(parse_author(&account.to_ss58check()), Ok(account.clone()));
    assert_eq!(
        parse_author(&format!("0x{}", hex::encode([7u8; 32]))),
        Ok(account)
    );
}

#[test]
fn other_text_names_the_fix() {
    let fault = parse_author("not an address").expect_err("the text reads as neither form");
    assert!(fault.ends_with("Point the query at a Cerulea node serving the Cerulea interface."));
    let short = parse_author("0x0102").expect_err("two bytes fall short");
    assert!(short.contains("a length other than 32 bytes"));
}
