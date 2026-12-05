//! Real `wasmtime`-backed WebAssembly contract substrate with `ManifestGuard` enforcement (`AMF-006`, `SEC-002`).
//!
//! Every host-level state read/write made by a WASM module passes through
//! [`cerulea_consensus::engines::manifest_guard::ManifestGuard`]. Any access
//! outside the declared `AccessManifest` traps and aborts the transaction.

use cerulea_consensus::engines::execution::meter::ResourceLimits;
use cerulea_consensus::engines::manifest::AccessManifest;
use cerulea_consensus::engines::manifest_guard::{ManifestGuard, MemoryStateStore};
use cerulea_consensus::engines::CollectionId;
use wasmtime::{Caller, Config, Engine, Linker, Module, Store};

/// Result of executing a WASM contract on the `wasmtime` substrate.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct WasmExecutionOutcome {
    pub exit_code: i32,
    pub fuel_consumed: u64,
}

/// Errors raised by the `wasmtime` substrate.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum WasmSubstrateError {
    CompileFailed(String),
    InstantiateFailed(String),
    ExecutionTrapped(String),
    ManifestViolation(String),
}

struct HostState {
    store: MemoryStateStore,
    manifest: AccessManifest,
    #[allow(dead_code)]
    limits: ResourceLimits,
    manifest_fault: Option<String>,
}

/// Execute a WASM module's `call` export in a fuel-metered `wasmtime` sandbox,
/// enforcing `AccessManifest` on all host state reads and writes (`AMF-006`).
pub fn execute_wasm_with_manifest(
    wasm_bytes: &[u8],
    manifest: AccessManifest,
    initial_state: MemoryStateStore,
    fuel_limit: u64,
) -> Result<(WasmExecutionOutcome, MemoryStateStore), WasmSubstrateError> {
    let mut config = Config::new();
    config.consume_fuel(true);
    let engine = Engine::new(&config).map_err(|e| WasmSubstrateError::CompileFailed(e.to_string()))?;
    let module = Module::new(&engine, wasm_bytes)
        .map_err(|e| WasmSubstrateError::CompileFailed(e.to_string()))?;

    let host_state = HostState {
        store: initial_state,
        manifest,
        limits: ResourceLimits::standard(),
        manifest_fault: None,
    };
    let mut store = Store::new(&engine, host_state);
    store
        .add_fuel(fuel_limit)
        .map_err(|e| WasmSubstrateError::InstantiateFailed(e.to_string()))?;

    let mut linker: Linker<HostState> = Linker::new(&engine);

    // Host function: cerulea_state_write(col_byte: i32, key_byte: i32, val_byte: i32) -> i32
    linker
        .func_wrap(
            "env",
            "cerulea_state_write",
            |mut caller: Caller<'_, HostState>, col_byte: i32, key_byte: i32, val_byte: i32| -> i32 {
                let col: CollectionId = CollectionId([col_byte as u8; 16]);
                let key = [key_byte as u8];
                let val = vec![val_byte as u8];
                let data = caller.data_mut();
                let mut guard = ManifestGuard::new(&data.manifest, &mut data.store);
                match guard.write(&col, &key, val) {
                    Ok(()) => 0,
                    Err(err) => {
                        data.manifest_fault = Some(err.to_string());
                        -1
                    }
                }
            },
        )
        .map_err(|e| WasmSubstrateError::InstantiateFailed(e.to_string()))?;

    // Host function: cerulea_state_read(col_byte: i32, key_byte: i32) -> i32
    linker
        .func_wrap(
            "env",
            "cerulea_state_read",
            |mut caller: Caller<'_, HostState>, col_byte: i32, key_byte: i32| -> i32 {
                let col: CollectionId = CollectionId([col_byte as u8; 16]);
                let key = [key_byte as u8];
                let data = caller.data_mut();
                let mut guard = ManifestGuard::new(&data.manifest, &mut data.store);
                match guard.read(&col, &key) {
                    Ok(Some(v)) => v.first().copied().unwrap_or(0) as i32,
                    Ok(None) => 0,
                    Err(err) => {
                        data.manifest_fault = Some(err.to_string());
                        -1
                    }
                }
            },
        )
        .map_err(|e| WasmSubstrateError::InstantiateFailed(e.to_string()))?;

    let instance = linker
        .instantiate(&mut store, &module)
        .map_err(|e| WasmSubstrateError::InstantiateFailed(e.to_string()))?;

    let call_fn = instance
        .get_typed_func::<(), i32>(&mut store, "call")
        .map_err(|e| WasmSubstrateError::InstantiateFailed(e.to_string()))?;

    let exit_code = call_fn
        .call(&mut store, ())
        .map_err(|e| WasmSubstrateError::ExecutionTrapped(e.to_string()))?;

    let fuel_consumed = store.fuel_consumed().unwrap_or(0);
    let data = store.into_data();

    // AMF-005 / AMF-006: Even if the WASM body ignored a guard refusal and returned 0,
    // the recorded manifest fault aborts the transaction.
    if let Some(fault) = data.manifest_fault {
        return Err(WasmSubstrateError::ManifestViolation(fault));
    }

    Ok((
        WasmExecutionOutcome {
            exit_code,
            fuel_consumed,
        },
        data.store,
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use cerulea_consensus::engines::manifest::CollectionAccess;
    use cerulea_consensus::engines::manifest_guard::StateAccess;
    use cerulea_consensus::engines::TransactionClass;

    // Minimal WASM module exporting `call() -> i32` that calls `env.cerulea_state_write(1, 2, 99)`.
    fn wasm_write_module() -> Vec<u8> {
        vec![
            0x00, 0x61, 0x73, 0x6d, // magic: \0asm
            0x01, 0x00, 0x00, 0x00, // version: 1
            // Type section (id 1): 2 types
            0x01, 0x0b, 0x02,
            0x60, 0x03, 0x7f, 0x7f, 0x7f, 0x01, 0x7f, // type 0: (i32, i32, i32) -> i32
            0x60, 0x00, 0x01, 0x7f,                   // type 1: () -> i32
            // Import section (id 2): env.cerulea_state_write : func type 0
            0x02, 0x1b, 0x01,
            0x03, b'e', b'n', b'v',
            0x13, b'c', b'e', b'r', b'u', b'l', b'e', b'a', b'_', b's', b't', b'a', b't', b'e', b'_', b'w', b'r', b'i', b't', b'e',
            0x00, 0x00,
            // Function section (id 3): 1 func of type 1
            0x03, 0x02, 0x01, 0x01,
            // Export section (id 7): "call" -> func 1
            0x07, 0x08, 0x01, 0x04, b'c', b'a', b'l', b'l', 0x00, 0x01,
            // Code section (id 10): body of func 1
            0x0a, 0x0d, 0x01,
            0x0b, 0x00,             // body size 11, 0 locals
            0x41, 0x01,             // i32.const 1 (collection)
            0x41, 0x02,             // i32.const 2 (key)
            0x41, 0xe3, 0x00,       // i32.const 99 (value, signed LEB128)
            0x10, 0x00,             // call 0
            0x0b,                   // end
        ]
    }

    #[test]
    fn wasmtime_executes_and_persists_when_manifest_allows_write() {
        let mut manifest = AccessManifest::new(TransactionClass::Routine);
        manifest
            .writes
            .try_push(CollectionAccess::exact([1u8; 32], &[2u8]))
            .unwrap();

        let (outcome, state) = execute_wasm_with_manifest(
            &wasm_write_module(),
            manifest,
            MemoryStateStore::new(),
            100_000,
        )
        .expect("wasmtime succeeds within manifest");

        assert_eq!(outcome.exit_code, 0);
        assert!(outcome.fuel_consumed > 0);
        assert_eq!(state.read(&[1u8; 32], &[2u8]), Some(vec![99u8]));
    }

    #[test]
    fn wasmtime_aborts_on_undeclared_write() {
        let manifest = AccessManifest::new(TransactionClass::Routine);
        let err = execute_wasm_with_manifest(
            &wasm_write_module(),
            manifest,
            MemoryStateStore::new(),
            100_000,
        )
        .unwrap_err();

        assert!(matches!(err, WasmSubstrateError::ManifestViolation(_)));
    }
}
