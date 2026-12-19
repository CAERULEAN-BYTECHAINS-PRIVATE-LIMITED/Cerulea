use super::registry_seal_key;
use pallet_cerulea_registry::keys::ValidatorKeySet;
use sp_core::{ed25519, sr25519, Pair};
use sp_keystore::Keystore;

/// A node holding both keys in either file order signs votes that verify
/// against the seal key the registry names.
#[test]
fn a_node_holding_both_keys_signs_with_the_registry_seal_key() {
    let folder = tempfile::tempdir().unwrap();
    let keystore = sc_keystore::LocalKeystore::open(folder.path(), None).unwrap();
    let seed = "//Cerulea//order";
    let seal = ed25519::Pair::from_string(seed, None).unwrap().public();
    let draw = sr25519::Pair::from_string(seed, None).unwrap().public();

    // The earlier layout kept both keys under one key type.
    keystore
        .insert(crate::CERULEA_KEY_TYPE, seed, draw.as_ref())
        .unwrap();
    keystore
        .insert(crate::CERULEA_KEY_TYPE, seed, seal.as_ref())
        .unwrap();
    let listed = keystore.ed25519_public_keys(crate::CERULEA_KEY_TYPE);
    assert_eq!(listed.len(), 2, "the file keystore lists both keys");
    assert!(listed.contains(&seal));
    assert!(listed.iter().any(|key| key.0 == draw.0));

    let account = [42u8; 32];
    let registry = vec![
        ([200u8; 32], ValidatorKeySet::new([7u8; 32], [8u8; 32])),
        (account, ValidatorKeySet::new(draw.0, seal.0)),
    ];
    let reversed: Vec<_> = listed.iter().rev().copied().collect();
    for keys in [listed, reversed] {
        let (named, key) =
            registry_seal_key(&keys, &registry).expect("the registry names the key");
        assert_eq!(named, account);
        assert_eq!(key, seal);

        let payload = b"Cerulea vote payload";
        let signature = keystore
            .ed25519_sign(crate::CERULEA_KEY_TYPE, &key, payload)
            .unwrap()
            .expect("the keystore signs with the seal key");
        assert!(ed25519::Pair::verify(&signature, payload, &seal));
    }
}

/// A node the registry names no seal key for signs nothing.
#[test]
fn a_node_outside_the_registry_selects_no_key() {
    let seal = ed25519::Pair::from_string("//Cerulea//outside", None)
        .unwrap()
        .public();
    let registry = vec![([1u8; 32], ValidatorKeySet::new([2u8; 32], [3u8; 32]))];
    assert!(registry_seal_key(&[seal], &registry).is_none());
}
