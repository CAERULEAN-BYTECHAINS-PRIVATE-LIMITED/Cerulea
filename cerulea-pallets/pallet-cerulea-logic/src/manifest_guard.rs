//! Sticky `ManifestGuard` and domain-runner verdict enforcement (`AMF-004`, `AMF-005`).
//!
//! Even if a transaction or contract body catches a guard refusal as a value
//! and reports success, [`ManifestGuard::verdict`] retains the refusal so the
//! domain runner aborts that transaction alone and rolls back its writes.

use alloc::string::String;
use cerulea_blueprint::{
    actions::AccessManifest,
    collections::KeyRange,
    types::CollectionId,
};
use frame_support::storage::with_storage_layer;
use sp_runtime::DispatchError;

/// Sticky refusal recorded when a state access breaches an `AccessManifest`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ManifestBreachVerdict {
    pub operation: &'static str,
    pub collection: String,
}

/// Runtime guard that tracks every read and write against an [`AccessManifest`].
pub struct ManifestGuard<'a> {
    manifest: &'a AccessManifest,
    verdict: Result<(), ManifestBreachVerdict>,
}

impl<'a> ManifestGuard<'a> {
    /// Construct a new guard bound to the admitted [`AccessManifest`].
    pub fn new(manifest: &'a AccessManifest) -> Self {
        Self {
            manifest,
            verdict: Ok(()),
        }
    }

    /// Check a read access against the manifest. Records a sticky breach on refusal.
    pub fn check_read(&mut self, collection: &CollectionId, range: &KeyRange) -> bool {
        if self.manifest.admits_read(collection, range) {
            true
        } else {
            if self.verdict.is_ok() {
                self.verdict = Err(ManifestBreachVerdict {
                    operation: "read",
                    collection: alloc::string::ToString::to_string(collection.as_str()),
                });
            }
            false
        }
    }

    /// Check a write access against the manifest. Records a sticky breach on refusal.
    pub fn check_write(&mut self, collection: &CollectionId, range: &KeyRange) -> bool {
        if self.manifest.admits_write(collection, range) {
            true
        } else {
            if self.verdict.is_ok() {
                self.verdict = Err(ManifestBreachVerdict {
                    operation: "write",
                    collection: alloc::string::ToString::to_string(collection.as_str()),
                });
            }
            false
        }
    }

    /// Read the authoritative verdict held by the guard (`AMF-005`).
    pub fn verdict(&self) -> Result<(), &ManifestBreachVerdict> {
        self.verdict.as_ref().map(|_| ())
    }
}

/// Domain runner helper (`AMF-004`, `AMF-005`): executes `body` inside an isolated
/// storage layer, then inspects `guard.verdict()`. Even if `body` returns `Ok(val)`,
/// any recorded manifest breach aborts the transaction and rolls back all writes.
pub fn run_guarded_in_domain<R, F>(
    manifest: &AccessManifest,
    body: F,
) -> Result<R, DispatchError>
where
    F: FnOnce(&mut ManifestGuard<'_>) -> Result<R, DispatchError>,
{
    with_storage_layer(|| {
        let mut guard = ManifestGuard::new(manifest);
        let result = body(&mut guard);
        if guard.verdict().is_err() {
            return Err(DispatchError::Other(
                "AccessManifest breach recorded by ManifestGuard; transaction writes rolled back.",
            ));
        }
        result
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use cerulea_blueprint::{
        actions::{AccessEntry, TransactionClass},
        types::ActionId,
    };

    #[test]
    fn swallowed_guard_refusal_still_aborts_in_domain() {
        crate::mock::new_test_ext().execute_with(|| {
            let manifest = AccessManifest {
                action: ActionId::new("guarded_action"),
                reads: alloc::vec![AccessEntry {
                    collection: CollectionId::new("allowed"),
                    range: KeyRange::Exact(b"k1".to_vec()),
                }],
                writes: alloc::vec![],
                class: TransactionClass::Routine,
            };

            // Even when the body catches `false` and returns `Ok(42)`, `run_guarded_in_domain`
            // must detect the sticky verdict and return `Err`.
            let res = run_guarded_in_domain(&manifest, |guard| {
                let _swallowed = guard.check_read(
                    &CollectionId::new("forbidden"),
                    &KeyRange::Exact(b"k1".to_vec()),
                );
                Ok(42u32)
            });
            assert!(res.is_err());
        });
    }
}
