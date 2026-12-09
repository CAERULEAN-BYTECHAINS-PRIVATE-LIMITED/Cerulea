//! WebAssembly substrate host enforcement for `AccessManifest` (`AMF-006`).
//!
//! Exposes host state-access primitives (`host_read`, `host_write`) backed by
//! [`ManifestGuard`] and [`run_guarded_in_domain`] so WebAssembly contracts meet
//! the exact same manifest enforcement as native Blueprint actions and EVM calls.

use alloc::{collections::BTreeMap, vec::Vec};
use cerulea_blueprint::{
    actions::AccessManifest,
    collections::KeyRange,
    types::CollectionId,
};
use sp_runtime::DispatchError;

use crate::manifest_guard::{run_guarded_in_domain, ManifestGuard};

/// Host state bridge passed into WebAssembly contract invocations.
pub struct WasmManifestHost<'a, 'g> {
    guard: &'g mut ManifestGuard<'a>,
    store: &'g mut BTreeMap<(Vec<u8>, Vec<u8>), Vec<u8>>,
}

impl<'a, 'g> WasmManifestHost<'a, 'g> {
    /// Perform a manifest-checked state read from the WebAssembly host.
    pub fn host_read(&mut self, collection: &str, key: &[u8]) -> Option<Vec<u8>> {
        let col = CollectionId::new(collection);
        let range = KeyRange::Exact(key.to_vec());
        if !self.guard.check_read(&col, &range) {
            return None;
        }
        self.store
            .get(&(collection.as_bytes().to_vec(), key.to_vec()))
            .cloned()
    }

    /// Perform a manifest-checked state write from the WebAssembly host.
    pub fn host_write(&mut self, collection: &str, key: &[u8], value: Vec<u8>) -> bool {
        let col = CollectionId::new(collection);
        let range = KeyRange::Exact(key.to_vec());
        if !self.guard.check_write(&col, &range) {
            return false;
        }
        self.store
            .insert((collection.as_bytes().to_vec(), key.to_vec()), value);
        true
    }
}

/// Execute a WebAssembly contract entrypoint under `ManifestGuard` (`AMF-005`, `AMF-006`).
///
/// Even if the guest ignores a `false`/`None` host refusal and returns `Ok(0)`,
/// the domain runner reads `guard.verdict()` and rolls back any uncommitted writes.
pub fn execute_wasm_guarded<R, F>(
    manifest: &AccessManifest,
    committed_store: &mut BTreeMap<(Vec<u8>, Vec<u8>), Vec<u8>>,
    guest_fn: F,
) -> Result<R, DispatchError>
where
    F: FnOnce(&mut WasmManifestHost<'_, '_>) -> Result<R, DispatchError>,
{
    let mut staging = committed_store.clone();
    let res = run_guarded_in_domain(manifest, |guard| {
        let mut host = WasmManifestHost {
            guard,
            store: &mut staging,
        };
        guest_fn(&mut host)
    })?;
    *committed_store = staging;
    Ok(res)
}

#[cfg(test)]
mod tests {
    use super::*;
    use cerulea_blueprint::{
        actions::{AccessEntry, TransactionClass},
        types::ActionId,
    };

    fn sample_manifest() -> AccessManifest {
        AccessManifest {
            action: ActionId::new("wasm_transfer"),
            reads: alloc::vec![AccessEntry {
                collection: CollectionId::new("balances"),
                range: KeyRange::Exact(b"alice".to_vec()),
            }],
            writes: alloc::vec![AccessEntry {
                collection: CollectionId::new("balances"),
                range: KeyRange::Exact(b"alice".to_vec()),
            }],
            class: TransactionClass::Financial,
        }
    }

    #[test]
    fn wasm_guest_reporting_success_after_guard_refusal_is_aborted_and_rolled_back() {
        crate::mock::new_test_ext().execute_with(|| {
            let manifest = sample_manifest();
            let mut store = BTreeMap::new();
            store.insert((b"balances".to_vec(), b"alice".to_vec()), b"100".to_vec());

            // Guest writes an allowed key, then attempts an out-of-manifest write to "bob",
            // ignores the false return value, and reports Ok(0) ("success").
            let outcome = execute_wasm_guarded(&manifest, &mut store, |host| {
                assert!(host.host_write("balances", b"alice", b"50".to_vec()));
                let refused = !host.host_write("balances", b"bob", b"999".to_vec());
                assert!(refused);
                Ok(0u32) // Guest tries to report success despite refusal (AMF-005)
            });

            assert!(outcome.is_err());
            // Write to "alice" must have rolled back!
            assert_eq!(
                store.get(&(b"balances".to_vec(), b"alice".to_vec())),
                Some(&b"100".to_vec())
            );
            assert_eq!(store.get(&(b"balances".to_vec(), b"bob".to_vec())), None);
        });
    }

    #[test]
    fn wasm_guest_within_manifest_commits() {
        crate::mock::new_test_ext().execute_with(|| {
            let manifest = sample_manifest();
            let mut store = BTreeMap::new();
            store.insert((b"balances".to_vec(), b"alice".to_vec()), b"100".to_vec());

            let outcome = execute_wasm_guarded(&manifest, &mut store, |host| {
                let cur = host.host_read("balances", b"alice").unwrap();
                assert_eq!(cur, b"100");
                assert!(host.host_write("balances", b"alice", b"200".to_vec()));
                Ok(0u32)
            });

            assert_eq!(outcome, Ok(0u32));
            assert_eq!(
                store.get(&(b"balances".to_vec(), b"alice".to_vec())),
                Some(&b"200".to_vec())
            );
        });
    }
}
