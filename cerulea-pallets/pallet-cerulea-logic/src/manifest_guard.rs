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

    #[test]
    fn guard_enforces_exact_prefix_and_full_key_ranges() {
        let manifest = AccessManifest {
            action: ActionId::new("span_action"),
            reads: alloc::vec![
                AccessEntry {
                    collection: CollectionId::new("exact_col"),
                    range: KeyRange::Exact(b"key_1".to_vec()),
                },
                AccessEntry {
                    collection: CollectionId::new("prefix_col"),
                    range: KeyRange::Prefix(b"dept_".to_vec()),
                },
            ],
            writes: alloc::vec![AccessEntry {
                collection: CollectionId::new("full_col"),
                range: KeyRange::Full,
            }],
            class: TransactionClass::Standard,
        };

        let mut guard = ManifestGuard::new(&manifest);
        assert!(guard.check_read(&CollectionId::new("exact_col"), &KeyRange::Exact(b"key_1".to_vec())));
        assert!(guard.check_read(&CollectionId::new("prefix_col"), &KeyRange::Exact(b"dept_finance".to_vec())));
        assert!(guard.check_write(&CollectionId::new("full_col"), &KeyRange::Exact(b"anything".to_vec())));
        assert!(guard.verdict().is_ok());

        // Out-of-prefix read latches sticky refusal
        assert!(!guard.check_read(&CollectionId::new("prefix_col"), &KeyRange::Exact(b"other_key".to_vec())));
        let err = guard.verdict().expect_err("sticky refusal recorded");
        assert_eq!(err.operation, "read");
        assert_eq!(err.collection, "prefix_col");

        // Subsequent undeclared write does not overwrite the original breach verdict
        assert!(!guard.check_write(&CollectionId::new("exact_col"), &KeyRange::Exact(b"key_1".to_vec())));
        let still = guard.verdict().expect_err("first breach retained");
        assert_eq!(still.operation, "read");
        assert_eq!(still.collection, "prefix_col");
    }

    #[test]
    fn undeclared_write_aborts_even_when_read_was_declared() {
        crate::mock::new_test_ext().execute_with(|| {
            let manifest = AccessManifest {
                action: ActionId::new("read_only_action"),
                reads: alloc::vec![AccessEntry {
                    collection: CollectionId::new("records"),
                    range: KeyRange::Full,
                }],
                writes: alloc::vec![],
                class: TransactionClass::Routine,
            };

            let res = run_guarded_in_domain(&manifest, |guard| {
                assert!(guard.check_read(&CollectionId::new("records"), &KeyRange::Exact(b"r1".to_vec())));
                let _ignored = guard.check_write(&CollectionId::new("records"), &KeyRange::Exact(b"r1".to_vec()));
                Ok(())
            });
            assert!(res.is_err());
        });
    }
}
