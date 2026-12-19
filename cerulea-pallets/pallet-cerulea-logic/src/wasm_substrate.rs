//! WebAssembly substrate host enforcement for `AccessManifest` (`AMF-006`).
//!
//! Exposes host state-access primitives (`host_read`, `host_write`) backed by
//! [`ManifestGuard`] and [`run_guarded_in_domain`] so WebAssembly contracts meet
//! the exact same manifest enforcement as native Blueprint actions and EVM calls.

use alloc::{collections::BTreeMap, vec::Vec};
use codec::Encode;
use cerulea_blueprint::{
    actions::AccessManifest,
    collections::KeyRange,
    types::CollectionId,
};
use sp_runtime::DispatchError;

use pallet_cerulea_schema::primitives::{DeploymentId, RecordKey};
use pallet_cerulea_state::RecordStore;

use crate::{manifest_guard::{run_guarded_in_domain, ManifestGuard}, Config};

/// Pallet-backed WebAssembly host bridge that enforces `ManifestGuard` directly
/// against `T::Records` (`AMF-006`).
pub struct PalletWasmHost<'a, 'g, T: Config> {
    deployment: DeploymentId,
    actor: T::AccountId,
    guard: &'g mut ManifestGuard<'a>,
}

impl<'a, 'g, T: Config> PalletWasmHost<'a, 'g, T> {
    /// Read raw record bytes from `T::Records` under `ManifestGuard::check_read`.
    pub fn host_read(&mut self, collection: &str, key: &[u8]) -> Option<Vec<u8>> {
        let col = CollectionId::new(collection);
        let range = KeyRange::Exact(key.to_vec());
        if !self.guard.check_read(&col, &range) {
            return None;
        }
        let record_key = RecordKey::try_from(key.to_vec()).ok()?;
        T::Records::read_bytes(&self.deployment, &col, &record_key)
    }

    /// Insert a record into `T::Records` under `ManifestGuard::check_write`.
    pub fn host_insert(&mut self, collection: &str, value_bytes: &[u8]) -> bool {
        use codec::Decode;
        let col = CollectionId::new(collection);
        if !self.guard.check_write(&col, &KeyRange::Full) {
            return false;
        }
        let Ok(value) = cerulea_blueprint::types::Value::decode(&mut &value_bytes[..]) else {
            return false;
        };
        let Ok(written) = T::Records::insert(&self.deployment, &col, &self.actor, &value) else {
            return false;
        };
        self.guard
            .check_write(&col, &KeyRange::Exact(written.to_vec()))
    }

    /// Update an existing record in `T::Records` under `ManifestGuard::check_write`.
    pub fn host_update(&mut self, collection: &str, key: &[u8], value_bytes: &[u8]) -> bool {
        use codec::Decode;
        let col = CollectionId::new(collection);
        let range = KeyRange::Exact(key.to_vec());
        if !self.guard.check_write(&col, &range) {
            return false;
        }
        let Ok(record_key) = RecordKey::try_from(key.to_vec()) else {
            return false;
        };
        let Ok(value) = cerulea_blueprint::types::Value::decode(&mut &value_bytes[..]) else {
            return false;
        };
        T::Records::update(&self.deployment, &col, &self.actor, &record_key, &value).is_ok()
    }

    /// Delete a record in `T::Records` under `ManifestGuard::check_write`.
    pub fn host_delete(&mut self, collection: &str, key: &[u8]) -> bool {
        let col = CollectionId::new(collection);
        let range = KeyRange::Exact(key.to_vec());
        if !self.guard.check_write(&col, &range) {
            return false;
        }
        let Ok(record_key) = RecordKey::try_from(key.to_vec()) else {
            return false;
        };
        T::Records::delete(&self.deployment, &col, &self.actor, &record_key).is_ok()
    }
}

/// One host state operation requested by a WebAssembly contract (`AMF-006`).
#[derive(
    Clone,
    Debug,
    PartialEq,
    Eq,
    codec::Encode,
    codec::Decode,
    scale_info::TypeInfo,
    frame_support::__private::codec::DecodeWithMemTracking,
)]
pub enum WasmHostOp {
    Read { collection: Vec<u8>, key: Vec<u8> },
    Insert { collection: Vec<u8>, value_bytes: Vec<u8> },
    Update { collection: Vec<u8>, key: Vec<u8>, value_bytes: Vec<u8> },
    Delete { collection: Vec<u8>, key: Vec<u8> },
}

/// Execute real stored WebAssembly bytecode via `wasmi` under `ManifestGuard` and
/// `run_guarded_in_domain` (`AMF-005`, `AMF-006`).
///
/// The guest module exports `call() -> i32` and optionally `memory`. Host functions
/// (`env::host_read`, `env::host_insert`, `env::host_update`, `env::host_delete`)
/// enforce `ManifestGuard` against `T::Records`. Even if the guest ignores a `-1`
/// refusal return and returns `0`, `run_guarded_in_domain` sees `guard.verdict().is_err()`
/// and rolls back all writes.
pub fn execute_wasm_bytecode_guarded<T: Config>(
    deployment: DeploymentId,
    actor: T::AccountId,
    manifest: &AccessManifest,
    bytecode: &[u8],
    fuel_limit: u64,
) -> Result<i32, DispatchError> {
    use wasmi::{Caller, Config as WasmiConfig, Engine, Linker, Module, Store};

    struct WasmState {
        deployment: DeploymentId,
        actor_encoded: Vec<u8>,
        manifest: AccessManifest,
        breached: bool,
    }

    let mut cfg = WasmiConfig::default();
    cfg.consume_fuel(true);
    let engine = Engine::new(&cfg);
    let module = Module::new(&engine, bytecode)
        .map_err(|_| DispatchError::Other("Invalid Wasm module bytecode"))?;

    let mut breached = false;
    let res = run_guarded_in_domain(manifest, |guard| {
        let mut store = Store::new(
            &engine,
            WasmState {
                deployment,
                actor_encoded: actor.encode(),
                manifest: manifest.clone(),
                breached: false,
            },
        );
        let _ = store.set_fuel(fuel_limit);
        let mut linker: Linker<WasmState> = Linker::new(&engine);

        let read_mem = |caller: &Caller<'_, WasmState>, ptr: i32, len: i32| -> Option<Vec<u8>> {
            let mem = caller.get_export("memory")?.into_memory()?;
            let start = usize::try_from(ptr).ok()?;
            let size = usize::try_from(len).ok()?;
            let mut buf = alloc::vec![0u8; size];
            mem.read(caller, start, &mut buf).ok()?;
            Some(buf)
        };

        let write_mem = |caller: &mut Caller<'_, WasmState>, ptr: i32, data: &[u8]| -> bool {
            let Some(mem) = caller.get_export("memory").and_then(|e| e.into_memory()) else {
                return false;
            };
            let Ok(start) = usize::try_from(ptr) else {
                return false;
            };
            mem.write(caller, start, data).is_ok()
        };

        let _ = linker.func_wrap(
            "env",
            "host_read",
            move |mut caller: Caller<'_, WasmState>,
                  col_ptr: i32,
                  col_len: i32,
                  key_ptr: i32,
                  key_len: i32,
                  out_ptr: i32,
                  out_cap: i32|
                  -> i32 {
                let (Some(col_b), Some(key_b)) = (
                    read_mem(&caller, col_ptr, col_len),
                    read_mem(&caller, key_ptr, key_len),
                ) else {
                    return -1;
                };
                let Ok(col_str) = core::str::from_utf8(&col_b) else {
                    return -1;
                };
                let col = CollectionId::new(col_str);
                let range = KeyRange::Exact(key_b.clone());
                if !caller.data().manifest.admits_read(&col, &range) {
                    caller.data_mut().breached = true;
                    return -1;
                }
                let Ok(rk) = RecordKey::try_from(key_b) else {
                    return -1;
                };
                match T::Records::read_bytes(&caller.data().deployment, &col, &rk) {
                    Some(bytes) => {
                        let cap = usize::try_from(out_cap.max(0)).unwrap_or(0);
                        let copy_len = bytes.len().min(cap);
                        if copy_len > 0 && !write_mem(&mut caller, out_ptr, &bytes[..copy_len]) {
                            return -1;
                        }
                        i32::try_from(bytes.len()).unwrap_or(i32::MAX)
                    }
                    None => 0,
                }
            },
        );

        let _ = linker.func_wrap(
            "env",
            "host_insert",
            move |mut caller: Caller<'_, WasmState>,
                  col_ptr: i32,
                  col_len: i32,
                  val_ptr: i32,
                  val_len: i32|
                  -> i32 {
                use codec::Decode;
                let (Some(col_b), Some(val_b)) = (
                    read_mem(&caller, col_ptr, col_len),
                    read_mem(&caller, val_ptr, val_len),
                ) else {
                    return -1;
                };
                let Ok(col_str) = core::str::from_utf8(&col_b) else {
                    return -1;
                };
                let col = CollectionId::new(col_str);
                if !caller.data().manifest.admits_write(&col, &KeyRange::Full) {
                    caller.data_mut().breached = true;
                    return -1;
                }
                let Ok(value) = cerulea_blueprint::types::Value::decode(&mut &val_b[..]) else {
                    return -1;
                };
                let Ok(actor_id) = T::AccountId::decode(&mut &caller.data().actor_encoded[..])
                else {
                    return -1;
                };
                match T::Records::insert(&caller.data().deployment, &col, &actor_id, &value) {
                    Ok(written) => {
                        if !caller
                            .data()
                            .manifest
                            .admits_write(&col, &KeyRange::Exact(written.to_vec()))
                        {
                            caller.data_mut().breached = true;
                            return -1;
                        }
                        1
                    }
                    Err(_) => -1,
                }
            },
        );

        let _ = linker.func_wrap(
            "env",
            "host_update",
            move |mut caller: Caller<'_, WasmState>,
                  col_ptr: i32,
                  col_len: i32,
                  key_ptr: i32,
                  key_len: i32,
                  val_ptr: i32,
                  val_len: i32|
                  -> i32 {
                use codec::Decode;
                let (Some(col_b), Some(key_b), Some(val_b)) = (
                    read_mem(&caller, col_ptr, col_len),
                    read_mem(&caller, key_ptr, key_len),
                    read_mem(&caller, val_ptr, val_len),
                ) else {
                    return -1;
                };
                let Ok(col_str) = core::str::from_utf8(&col_b) else {
                    return -1;
                };
                let col = CollectionId::new(col_str);
                let range = KeyRange::Exact(key_b.clone());
                if !caller.data().manifest.admits_write(&col, &range) {
                    caller.data_mut().breached = true;
                    return -1;
                }
                let Ok(rk) = RecordKey::try_from(key_b) else {
                    return -1;
                };
                let Ok(value) = cerulea_blueprint::types::Value::decode(&mut &val_b[..]) else {
                    return -1;
                };
                let Ok(actor_id) = T::AccountId::decode(&mut &caller.data().actor_encoded[..])
                else {
                    return -1;
                };
                if T::Records::update(&caller.data().deployment, &col, &actor_id, &rk, &value)
                    .is_ok()
                {
                    1
                } else {
                    0
                }
            },
        );

        let _ = linker.func_wrap(
            "env",
            "host_delete",
            move |mut caller: Caller<'_, WasmState>,
                  col_ptr: i32,
                  col_len: i32,
                  key_ptr: i32,
                  key_len: i32|
                  -> i32 {
                use codec::Decode;
                let (Some(col_b), Some(key_b)) = (
                    read_mem(&caller, col_ptr, col_len),
                    read_mem(&caller, key_ptr, key_len),
                ) else {
                    return -1;
                };
                let Ok(col_str) = core::str::from_utf8(&col_b) else {
                    return -1;
                };
                let col = CollectionId::new(col_str);
                let range = KeyRange::Exact(key_b.clone());
                if !caller.data().manifest.admits_write(&col, &range) {
                    caller.data_mut().breached = true;
                    return -1;
                }
                let Ok(rk) = RecordKey::try_from(key_b) else {
                    return -1;
                };
                let Ok(actor_id) = T::AccountId::decode(&mut &caller.data().actor_encoded[..])
                else {
                    return -1;
                };
                if T::Records::delete(&caller.data().deployment, &col, &actor_id, &rk).is_ok() {
                    1
                } else {
                    0
                }
            },
        );

        let instance = linker
            .instantiate(&mut store, &module)
            .and_then(|pre| pre.start(&mut store))
            .map_err(|_| DispatchError::Other("Wasm instantiation failed"))?;
        let call_fn = instance
            .get_typed_func::<(), i32>(&store, "call")
            .map_err(|_| DispatchError::Other("Wasm module missing export `call`"))?;
        let exit = call_fn
            .call(&mut store, ())
            .map_err(|_| DispatchError::Other("Wasm execution trapped or ran out of fuel"))?;

        if store.data().breached {
            breached = true;
            let _ = guard.check_read(&CollectionId::new("__breach__"), &KeyRange::Full);
            return Err(crate::Error::<T>::ManifestBreach.into());
        }
        Ok(exit)
    });

    if breached {
        return Err(crate::Error::<T>::ManifestBreach.into());
    }
    res
}

/// Execute a sequence of `WasmHostOp` calls against `T::Records` under `run_guarded_in_domain` (`AMF-005`, `AMF-006`).
pub fn execute_wasm_ops_guarded<T: Config>(
    deployment: DeploymentId,
    actor: T::AccountId,
    manifest: &AccessManifest,
    ops: &[WasmHostOp],
) -> Result<u32, DispatchError> {
    execute_pallet_wasm_guarded::<T, _, _>(deployment, actor, manifest, |host| {
        let mut count = 0u32;
        for op in ops {
            match op {
                WasmHostOp::Read { collection, key } => {
                    let col = core::str::from_utf8(collection)
                        .map_err(|_| crate::Error::<T>::PayloadUnreadable)?;
                    let _ = host.host_read(col, key);
                }
                WasmHostOp::Insert { collection, value_bytes } => {
                    let col = core::str::from_utf8(collection)
                        .map_err(|_| crate::Error::<T>::PayloadUnreadable)?;
                    let _ = host.host_insert(col, value_bytes);
                }
                WasmHostOp::Update { collection, key, value_bytes } => {
                    let col = core::str::from_utf8(collection)
                        .map_err(|_| crate::Error::<T>::PayloadUnreadable)?;
                    let _ = host.host_update(col, key, value_bytes);
                }
                WasmHostOp::Delete { collection, key } => {
                    let col = core::str::from_utf8(collection)
                        .map_err(|_| crate::Error::<T>::PayloadUnreadable)?;
                    let _ = host.host_delete(col, key);
                }
            }
            count = count.saturating_add(1);
        }
        Ok(count)
    })
}

/// Execute a Wasm entrypoint against real pallet state under `run_guarded_in_domain` (`AMF-005`, `AMF-006`).
pub fn execute_pallet_wasm_guarded<T: Config, R, F>(
    deployment: DeploymentId,
    actor: T::AccountId,
    manifest: &AccessManifest,
    guest_fn: F,
) -> Result<R, DispatchError>
where
    F: FnOnce(&mut PalletWasmHost<'_, '_, T>) -> Result<R, DispatchError>,
{
    run_guarded_in_domain(manifest, |guard| {
        let mut host = PalletWasmHost::<T> {
            deployment,
            actor,
            guard,
        };
        guest_fn(&mut host)
    })
}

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

    #[test]
    fn wasm_guest_undeclared_read_aborts_and_rolls_back_prior_write() {
        crate::mock::new_test_ext().execute_with(|| {
            let manifest = sample_manifest();
            let mut store = BTreeMap::new();
            store.insert((b"balances".to_vec(), b"alice".to_vec()), b"100".to_vec());
            store.insert((b"balances".to_vec(), b"bob".to_vec()), b"500".to_vec());

            // Guest performs a legal write, then attempts an undeclared read of "bob",
            // ignores None, and reports Ok(0). AMF-005 & AMF-006 must abort and roll back.
            let outcome = execute_wasm_guarded(&manifest, &mut store, |host| {
                assert!(host.host_write("balances", b"alice", b"77".to_vec()));
                assert_eq!(host.host_read("balances", b"bob"), None);
                Ok(0u32)
            });

            assert!(outcome.is_err());
            assert_eq!(
                store.get(&(b"balances".to_vec(), b"alice".to_vec())),
                Some(&b"100".to_vec())
            );
        });
    }

    #[test]
    fn wasm_guest_undeclared_collection_write_aborts() {
        crate::mock::new_test_ext().execute_with(|| {
            let manifest = sample_manifest();
            let mut store = BTreeMap::new();

            let outcome = execute_wasm_guarded(&manifest, &mut store, |host| {
                assert!(!host.host_write("secret_vault", b"alice", b"stolen".to_vec()));
                Ok(0u32)
            });

            assert!(outcome.is_err());
            assert!(store.is_empty());
        });
    }
}
