//! First-party Cerulea APIs write bridge for submitting Blueprints and actions
//! to `cerulea-node` using Cerulea's own runtime and Blueprint crates.

use anyhow::{anyhow, Context, Result};
use cerulea_blueprint::{
    types::{Decimal, Hash32, Identity, ParamName, Timestamp, TypeExpr, Value},
    Blueprint, SubstrateTarget,
};
use clap::{Parser, Subcommand, ValueEnum};

#[derive(Clone, Copy, ValueEnum)]
enum SubstrateArg {
    Native,
    Wasm,
    Evm,
}

impl From<SubstrateArg> for SubstrateTarget {
    fn from(value: SubstrateArg) -> Self {
        match value {
            SubstrateArg::Native => Self::Native,
            SubstrateArg::Wasm => Self::Wasm,
            SubstrateArg::Evm => Self::Evm,
        }
    }
}
use codec::{Decode, Encode};
use frame_support::BoundedVec;
use jsonrpsee::core::client::ClientT;
use jsonrpsee::http_client::HttpClientBuilder;
use jsonrpsee::rpc_params;
use sp_core::crypto::Ss58Codec;
use sp_core::Pair;
use sp_runtime::traits::SaturatedConversion;

#[derive(Parser)]
#[command(name = "cerulea-api-bridge")]
struct BridgeArgs {
    #[command(subcommand)]
    command: BridgeCommand,
}

#[derive(Subcommand)]
enum BridgeCommand {
    /// Declare a Blueprint-owned field for client-side encryption.
    ConfigureSecureField {
        #[arg(long, default_value = "http://127.0.0.1:9944")]
        rpc: String,
        #[arg(long)] deployment: String,
        #[arg(long)] collection: String,
        #[arg(long)] field: String,
        #[arg(long = "holder", required = true)] holders: Vec<String>,
        #[arg(long)] key_commitment: String,
    },
    /// Publish a key envelope that was wrapped on the client.
    PublishSecureFieldKey {
        #[arg(long, default_value = "http://127.0.0.1:9944")]
        rpc: String,
        #[arg(long)] deployment: String,
        #[arg(long)] collection: String,
        #[arg(long)] field: String,
        #[arg(long)] role: String,
        #[arg(long)] epoch: u32,
        #[arg(long)] role_key_commitment: String,
        #[arg(long)] wrapped_key: String,
    },
    /// Read finalized ciphertext and its key epoch without opening it.
    ReadSealedField {
        #[arg(long, default_value = "http://127.0.0.1:9944")]
        rpc: String,
        #[arg(long)] deployment: String,
        #[arg(long)] collection: String,
        #[arg(long)] field: String,
        #[arg(long)] key: Option<String>,
        #[arg(long)] primary: Option<String>,
    },
    /// Read the finalized wrapped content key for one declared role and epoch.
    ReadWrappedFieldKey {
        #[arg(long, default_value = "http://127.0.0.1:9944")]
        rpc: String,
        #[arg(long)] deployment: String,
        #[arg(long)] collection: String,
        #[arg(long)] field: String,
        #[arg(long)] role: String,
        #[arg(long)] epoch: u32,
    },
    /// Freeze a secure field and declare the next key epoch.
    BeginSecureRotation {
        #[arg(long, default_value = "http://127.0.0.1:9944")]
        rpc: String,
        #[arg(long)] deployment: String,
        #[arg(long)] collection: String,
        #[arg(long)] field: String,
        #[arg(long)] next_key_commitment: String,
        #[arg(long = "holder", required = true)] holders: Vec<String>,
    },
    /// Stage one client-reencrypted ciphertext for a pending rotation.
    StageSecureRotationValue {
        #[arg(long, default_value = "http://127.0.0.1:9944")]
        rpc: String,
        #[arg(long)] deployment: String,
        #[arg(long)] collection: String,
        #[arg(long)] field: String,
        #[arg(long)] key: Option<String>,
        #[arg(long)] primary: Option<String>,
        #[arg(long)] sealed: String,
    },
    /// Activate the staged epoch once every record and holder is ready.
    FinishSecureRotation {
        #[arg(long, default_value = "http://127.0.0.1:9944")]
        rpc: String,
        #[arg(long)] deployment: String,
        #[arg(long)] collection: String,
        #[arg(long)] field: String,
    },
    /// Discard a staged rotation and restore writes under the current epoch.
    AbortSecureRotation {
        #[arg(long, default_value = "http://127.0.0.1:9944")]
        rpc: String,
        #[arg(long)] deployment: String,
        #[arg(long)] collection: String,
        #[arg(long)] field: String,
    },
    /// Validate, encode, sign, and submit a canonical on-chain Blueprint.
    InstallBlueprint {
        #[arg(long, default_value = "http://127.0.0.1:9944")]
        rpc: String,
        #[arg(long)]
        input: String,
        #[arg(long, value_enum, default_value = "native")]
        substrate: SubstrateArg,
    },
    /// Migrate an installed Blueprint on-chain to a target schema version (`BLP-003`).
    MigrateBlueprint {
        #[arg(long, default_value = "http://127.0.0.1:9944")]
        rpc: String,
        #[arg(long)]
        deployment: String,
        #[arg(long)]
        target: String,
    },
    /// Select a target for an installed deployment or one declared action.
    SelectSubstrate {
        #[arg(long, default_value = "http://127.0.0.1:9944")]
        rpc: String,
        #[arg(long)]
        deployment: String,
        #[arg(long)]
        action: Option<String>,
        #[arg(long, value_enum)]
        substrate: SubstrateArg,
    },
    /// Sign and submit a Blueprint action execution to cerulea-node.
    ExecuteAction {
        #[arg(long, default_value = "http://127.0.0.1:9944")]
        rpc: String,
        #[arg(long)]
        deployment: String,
        #[arg(long)]
        action: String,
        #[arg(long, default_value = "{}")]
        args: String,
        #[arg(long, default_value = "0x")]
        calldata: String,
        #[arg(long, default_value_t = 1_000_000)]
        budget_limit: u64,
        /// JSON ciphertext list for an atomic native private-field action.
        #[arg(long)]
        sealed_values: Option<String>,
    },
    /// Read a role-protected view with a proof from the active account.
    EvaluateView {
        #[arg(long, default_value = "http://127.0.0.1:9944")]
        rpc: String,
        #[arg(long)] deployment: String,
        #[arg(long)] view: String,
    },
    /// Read open committed records as exact JSON values for generated surfaces.
    ReadRecords {
        #[arg(long, default_value = "http://127.0.0.1:9944")]
        rpc: String,
        #[arg(long)] deployment: String,
        #[arg(long = "collection", required = true)] collections: Vec<String>,
        #[arg(long, default_value_t = 50)] limit: u32,
    },
    /// Read the active account's roles at the finalised head.
    ActorRoles {
        #[arg(long, default_value = "http://127.0.0.1:9944")]
        rpc: String,
        #[arg(long)] deployment: String,
    },
    /// Assign a Blueprint role to an account (auto-registering the account if needed).
    GrantRole {
        #[arg(long, default_value = "http://127.0.0.1:9944")]
        rpc: String,
        #[arg(long)] deployment: String,
        #[arg(long)] role: String,
        #[arg(long)] account: Option<String>,
        #[arg(long)] expires_at: Option<u64>,
    },
}

fn parse_32_bytes(raw: &str) -> Result<[u8; 32]> {
    let trimmed = raw.trim();
    if let Ok(bytes) = decode_hex_32(trimmed) {
        return Ok(bytes);
    }
    if let Ok(account) = sp_runtime::AccountId32::from_ss58check(trimmed) {
        return Ok(*account.as_ref());
    }
    Err(anyhow!("Expected a 32-byte hex value or SS58 account, got '{}'", trimmed))
}

fn decode_hex_32(hex_str: &str) -> Result<[u8; 32]> {
    let bytes = decode_hex_bytes(hex_str)?;
    bytes.try_into().map_err(|bytes: Vec<u8>| anyhow!(
        "Expected 32-byte hex string, got {} bytes", bytes.len()
    ))
}

fn bounded_name(value: &str) -> Result<pallet_cerulea_schema::primitives::BoundedName> {
    pallet_cerulea_schema::primitives::name_of(value)
        .map_err(|_| anyhow!("Name '{}' exceeds the chain identifier bound", value))
}

fn sealed_record_key(
    blueprint: &Blueprint,
    collection: &str,
    key: Option<&str>,
    primary: Option<&str>,
) -> Result<pallet_cerulea_schema::primitives::RecordKey> {
    let bytes = if let Some(key) = key {
        decode_hex_bytes(key)?
    } else {
        let raw = primary.ok_or_else(|| anyhow!("Supply a canonical key or primary value"))?;
        let declared = blueprint.collections.iter().find(|item| item.id.as_str() == collection)
            .ok_or_else(|| anyhow!("No collection `{}` exists", collection))?;
        let [primary_name] = declared.primary_key.0.as_slice() else {
            return Err(anyhow!("Nested primary keys require a canonical record key"));
        };
        let record = blueprint.types.iter().find_map(|item| match item {
            cerulea_blueprint::types::TypeDef::Record(record) if record.id == declared.record_type => Some(record),
            _ => None,
        }).ok_or_else(|| anyhow!("Collection record type is absent"))?;
        let primary_field = record.field(primary_name).ok_or_else(|| anyhow!("Primary field is absent"))?;
        let mut value = action_value_with_blueprint(serde_json::from_str(raw)?, &primary_field.ty, blueprint)?;
        value.canonicalise();
        value.canonical_bytes()
    };
    pallet_cerulea_schema::primitives::RecordKey::try_from(bytes)
        .map_err(|_| anyhow!("Record key exceeds MaxKeyBytes"))
}

fn decode_hex_bytes(hex_str: &str) -> Result<Vec<u8>> {
    let clean = hex_str.trim().strip_prefix("0x").unwrap_or(hex_str.trim());
    if clean.len() % 2 != 0 {
        return Err(anyhow!("Hex value must have an even number of digits"));
    }
    clean.as_bytes().chunks_exact(2).enumerate()
        .map(|(i, pair)| {
            let digits = std::str::from_utf8(pair)
                .with_context(|| format!("Invalid hex at byte {}", i))?;
            u8::from_str_radix(digits, 16)
                .with_context(|| format!("Invalid hex at byte {}", i))
        })
        .collect()
}

fn encode_hex(bytes: &[u8]) -> String {
    let mut s = String::with_capacity(2 + bytes.len() * 2);
    s.push_str("0x");
    for b in bytes {
        s.push_str(&format!("{:02x}", b));
    }
    s
}

async fn installed_blueprint(rpc_url: &str, deployment: [u8; 32]) -> Result<Blueprint> {
    let client = HttpClientBuilder::default().build(rpc_url)?;
    let encoded: String = client.request(
        "state_call",
        rpc_params!["CeruleaPlatformApi_blueprint", encode_hex(&deployment)],
    ).await.context("Could not read the installed Blueprint from the chain")?;
    let bytes = decode_hex_bytes(&encoded)?;
    let mut cursor = bytes.as_slice();
    let installed = Option::<Vec<u8>>::decode(&mut cursor)
        .context("The chain returned an unreadable Blueprint reply")?
        .ok_or_else(|| anyhow!("The deployment has no installed Blueprint"))?;
    if !cursor.is_empty() {
        return Err(anyhow!("The chain Blueprint reply contains trailing bytes"));
    }
    let blueprint = Blueprint::decode_bounded(&installed)
        .map_err(|fault| anyhow!("The chain Blueprint failed to decode: {:?}", fault))?;
    if blueprint.id().0 != deployment {
        return Err(anyhow!("The installed Blueprint address does not match the deployment"));
    }
    Ok(blueprint)
}

async fn selected_deployment_substrate(
    rpc_url: &str,
    deployment: [u8; 32],
) -> Result<Option<SubstrateTarget>> {
    let client = HttpClientBuilder::default().build(rpc_url)?;
    let finalized_hash: String = client.request("chain_getFinalizedHead", rpc_params![]).await?;
    let mut key = sp_core::twox_128(b"Logic").to_vec();
    key.extend_from_slice(&sp_core::twox_128(b"DeploymentSubstrates"));
    key.extend_from_slice(&sp_core::blake2_128(&deployment));
    key.extend_from_slice(&deployment);
    let encoded: Option<String> = client.request(
        "state_getStorage",
        rpc_params![encode_hex(&key), finalized_hash],
    ).await?;
    let Some(encoded) = encoded else { return Ok(None) };
    let bytes = decode_hex_bytes(&encoded)?;
    let mut cursor = bytes.as_slice();
    let target = SubstrateTarget::decode(&mut cursor)
        .context("The chain returned an unreadable deployment target")?;
    if !cursor.is_empty() {
        return Err(anyhow!("The chain deployment target contains trailing bytes"));
    }
    Ok(Some(target))
}

async fn action_storage_value(
    rpc_url: &str,
    item: &str,
    deployment: [u8; 32],
    encoded_action: &[u8],
) -> Result<Option<Vec<u8>>> {
    let client = HttpClientBuilder::default().build(rpc_url)?;
    let finalized_hash: String = client.request("chain_getFinalizedHead", rpc_params![]).await?;
    let mut key = sp_core::twox_128(b"Logic").to_vec();
    key.extend_from_slice(&sp_core::twox_128(item.as_bytes()));
    key.extend_from_slice(&sp_core::blake2_128(&deployment));
    key.extend_from_slice(&deployment);
    key.extend_from_slice(&sp_core::blake2_128(encoded_action));
    key.extend_from_slice(encoded_action);
    let encoded: Option<String> = client.request(
        "state_getStorage",
        rpc_params![encode_hex(&key), finalized_hash],
    ).await?;
    encoded.map(|hex| decode_hex_bytes(&hex)).transpose()
}

fn decode_storage_value<T: Decode>(bytes: Vec<u8>, item: &str) -> Result<T> {
    let mut cursor = bytes.as_slice();
    let value = T::decode(&mut cursor)
        .with_context(|| format!("The chain returned an unreadable {} value", item))?;
    if !cursor.is_empty() {
        return Err(anyhow!("The chain {} value contains trailing bytes", item));
    }
    Ok(value)
}

fn exact_decimal(raw: &str, scale: u8) -> Result<Decimal> {
    if scale > 30 {
        return Err(anyhow!("Decimal scale {} exceeds the maximum of 30", scale));
    }
    let trimmed = raw.trim();
    let (negative, unsigned) = match trimmed.strip_prefix('-') {
        Some(rest) => (true, rest),
        None => (false, trimmed),
    };
    let mut parts = unsigned.split('.');
    let whole = parts.next().unwrap_or_default();
    let fractional = parts.next().unwrap_or_default();
    if parts.next().is_some()
        || whole.is_empty()
        || !whole.bytes().all(|ch| ch.is_ascii_digit())
        || !fractional.bytes().all(|ch| ch.is_ascii_digit())
        || fractional.len() > usize::from(scale)
    {
        return Err(anyhow!("Decimal value must contain only digits and at most {} fractional digits", scale));
    }
    let digits = format!("{}{}{}", whole, fractional, "0".repeat(usize::from(scale) - fractional.len()));
    let units = digits.parse::<i128>().context("Decimal value exceeds the integer range")?;
    Ok(Decimal::new(if negative { units.checked_neg().ok_or_else(|| anyhow!("Decimal value exceeds the integer range"))? } else { units }, scale))
}

fn action_value(raw: serde_json::Value, expected: &TypeExpr) -> Result<Value> {
    let value = match expected {
        TypeExpr::Bool => Value::Bool(raw.as_bool().ok_or_else(|| anyhow!("Expected a boolean"))?),
        TypeExpr::Integer => {
            let text = raw.as_str().map(str::to_owned).unwrap_or_else(|| raw.to_string());
            Value::Integer(text.parse::<i128>().context("Expected an exact integer")?)
        }
        TypeExpr::Decimal { scale } => Value::Decimal(exact_decimal(
            raw.as_str().ok_or_else(|| anyhow!("Submit a decimal as a quoted string to preserve its exact digits"))?,
            *scale,
        )?),
        TypeExpr::Text => Value::Text(raw.as_str().ok_or_else(|| anyhow!("Expected text"))?.to_string()),
        TypeExpr::Bytes => Value::Bytes(decode_hex_bytes(raw.as_str().ok_or_else(|| anyhow!("Expected hex bytes"))?)?),
        TypeExpr::Timestamp => {
            let text = raw.as_str().map(str::to_owned).unwrap_or_else(|| raw.to_string());
            Value::Timestamp(Timestamp::from_millis(text.parse::<u64>().context("Expected a nonnegative timestamp in milliseconds")?))
        }
        TypeExpr::Identity => {
            let text = raw.as_str().ok_or_else(|| anyhow!("Expected a 32-byte hex identity or SS58 account"))?;
            Value::Identity(Identity(parse_32_bytes(text)?))
        }
        TypeExpr::Hash => Value::Hash(Hash32(decode_hex_32(
            raw.as_str().ok_or_else(|| anyhow!("Expected a 32-byte hex hash"))?
        )?)),
        TypeExpr::Optional(element) => match raw {
            serde_json::Value::Null => Value::none((**element).clone()),
            present => Value::some((**element).clone(), action_value(present, element)?),
        },
        TypeExpr::List(element) => {
            let items = raw.as_array().ok_or_else(|| anyhow!("Expected an array"))?
                .iter().cloned().map(|item| action_value(item, element))
                .collect::<Result<Vec<_>>>()?;
            Value::list((**element).clone(), items)
        }
        _ => serde_json::from_value::<Value>(raw)
            .context("Composite parameters must use the Blueprint Value JSON encoding")?,
    };
    if &value.infer_type() != expected {
        return Err(anyhow!("Expected {}, got {}", expected.describe(), value.infer_type().describe()));
    }
    let mut canonical = value.clone();
    canonical.canonicalise();
    if canonical != value {
        return Err(anyhow!("Composite parameter is not in canonical field and key order"));
    }
    Ok(value)
}

fn view_value_json(value: &Value) -> Result<serde_json::Value> {
    use serde_json::json;
    Ok(match value {
        Value::Integer(number) => json!({ "Integer": number.to_string() }),
        Value::Decimal(number) => json!({ "Decimal": {
            "units": number.units.to_string(), "scale": number.scale,
        } }),
        Value::Timestamp(time) => json!({ "Timestamp": time.0.to_string() }),
        Value::List(list) => json!({ "List": {
            "element": &list.element,
            "items": list.items.iter().map(view_value_json).collect::<Result<Vec<_>>>()?,
        } }),
        Value::Map(map) => json!({ "Map": {
            "key": &map.key, "value": &map.value,
            "entries": map.entries.iter().map(|(key, value)|
                Ok((view_value_json(key)?, view_value_json(value)?)))
                .collect::<Result<Vec<_>>>()?,
        } }),
        Value::Optional(optional) => json!({ "Optional": {
            "element": &optional.element,
            "item": optional.item.as_deref().map(view_value_json).transpose()?,
        } }),
        Value::Record(record) => json!({ "Record": {
            "type_id": &record.type_id,
            "fields": record.fields.iter().map(|(name, field)|
                Ok((name, view_value_json(field)?)))
                .collect::<Result<Vec<_>>>()?,
        } }),
        Value::Sum(sum) => json!({ "Sum": {
            "type_id": &sum.type_id, "variant": &sum.variant,
            "payload": sum.payload.as_deref().map(view_value_json).transpose()?,
        } }),
        Value::Reference(reference) => json!({ "Reference": {
            "collection": &reference.collection,
            "key": view_value_json(&reference.key)?,
        } }),
        primitive => serde_json::to_value(primitive)
            .context("The view returned a value that cannot be represented in JSON")?,
    })
}

fn record_value_json(value: &Value) -> Result<serde_json::Value> {
    use serde_json::{json, Map, Value as Json};
    Ok(match value {
        Value::Bool(value) => json!(value),
        Value::Integer(value) => json!(value.to_string()),
        Value::Decimal(value) => json!(value.to_string()),
        Value::Text(value) => json!(value),
        Value::Bytes(value) => json!(encode_hex(value)),
        Value::Timestamp(value) => json!(value.0.to_string()),
        Value::Identity(value) => json!(encode_hex(&value.0)),
        Value::Hash(value) => json!(encode_hex(&value.0)),
        Value::List(value) => Json::Array(value.items.iter()
            .map(record_value_json).collect::<Result<Vec<_>>>()?),
        Value::Map(value) => Json::Array(value.entries.iter()
            .map(|(key, item)| Ok(json!([record_value_json(key)?, record_value_json(item)?])))
            .collect::<Result<Vec<_>>>()?),
        Value::Optional(value) => value.item.as_deref()
            .map(record_value_json).transpose()?.unwrap_or(Json::Null),
        Value::Record(value) => {
            let fields = value.fields.iter().map(|(name, item)|
                Ok((name.as_str().to_string(), record_value_json(item)?)))
                .collect::<Result<Map<_, _>>>()?;
            Json::Object(fields)
        },
        Value::Enumeration(value) => json!(value.variant.as_str()),
        Value::Sum(value) => json!({ "variant": value.variant.as_str(),
            "payload": value.payload.as_deref().map(record_value_json).transpose()? }),
        Value::Reference(value) => json!({ "collection": value.collection.as_str(),
            "key": record_value_json(&value.key)? }),
    })
}

fn action_value_with_blueprint(
    raw: serde_json::Value,
    expected: &TypeExpr,
    blueprint: &Blueprint,
) -> Result<Value> {
    match expected {
        TypeExpr::Record(type_id) => {
            let mut object = raw.as_object().cloned().ok_or_else(|| anyhow!(
                "Expected an object for record `{}`", type_id
            ))?;
            let declared = blueprint.types.iter().find_map(|definition| match definition {
                cerulea_blueprint::types::TypeDef::Record(record) if &record.id == type_id => Some(record),
                _ => None,
            }).ok_or_else(|| anyhow!("The Blueprint does not declare record `{}`", type_id))?;
            let mut fields = Vec::with_capacity(declared.fields.len());
            for field in &declared.fields {
                let name = field.name.as_str();
                let raw_field = match object.remove(name) {
                    Some(value) => value,
                    None if matches!(&field.ty, TypeExpr::Optional(_)) => serde_json::Value::Null,
                    None => return Err(anyhow!("Record `{}` is missing field `{}`", type_id, name)),
                };
                let value = action_value_with_blueprint(raw_field, &field.ty, blueprint)
                    .with_context(|| format!("Invalid field `{}` of record `{}`", name, type_id))?;
                fields.push((field.name.clone(), value));
            }
            if !object.is_empty() {
                return Err(anyhow!("Record `{}` contains undeclared fields: {}", type_id,
                    object.keys().cloned().collect::<Vec<_>>().join(", ")));
            }
            Ok(Value::record(type_id.clone(), fields))
        }
        TypeExpr::Optional(element) => match raw {
            serde_json::Value::Null => Ok(Value::none((**element).clone())),
            present => Ok(Value::some((**element).clone(),
                action_value_with_blueprint(present, element, blueprint)?)),
        },
        TypeExpr::List(element) => {
            let items = raw.as_array().ok_or_else(|| anyhow!("Expected an array"))?
                .iter().cloned()
                .map(|item| action_value_with_blueprint(item, element, blueprint))
                .collect::<Result<Vec<_>>>()?;
            Ok(Value::list((**element).clone(), items))
        }
        _ => action_value(raw, expected),
    }
}

fn first_json_difference(
    supplied: &serde_json::Value,
    canonical: &serde_json::Value,
    path: &str,
) -> Option<String> {
    match (supplied, canonical) {
        (serde_json::Value::Object(left), serde_json::Value::Object(right)) => {
            let keys: std::collections::BTreeSet<&String> = left.keys().chain(right.keys()).collect();
            for key in keys {
                let child = format!("{}.{}", path, key);
                match (left.get(key.as_str()), right.get(key.as_str())) {
                    (Some(supplied), Some(canonical)) => {
                        if let Some(found) = first_json_difference(supplied, canonical, &child) {
                            return Some(found);
                        }
                    }
                    _ => return Some(child),
                }
            }
            None
        }
        (serde_json::Value::Array(left), serde_json::Value::Array(right)) => {
            if left.len() != right.len() {
                return Some(path.to_string());
            }
            for (index, (supplied, canonical)) in left.iter().zip(right).enumerate() {
                if let Some(found) = first_json_difference(supplied, canonical, &format!("{}[{}]", path, index)) {
                    return Some(found);
                }
            }
            None
        }
        _ if supplied == canonical => None,
        _ => Some(path.to_string()),
    }
}

struct SubmittedCallReceipt {
    tx_hash: String,
    block_hash: String,
    block_number: u32,
    events: Vec<String>,
}

async fn submit_signed_calls_with_receipts(
    rpc_url: &str,
    calls: Vec<cerulea_runtime::RuntimeCall>,
) -> Result<Vec<SubmittedCallReceipt>> {
    let client = HttpClientBuilder::default().build(rpc_url)?;
    let signer_uri = std::env::var("CERULEA_BRIDGE_SIGNER_URI")
        .context("CERULEA_BRIDGE_SIGNER_URI must identify the account authorised to submit this transaction")?;
    let sender = sp_core::ed25519::Pair::from_string(&signer_uri, None)
        .map_err(|_| anyhow!("CERULEA_BRIDGE_SIGNER_URI is not a valid Ed25519 signer URI"))?;
    let account_id: cerulea_runtime::AccountId = sp_runtime::AccountId32::from(sender.public());
    let ss58 = format!("{}", account_id);

    let genesis_hex: String = client.request("chain_getBlockHash", rpc_params![0u32]).await?;
    let genesis_hash = sp_core::H256::from(decode_hex_32(&genesis_hex)?);

    let header: serde_json::Value = client.request("chain_getHeader", rpc_params![]).await?;
    let best_num_hex = header["number"]
        .as_str()
        .ok_or_else(|| anyhow!("Missing header.number"))?;
    let best_num = u32::from_str_radix(best_num_hex.trim_start_matches("0x"), 16)?;
    let best_hash_hex: String = client
        .request("chain_getBlockHash", rpc_params![best_num])
        .await?;
    let best_hash = sp_core::H256::from(decode_hex_32(&best_hash_hex)?);

    let base_nonce: u32 = client
        .request("system_accountNextIndex", rpc_params![ss58])
        .await?;

    let period = cerulea_runtime::configs::BlockHashCount::get()
        .checked_next_power_of_two()
        .map(|c| c / 2)
        .unwrap_or(2) as u64;

    let mut hashes = Vec::with_capacity(calls.len());
    for (idx, call) in calls.into_iter().enumerate() {
        let nonce = base_nonce + (idx as u32);
        let tx_ext: cerulea_runtime::TxExtension = (
            frame_system::CheckNonZeroSender::<cerulea_runtime::Runtime>::new(),
            frame_system::CheckSpecVersion::<cerulea_runtime::Runtime>::new(),
            frame_system::CheckTxVersion::<cerulea_runtime::Runtime>::new(),
            frame_system::CheckGenesis::<cerulea_runtime::Runtime>::new(),
            frame_system::CheckEra::<cerulea_runtime::Runtime>::from(
                sp_runtime::generic::Era::mortal(period, best_num.saturated_into()),
            ),
            frame_system::CheckNonce::<cerulea_runtime::Runtime>::from(nonce),
            frame_system::CheckWeight::<cerulea_runtime::Runtime>::new(),
            pallet_transaction_payment::ChargeTransactionPayment::<cerulea_runtime::Runtime>::from(0),
            frame_metadata_hash_extension::CheckMetadataHash::<cerulea_runtime::Runtime>::new(false),
            frame_system::WeightReclaim::<cerulea_runtime::Runtime>::new(),
        );

        let raw_payload = cerulea_runtime::SignedPayload::from_raw(
            call.clone(),
            tx_ext.clone(),
            (
                (),
                cerulea_runtime::VERSION.spec_version,
                cerulea_runtime::VERSION.transaction_version,
                genesis_hash,
                best_hash,
                (),
                (),
                (),
                None,
                (),
            ),
        );

        let signature = raw_payload.using_encoded(|e| sender.sign(e));
        let extrinsic = cerulea_runtime::UncheckedExtrinsic::new_signed(
            call,
            account_id.clone().into(),
            cerulea_runtime::Signature::Ed25519(signature),
            tx_ext,
        );

        let encoded_hex = encode_hex(&extrinsic.encode());
        let tx_hash: String = client
            .request("author_submitExtrinsic", rpc_params![encoded_hex])
            .await?;
        hashes.push(tx_hash);
    }
    let mut pending: std::collections::BTreeSet<String> =
        hashes.iter().map(|hash| hash.to_ascii_lowercase()).collect();
    let mut next_height = best_num.saturating_add(1);
    let deadline = tokio::time::Instant::now() + tokio::time::Duration::from_secs(90);
    let mut events_storage_key = sp_core::twox_128(b"System").to_vec();
    events_storage_key.extend_from_slice(&sp_core::twox_128(b"Events"));
    let events_key = encode_hex(&events_storage_key);
    let mut receipts: std::collections::BTreeMap<String, SubmittedCallReceipt> =
        std::collections::BTreeMap::new();
    while !pending.is_empty() && tokio::time::Instant::now() < deadline {
        let finalized_hash: String = client.request("chain_getFinalizedHead", rpc_params![]).await?;
        let finalized: serde_json::Value = client.request("chain_getHeader", rpc_params![finalized_hash]).await?;
        let finalized_height = u32::from_str_radix(
            finalized["number"].as_str().ok_or_else(|| anyhow!("Missing finalized header number"))?
                .trim_start_matches("0x"),
            16,
        )?;
        while next_height <= finalized_height {
            let block_hash: String = client.request("chain_getBlockHash", rpc_params![next_height]).await?;
            let block: serde_json::Value = client.request("chain_getBlock", rpc_params![block_hash.clone()]).await?;
            let extrinsics = block["block"]["extrinsics"].as_array()
                .ok_or_else(|| anyhow!("Block {} has no extrinsic list", next_height))?;
            let mut included = Vec::new();
            for (index, encoded) in extrinsics.iter().enumerate() {
                let encoded = encoded.as_str().ok_or_else(|| anyhow!("Unreadable block extrinsic"))?;
                let hash = encode_hex(&sp_core::blake2_256(&decode_hex_bytes(encoded)?));
                if pending.contains(&hash) {
                    included.push((hash, u32::try_from(index)?));
                }
            }
            if !included.is_empty() {
                let encoded_events: Option<String> = client.request(
                    "state_getStorage", rpc_params![events_key.clone(), &block_hash],
                ).await?;
                let events = encoded_events.ok_or_else(|| anyhow!("System events are unavailable for block {}", next_height))?;
                let events = decode_hex_bytes(&events)?;
                let mut cursor = events.as_slice();
                let records = Vec::<frame_system::EventRecord<cerulea_runtime::RuntimeEvent, sp_core::H256>>::decode(
                    &mut cursor,
                ).context("Could not decode the block's dispatch events")?;
                if !cursor.is_empty() {
                    return Err(anyhow!("The block's dispatch events contain trailing bytes"));
                }
                for (hash, index) in included {
                    let mut tx_events: Vec<String> = Vec::new();
                    let outcome = records.iter().find_map(|record| {
                        if record.phase != frame_system::Phase::ApplyExtrinsic(index) {
                            return None;
                        }
                        tx_events.push(format!("{:?}", record.event));
                        match &record.event {
                            cerulea_runtime::RuntimeEvent::System(frame_system::Event::ExtrinsicSuccess { .. }) => Some(Ok(())),
                            cerulea_runtime::RuntimeEvent::System(frame_system::Event::ExtrinsicFailed { dispatch_error, .. }) => {
                                Some(Err(anyhow!("Transaction {} failed on-chain: {:?}", hash, dispatch_error)))
                            }
                            _ => None,
                        }
                    }).ok_or_else(|| anyhow!("Transaction {} was included without a dispatch outcome", hash))?;
                    outcome?;
                    receipts.insert(
                        hash.clone(),
                        SubmittedCallReceipt {
                            tx_hash: hash.clone(),
                            block_hash: block_hash.clone(),
                            block_number: next_height,
                            events: tx_events,
                        },
                    );
                    pending.remove(&hash);
                }
            }
            next_height = next_height.saturating_add(1);
        }
        if !pending.is_empty() {
            tokio::time::sleep(tokio::time::Duration::from_millis(300)).await;
        }
    }
    if !pending.is_empty() {
        return Err(anyhow!("Transactions were submitted but did not execute before the confirmation deadline: {}",
            pending.into_iter().collect::<Vec<_>>().join(", ")));
    }
    let ordered = hashes
        .into_iter()
        .map(|h| {
            let key = h.to_ascii_lowercase();
            receipts.remove(&key).unwrap_or(SubmittedCallReceipt {
                tx_hash: h,
                block_hash: String::new(),
                block_number: 0,
                events: Vec::new(),
            })
        })
        .collect();
    Ok(ordered)
}

async fn submit_signed_calls(
    rpc_url: &str,
    calls: Vec<cerulea_runtime::RuntimeCall>,
) -> Result<Vec<String>> {
    let receipts = submit_signed_calls_with_receipts(rpc_url, calls).await?;
    Ok(receipts.into_iter().map(|r| r.tx_hash).collect())
}

#[tokio::main]
async fn main() -> Result<()> {
    let args = BridgeArgs::parse();
    match args.command {
        BridgeCommand::ActorRoles { rpc, deployment } => {
            let dep = decode_hex_32(&deployment)?;
            let signer_uri = std::env::var("CERULEA_BRIDGE_SIGNER_URI")
                .context("CERULEA_BRIDGE_SIGNER_URI must identify the role reader")?;
            let signer = sp_core::ed25519::Pair::from_string(&signer_uri, None)
                .map_err(|_| anyhow!("CERULEA_BRIDGE_SIGNER_URI is not a valid Ed25519 signer URI"))?;
            let actor: cerulea_runtime::AccountId = sp_runtime::AccountId32::from(signer.public());
            let client = HttpClientBuilder::default().build(&rpc)?;
            let finalised_hash: String = client.request("chain_getFinalizedHead", rpc_params![]).await?;
            let pinned = decode_hex_32(&finalised_hash)?;
            let mut message = b"cerulea.roles.v1".to_vec();
            message.extend_from_slice(&dep);
            message.extend_from_slice(&pinned);
            let signature = encode_hex(signer.sign(&message).as_ref());
            let roles: Vec<String> = client.request("cerulea_actorRoles",
                rpc_params![actor, signature, finalised_hash, deployment]).await?;
            println!("{}", serde_json::json!({ "ok": true, "roles": roles }));
        }
        BridgeCommand::GrantRole { rpc, deployment, role, account, expires_at } => {
            let dep = decode_hex_32(&deployment)?;
            let signer_uri = std::env::var("CERULEA_BRIDGE_SIGNER_URI")
                .context("CERULEA_BRIDGE_SIGNER_URI must identify the deployment manager")?;
            let signer = sp_core::ed25519::Pair::from_string(&signer_uri, None)
                .map_err(|_| anyhow!("CERULEA_BRIDGE_SIGNER_URI is not a valid Ed25519 signer URI"))?;
            let who: cerulea_runtime::AccountId = match account {
                Some(raw) => sp_runtime::AccountId32::from(parse_32_bytes(&raw)?),
                None => sp_runtime::AccountId32::from(signer.public()),
            };
            let client = HttpClientBuilder::default().build(&rpc)?;
            let encoded_who = who.encode();
            let mut key = Vec::with_capacity(64 + encoded_who.len());
            key.extend_from_slice(&sp_core::hashing::twox_128(b"Identity"));
            key.extend_from_slice(&sp_core::hashing::twox_128(b"Accounts"));
            key.extend_from_slice(&sp_core::hashing::blake2_128(&encoded_who));
            key.extend_from_slice(&encoded_who);
            let existing: Option<String> = client
                .request("state_getStorage", rpc_params![encode_hex(&key)])
                .await?;
            let mut calls = Vec::new();
            let registered_account = existing.is_none();
            if registered_account {
                calls.push(cerulea_runtime::RuntimeCall::Identity(
                    pallet_cerulea_identity::Call::register_account {
                        who: who.clone(),
                        identity: *who.as_ref(),
                    },
                ));
            }
            calls.push(cerulea_runtime::RuntimeCall::Identity(
                pallet_cerulea_identity::Call::assign_role {
                    deployment: dep,
                    who: who.clone(),
                    role: bounded_name(&role)?,
                    expires_at,
                },
            ));
            let receipts = submit_signed_calls_with_receipts(&rpc, calls).await?;
            let last = receipts.last();
            println!(
                "{}",
                serde_json::json!({
                    "ok": true,
                    "deploymentId": deployment,
                    "role": role,
                    "account": who.to_ss58check(),
                    "registeredAccount": registered_account,
                    "txHash": last.map(|r| r.tx_hash.clone()).unwrap_or_default(),
                    "blockHash": last.map(|r| r.block_hash.clone()).unwrap_or_default(),
                    "blockNumber": last.map(|r| r.block_number).unwrap_or(0),
                })
            );
        }
        BridgeCommand::EvaluateView { rpc, deployment, view } => {
            let dep = decode_hex_32(&deployment)?;
            let blueprint = installed_blueprint(&rpc, dep).await?;
            if !blueprint.views.iter().any(|declared| declared.id.as_str() == view) {
                return Err(anyhow!("The installed Blueprint does not declare view `{}`", view));
            }
            let signer_uri = std::env::var("CERULEA_BRIDGE_SIGNER_URI")
                .context("CERULEA_BRIDGE_SIGNER_URI must identify the view reader")?;
            let signer = sp_core::ed25519::Pair::from_string(&signer_uri, None)
                .map_err(|_| anyhow!("CERULEA_BRIDGE_SIGNER_URI is not a valid Ed25519 signer URI"))?;
            let actor: cerulea_runtime::AccountId = sp_runtime::AccountId32::from(signer.public());
            let client = HttpClientBuilder::default().build(&rpc)?;
            let finalised_hash: String = client.request("chain_getFinalizedHead", rpc_params![]).await?;
            let pinned = decode_hex_32(&finalised_hash)?;
            let mut message = b"cerulea.view.v1".to_vec();
            message.extend_from_slice(&dep);
            message.extend_from_slice(view.as_bytes());
            message.extend_from_slice(&pinned);
            let signature = encode_hex(signer.sign(&message).as_ref());
            let reply: cerulea_platform_api::ViewReply = client.request("cerulea_evaluateView",
                rpc_params![view, actor, signature, finalised_hash, deployment]).await?;
            if !reply.evaluated {
                return Err(anyhow!("{}", String::from_utf8_lossy(&reply.problem)));
            }
            let mut rows = Vec::with_capacity(reply.encoded_rows.len());
            for encoded in &reply.encoded_rows {
                let mut cursor = encoded.as_slice();
                let row = Vec::<(cerulea_blueprint::types::FieldName, Value)>::decode(&mut cursor)
                    .context("Could not decode a view result row")?;
                if !cursor.is_empty() { return Err(anyhow!("A view result row has trailing bytes")); }
                let fields = row.into_iter().map(|(name, value)|
                    Ok((name.as_str().to_string(), view_value_json(&value)?)))
                    .collect::<Result<serde_json::Map<_, _>>>()?;
                rows.push(fields);
            }
            println!("{}", serde_json::json!({ "ok": true, "rows": rows,
                "digest": encode_hex(&reply.digest) }));
        }
        BridgeCommand::ReadRecords { rpc, deployment, collections, limit } => {
            if !(1..=200).contains(&limit) {
                return Err(anyhow!("The record limit must be between 1 and 200"));
            }
            let dep = decode_hex_32(&deployment)?;
            let blueprint = installed_blueprint(&rpc, dep).await?;
            let mut seen = std::collections::BTreeSet::new();
            for collection in &collections {
                if !seen.insert(collection) || !blueprint.collections.iter().any(|item| item.id.as_str() == collection.as_str()) {
                    return Err(anyhow!("The installed Blueprint does not declare a unique collection `{}`", collection));
                }
            }
            let client = HttpClientBuilder::default().build(&rpc)?;
            let mut result = Vec::new();
            for collection in &collections {
                let remaining = limit.saturating_sub(result.len() as u32);
                if remaining == 0 { break; }
                let records: Vec<cerulea_platform_api::RecordReply> = client.request(
                    "cerulea_getRecords", rpc_params![collection, Option::<String>::None, remaining, &deployment],
                ).await.context("Could not read committed records from the chain")?;
                for record in records {
                    let data = if let Some(bytes) = record.value {
                        let mut cursor = bytes.as_slice();
                        let value = Value::decode(&mut cursor).context("A committed record has invalid typed bytes")?;
                        if !cursor.is_empty() { return Err(anyhow!("A committed record has trailing typed bytes")); }
                        record_value_json(&value)?
                    } else {
                        serde_json::json!({ "redacted": true, "commitment": encode_hex(&record.commitment) })
                    };
                    let key = encode_hex(&record.key);
                    result.push(serde_json::json!({ "id": format!("{}:{}", collection, key),
                        "collection": collection, "recordKey": &key, "data": data,
                        "createdAt": format!("#{}", record.created_block) }));
                }
            }
            println!("{}", serde_json::json!({ "ok": true, "records": result }));
        }
        BridgeCommand::ConfigureSecureField { rpc, deployment, collection, field, holders, key_commitment } => {
            let dep = decode_hex_32(&deployment)?;
            let blueprint = installed_blueprint(&rpc, dep).await?;
            let policy = blueprint.encrypted_fields.iter().find(|policy|
                policy.collection.as_str() == collection && policy.field.as_str() == field)
                .ok_or_else(|| anyhow!("The installed Blueprint does not declare {}.{} encrypted", collection, field))?;
            if policy.key_holders.len() != holders.len() || !policy.key_holders.iter()
                .all(|role| holders.iter().any(|holder| holder == role.as_str())) {
                return Err(anyhow!("Key holders differ from the installed Blueprint policy"));
            }
            let holder_names = holders.iter().map(|holder| bounded_name(holder)).collect::<Result<Vec<_>>>()?;
            let holder_names = BoundedVec::try_from(holder_names)
                .map_err(|_| anyhow!("Too many key holders"))?;
            let call = cerulea_runtime::RuntimeCall::Collections(
                pallet_cerulea_collections::Call::configure_secure_field {
                    deployment: dep, collection: bounded_name(&collection)?, field: bounded_name(&field)?,
                    holders: holder_names, content_key_commitment: decode_hex_32(&key_commitment)?,
                });
            let tx_hash = submit_signed_calls(&rpc, vec![call]).await?.remove(0);
            println!("{}", serde_json::json!({ "ok": true, "txHash": tx_hash, "submissionStatus": "finalized", "epoch": 1 }));
        }
        BridgeCommand::PublishSecureFieldKey { rpc, deployment, collection, field, role, epoch, role_key_commitment, wrapped_key } => {
            let dep = decode_hex_32(&deployment)?;
            let blueprint = installed_blueprint(&rpc, dep).await?;
            if !blueprint.encrypted_fields.iter().any(|policy| policy.collection.as_str() == collection
                && policy.field.as_str() == field && policy.key_holders.iter().any(|held| held.as_str() == role)) {
                return Err(anyhow!("The role is not a holder of this encrypted Blueprint field"));
            }
            let wrapped = BoundedVec::try_from(decode_hex_bytes(&wrapped_key)?)
                .map_err(|_| anyhow!("Wrapped key exceeds MaxWrappedKeyBytes"))?;
            let call = cerulea_runtime::RuntimeCall::Collections(
                pallet_cerulea_collections::Call::publish_secure_field_key {
                    deployment: dep, collection: bounded_name(&collection)?, field: bounded_name(&field)?,
                    role: bounded_name(&role)?, epoch, role_key_commitment: decode_hex_32(&role_key_commitment)?,
                    wrapped_key: wrapped,
                });
            let tx_hash = submit_signed_calls(&rpc, vec![call]).await?.remove(0);
            println!("{}", serde_json::json!({ "ok": true, "txHash": tx_hash, "submissionStatus": "finalized", "epoch": epoch }));
        }
        BridgeCommand::ReadSealedField { rpc, deployment, collection, field, key, primary } => {
            let dep = decode_hex_32(&deployment)?;
            let blueprint = installed_blueprint(&rpc, dep).await?;
            if !blueprint.encrypted_fields.iter().any(|policy|
                policy.collection.as_str() == collection && policy.field.as_str() == field) {
                return Err(anyhow!("The installed Blueprint does not declare {}.{} encrypted", collection, field));
            }
            let record_key = sealed_record_key(&blueprint, &collection, key.as_deref(), primary.as_deref())?;
            let collection_key = pallet_cerulea_schema::primitives::CollectionKey::new(dep, bounded_name(&collection)?);
            let field_name = bounded_name(&field)?;
            let client = HttpClientBuilder::default().build(&rpc)?;
            let finalized_hash: String = client.request("chain_getFinalizedHead", rpc_params![]).await?;
            let mut active_key = sp_core::twox_128(b"Collections").to_vec();
            active_key.extend_from_slice(&sp_core::twox_128(b"ActiveSealedBuffer"));
            for part in [collection_key.encode(), field_name.encode()] {
                active_key.extend_from_slice(&sp_core::blake2_128(&part));
                active_key.extend_from_slice(&part);
            }
            let active: Option<String> = client.request("state_getStorage",
                rpc_params![encode_hex(&active_key), finalized_hash.clone()]).await?;
            let alternate = active.map(|encoded| decode_storage_value::<bool>(decode_hex_bytes(&encoded)?, "ActiveSealedBuffer"))
                .transpose()?.unwrap_or(false);
            let mut storage_key = sp_core::twox_128(b"Collections").to_vec();
            storage_key.extend_from_slice(&sp_core::twox_128(if alternate { b"AlternateSealedFieldValues".as_slice() } else { b"SealedFieldValues".as_slice() }));
            for part in [collection_key.encode(), field_name.encode(), record_key.encode()] {
                storage_key.extend_from_slice(&sp_core::blake2_128(&part));
                storage_key.extend_from_slice(&part);
            }
            let raw: Option<String> = client.request("state_getStorage",
                rpc_params![encode_hex(&storage_key), finalized_hash]).await?;
            let raw = raw.ok_or_else(|| anyhow!("No sealed field value exists for this record key"))?;
            let encoded = decode_hex_bytes(&raw)?;
            let mut cursor = encoded.as_slice();
            let (epoch, sealed): (u32, BoundedVec<u8, frame_support::traits::ConstU32<65536>>) =
                Decode::decode(&mut cursor).context("Could not decode the sealed field value")?;
            if !cursor.is_empty() { return Err(anyhow!("Sealed field value has trailing bytes")); }
            println!("{}", serde_json::json!({ "ok": true, "epoch": epoch, "sealed": encode_hex(sealed.as_slice()) }));
        }
        BridgeCommand::ReadWrappedFieldKey { rpc, deployment, collection, field, role, epoch } => {
            let dep = decode_hex_32(&deployment)?;
            let blueprint = installed_blueprint(&rpc, dep).await?;
            if !blueprint.encrypted_fields.iter().any(|policy| policy.collection.as_str() == collection
                && policy.field.as_str() == field && policy.key_holders.iter().any(|held| held.as_str() == role)) {
                return Err(anyhow!("The role is not a holder of this encrypted Blueprint field"));
            }
            let collection_key = pallet_cerulea_schema::primitives::CollectionKey::new(dep, bounded_name(&collection)?);
            let mut storage_key = sp_core::twox_128(b"Collections").to_vec();
            storage_key.extend_from_slice(&sp_core::twox_128(b"FieldWrappedKeys"));
            for part in [collection_key.encode(), bounded_name(&field)?.encode(), bounded_name(&role)?.encode()] {
                storage_key.extend_from_slice(&sp_core::blake2_128(&part));
                storage_key.extend_from_slice(&part);
            }
            let epoch_part = epoch.encode();
            storage_key.extend_from_slice(&sp_core::twox_64(&epoch_part));
            storage_key.extend_from_slice(&epoch_part);
            let client = HttpClientBuilder::default().build(&rpc)?;
            let finalized_hash: String = client.request("chain_getFinalizedHead", rpc_params![]).await?;
            let raw: Option<String> = client.request("state_getStorage",
                rpc_params![encode_hex(&storage_key), finalized_hash]).await?;
            let raw = raw.ok_or_else(|| anyhow!("No wrapped key exists for this role and epoch"))?;
            let encoded = decode_hex_bytes(&raw)?;
            let mut cursor = encoded.as_slice();
            let wrapped: BoundedVec<u8, frame_support::traits::ConstU32<128>> =
                Decode::decode(&mut cursor).context("Could not decode the wrapped field key")?;
            if !cursor.is_empty() { return Err(anyhow!("Wrapped key has trailing bytes")); }
            println!("{}", serde_json::json!({ "ok": true, "epoch": epoch, "wrappedKey": encode_hex(wrapped.as_slice()) }));
        }
        BridgeCommand::BeginSecureRotation { rpc, deployment, collection, field, next_key_commitment, holders } => {
            let dep = decode_hex_32(&deployment)?;
            let blueprint = installed_blueprint(&rpc, dep).await?;
            let policy = blueprint.encrypted_fields.iter().find(|policy|
                policy.collection.as_str() == collection && policy.field.as_str() == field)
                .ok_or_else(|| anyhow!("The installed Blueprint does not declare {}.{} encrypted", collection, field))?;
            if holders.is_empty() || holders.iter().any(|holder|
                !policy.key_holders.iter().any(|declared| declared.as_str() == holder)) {
                return Err(anyhow!("Rotation holders must be declared by the installed Blueprint"));
            }
            let names = holders.iter().map(|holder| bounded_name(holder)).collect::<Result<Vec<_>>>()?;
            let holders = BoundedVec::try_from(names).map_err(|_| anyhow!("Too many rotation holders"))?;
            let call = cerulea_runtime::RuntimeCall::Collections(
                pallet_cerulea_collections::Call::begin_secure_rotation {
                    deployment: dep, collection: bounded_name(&collection)?, field: bounded_name(&field)?,
                    next_key_commitment: decode_hex_32(&next_key_commitment)?, next_holders: holders,
                });
            let tx_hash = submit_signed_calls(&rpc, vec![call]).await?.remove(0);
            println!("{}", serde_json::json!({ "ok": true, "txHash": tx_hash, "submissionStatus": "finalized" }));
        }
        BridgeCommand::StageSecureRotationValue { rpc, deployment, collection, field, key, primary, sealed } => {
            let dep = decode_hex_32(&deployment)?;
            let blueprint = installed_blueprint(&rpc, dep).await?;
            if !blueprint.encrypted_fields.iter().any(|policy|
                policy.collection.as_str() == collection && policy.field.as_str() == field) {
                return Err(anyhow!("The installed Blueprint does not declare {}.{} encrypted", collection, field));
            }
            let key = sealed_record_key(&blueprint, &collection, key.as_deref(), primary.as_deref())?;
            let sealed = BoundedVec::try_from(decode_hex_bytes(&sealed)?)
                .map_err(|_| anyhow!("Ciphertext exceeds MaxPayloadBytes"))?;
            let call = cerulea_runtime::RuntimeCall::Collections(
                pallet_cerulea_collections::Call::stage_secure_rotation_value {
                    deployment: dep, collection: bounded_name(&collection)?, field: bounded_name(&field)?, key, sealed,
                });
            let tx_hash = submit_signed_calls(&rpc, vec![call]).await?.remove(0);
            println!("{}", serde_json::json!({ "ok": true, "txHash": tx_hash, "submissionStatus": "finalized" }));
        }
        BridgeCommand::FinishSecureRotation { rpc, deployment, collection, field } => {
            let dep = decode_hex_32(&deployment)?;
            let blueprint = installed_blueprint(&rpc, dep).await?;
            if !blueprint.encrypted_fields.iter().any(|policy|
                policy.collection.as_str() == collection && policy.field.as_str() == field) {
                return Err(anyhow!("The installed Blueprint does not declare {}.{} encrypted", collection, field));
            }
            let call = cerulea_runtime::RuntimeCall::Collections(
                pallet_cerulea_collections::Call::finish_secure_rotation {
                    deployment: dep, collection: bounded_name(&collection)?, field: bounded_name(&field)?,
                });
            let tx_hash = submit_signed_calls(&rpc, vec![call]).await?.remove(0);
            println!("{}", serde_json::json!({ "ok": true, "txHash": tx_hash, "submissionStatus": "finalized" }));
        }
        BridgeCommand::AbortSecureRotation { rpc, deployment, collection, field } => {
            let dep = decode_hex_32(&deployment)?;
            let blueprint = installed_blueprint(&rpc, dep).await?;
            if !blueprint.encrypted_fields.iter().any(|policy|
                policy.collection.as_str() == collection && policy.field.as_str() == field) {
                return Err(anyhow!("The installed Blueprint does not declare {}.{} encrypted", collection, field));
            }
            let call = cerulea_runtime::RuntimeCall::Collections(
                pallet_cerulea_collections::Call::abort_secure_rotation {
                    deployment: dep, collection: bounded_name(&collection)?, field: bounded_name(&field)?,
                });
            let tx_hash = submit_signed_calls(&rpc, vec![call]).await?.remove(0);
            println!("{}", serde_json::json!({ "ok": true, "txHash": tx_hash, "submissionStatus": "finalized" }));
        }
        BridgeCommand::SelectSubstrate { rpc, deployment, action, substrate } => {
            let dep_bytes = decode_hex_32(&deployment)?;
            let blueprint = installed_blueprint(&rpc, dep_bytes).await?;
            let call = if let Some(ref action_name) = action {
                if !blueprint.actions.iter().any(|declared| declared.id.as_str() == action_name) {
                    return Err(anyhow!("The installed Blueprint does not declare action `{}`", action_name));
                }
                let bounded_name = BoundedVec::try_from(action_name.as_bytes().to_vec())
                    .map_err(|_| anyhow!("Action name too long"))?;
                cerulea_runtime::RuntimeCall::Logic(pallet_cerulea_logic::Call::select_action_substrate {
                    deployment: dep_bytes,
                    action: bounded_name,
                    substrate: substrate.into(),
                })
            } else {
                cerulea_runtime::RuntimeCall::Logic(pallet_cerulea_logic::Call::select_deployment_substrate {
                    deployment: dep_bytes,
                    substrate: substrate.into(),
                })
            };
            let tx_hash = submit_signed_calls(&rpc, vec![call]).await?
                .into_iter().next().unwrap_or_default();
            if let Some(ref action_name) = action {
                let encoded_action = action_name.as_bytes().to_vec().encode();
                let selected = action_storage_value(&rpc, "ActionSubstrates", dep_bytes, &encoded_action).await?
                    .map(|bytes| decode_storage_value::<SubstrateTarget>(bytes, "ActionSubstrates"))
                    .transpose()?;
                if selected != Some(substrate.into()) {
                    return Err(anyhow!("The finalized action target does not match the requested selection"));
                }
            } else if selected_deployment_substrate(&rpc, dep_bytes).await? != Some(substrate.into()) {
                return Err(anyhow!("The finalized deployment target does not match the requested selection"));
            }
            println!("{}", serde_json::json!({
                "ok": true,
                "deploymentId": deployment,
                "action": action,
                "substrate": SubstrateTarget::from(substrate).label(),
                "txHash": tx_hash,
                "submissionStatus": "finalized",
            }));
        }
        BridgeCommand::InstallBlueprint { rpc, input, substrate } => {
            let raw = std::fs::read_to_string(&input)
                .with_context(|| format!("Failed to read {}", input))?;
            let bp: Blueprint = serde_json::from_str(&raw).context(
                "The saved Studio document is not yet compatible with the on-chain Blueprint schema; refusing to discard its sections during installation",
            )?;
            let mut supplied: serde_json::Value = serde_json::from_str(&raw)?;
            // v1 metadata has a mandatory SCALE field that older Studio JSON
            // documents may omit. Its serde default is Native.
            if let Some(meta) = supplied.get_mut("meta").and_then(|value| value.as_object_mut()) {
                meta.entry("substrate").or_insert(serde_json::Value::String("Native".into()));
            }
            let canonical = serde_json::to_value(&bp)?;
            if let Some(path) = first_json_difference(&supplied, &canonical, "blueprint") {
                return Err(anyhow!(
                    "The Blueprint would lose or change data at `{}` during on-chain encoding; use the canonical on-chain schema",
                    path
                ));
            }

            bp.validate()
                .map_err(|r| anyhow!("Blueprint validation failed: {:?}", r))?;
            let dep_bytes = bp.id().0;
            let deployment_id = encode_hex(&dep_bytes);
            let encoded_bp = bp.encode();
            let bounded = BoundedVec::try_from(encoded_bp)
                .map_err(|_| anyhow!("Blueprint exceeds MaxBlueprintBytes"))?;

            let calls = vec![cerulea_runtime::RuntimeCall::Logic(
                pallet_cerulea_logic::Call::install_blueprint_on {
                    blueprint: bounded,
                    substrate: substrate.into(),
                },
            )];
            let receipts = submit_signed_calls_with_receipts(&rpc, calls).await?;
            let receipt = receipts.into_iter().next();
            let tx_hash = receipt.as_ref().map(|r| r.tx_hash.clone()).unwrap_or_default();
            let block_hash = receipt.as_ref().map(|r| r.block_hash.clone()).unwrap_or_default();
            let block_number = receipt.as_ref().map(|r| r.block_number).unwrap_or(0);
            let events = receipt.map(|r| r.events).unwrap_or_default();

            let installed = installed_blueprint(&rpc, dep_bytes).await?;
            if installed != bp || installed.id().0 != dep_bytes {
                return Err(anyhow!(
                    "The finalized deployment does not contain the exact Blueprint that was submitted"
                ));
            }
            if selected_deployment_substrate(&rpc, dep_bytes).await? != Some(substrate.into()) {
                return Err(anyhow!("The finalized deployment target does not match the requested substrate"));
            }

            let actions_meta: Vec<serde_json::Value> = bp
                .actions
                .iter()
                .map(|a| {
                    serde_json::json!({
                        "id": a.id.as_str(),
                        "summary": a.summary,
                        "parameters": a.params.iter().map(|p| serde_json::json!({
                            "name": p.name.as_str(),
                            "kind": format!("{:?}", p.ty),
                        })).collect::<Vec<_>>()
                    })
                })
                .collect();

            println!(
                "{}",
                serde_json::json!({
                    "ok": true,
                    "deploymentId": deployment_id,
                    "txHash": tx_hash,
                    "blockHash": block_hash,
                    "blockNumber": block_number,
                    "events": events,
                    "submissionStatus": "finalized",
                    "substrate": SubstrateTarget::from(substrate).label(),
                    "collections": bp.collections.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(),
                    "actions": actions_meta,
                })
            );
        }
        BridgeCommand::MigrateBlueprint { rpc, deployment, target } => {
            let dep_bytes = decode_hex_32(&deployment)?;
            let mut parts = target.trim().split('.');
            let major = parts.next().and_then(|s| s.parse::<u16>().ok())
                .ok_or_else(|| anyhow!("Target schema version must be major.minor.patch"))?;
            let minor = parts.next().and_then(|s| s.parse::<u16>().ok())
                .ok_or_else(|| anyhow!("Target schema version must be major.minor.patch"))?;
            let patch = parts.next().and_then(|s| s.parse::<u16>().ok())
                .ok_or_else(|| anyhow!("Target schema version must be major.minor.patch"))?;
            if parts.next().is_some() {
                return Err(anyhow!("Target schema version must be major.minor.patch"));
            }
            let target_ver = cerulea_blueprint::SchemaVersion { major, minor, patch };
            let current = installed_blueprint(&rpc, dep_bytes).await?;
            let migrated = current
                .migrate_schema(target_ver)
                .map_err(|fault| anyhow!("Schema migration rejected: {:?}", fault))?;
            let new_dep_bytes = migrated.blueprint.id().0;
            let calls = vec![cerulea_runtime::RuntimeCall::Logic(
                pallet_cerulea_logic::Call::migrate_blueprint_schema {
                    deployment: dep_bytes,
                    target: target_ver,
                },
            )];
            let receipts = submit_signed_calls_with_receipts(&rpc, calls).await?;
            let receipt = receipts.into_iter().next();
            let tx_hash = receipt.as_ref().map(|r| r.tx_hash.clone()).unwrap_or_default();
            let block_hash = receipt.as_ref().map(|r| r.block_hash.clone()).unwrap_or_default();
            let block_number = receipt.as_ref().map(|r| r.block_number).unwrap_or(0);
            let events = receipt.map(|r| r.events).unwrap_or_default();
            println!(
                "{}",
                serde_json::json!({
                    "ok": true,
                    "fromDeploymentId": deployment,
                    "toDeploymentId": encode_hex(&new_dep_bytes),
                    "fromSchema": format!("{}", migrated.from),
                    "toSchema": format!("{}", migrated.to),
                    "txHash": tx_hash,
                    "blockHash": block_hash,
                    "blockNumber": block_number,
                    "events": events,
                    "submissionStatus": "finalized",
                })
            );
        }
        BridgeCommand::ExecuteAction {
            rpc,
            deployment,
            action,
            args,
            calldata,
            budget_limit,
            sealed_values,
        } => {
            let dep_bytes = decode_hex_32(&deployment)?;
            let mut parsed_args: serde_json::Map<String, serde_json::Value> =
                serde_json::from_str(&args).context("Args must be a JSON object")?;
            let blueprint = installed_blueprint(&rpc, dep_bytes).await?;
            let declaration = blueprint.actions.iter().find(|declared| declared.id.as_str() == action)
                .ok_or_else(|| anyhow!("The installed Blueprint does not declare action `{}`", action))?;
            let mut bindings: pallet_cerulea_logic::Bindings = Vec::new();
            for param in &declaration.params {
                let name = param.name.as_str();
                let raw = parsed_args.remove(name)
                    .ok_or_else(|| anyhow!("Missing action parameter `{}`", name))?;
                let value = action_value_with_blueprint(raw, &param.ty, &blueprint)
                    .with_context(|| format!("Invalid action parameter `{}`", name))?;
                bindings.push((ParamName::new(name), value));
            }
            if !parsed_args.is_empty() {
                return Err(anyhow!("Action `{}` received undeclared parameters: {}", action,
                    parsed_args.keys().cloned().collect::<Vec<_>>().join(", ")));
            }

            let action_name = BoundedVec::try_from(action.as_bytes().to_vec())
                .map_err(|_| anyhow!("Action name too long"))?;
            let encoded_args = BoundedVec::try_from(bindings.encode())
                .map_err(|_| anyhow!("Action arguments exceed bound"))?;
            let action_key = action_name.encode();
            let target = action_storage_value(&rpc, "ActionSubstrates", dep_bytes, &action_key).await?
                .map(|bytes| decode_storage_value::<SubstrateTarget>(bytes, "ActionSubstrates"))
                .transpose()?
                .or(selected_deployment_substrate(&rpc, dep_bytes).await?)
                .unwrap_or(blueprint.meta.substrate);
            let sealed_writes: Vec<pallet_cerulea_collections::SealedFieldWrite> = if let Some(raw) = sealed_values {
                let values: Vec<serde_json::Value> = serde_json::from_str(&raw)
                    .context("sealed-values must be a JSON array")?;
                let mut writes = Vec::with_capacity(values.len());
                for value in values {
                    let collection = value["collection"].as_str().ok_or_else(|| anyhow!("Sealed value needs a collection"))?;
                    let field = value["field"].as_str().ok_or_else(|| anyhow!("Sealed value needs a field"))?;
                    if !blueprint.encrypted_fields.iter().any(|policy|
                        policy.collection.as_str() == collection && policy.field.as_str() == field) {
                        return Err(anyhow!("{}.{} is not encrypted in the installed Blueprint", collection, field));
                    }
                    let key_bytes = if let Some(key) = value["recordKey"].as_str() {
                        decode_hex_bytes(key)?
                    } else {
                        let parameter = value["recordArgument"].as_str().unwrap_or("record");
                        let (_, record) = bindings.iter().find(|(name, _)| name.as_str() == parameter)
                            .ok_or_else(|| anyhow!("No `{}` action argument exists to derive the record key", parameter))?;
                        let declared = blueprint.collections.iter().find(|item| item.id.as_str() == collection)
                            .ok_or_else(|| anyhow!("No collection `{}` exists", collection))?;
                        pallet_cerulea_state::key_bytes_of(declared, record)
                            .ok_or_else(|| anyhow!("Could not derive the record key from `{}`", parameter))?
                    };
                    let key = pallet_cerulea_schema::primitives::RecordKey::try_from(key_bytes)
                        .map_err(|_| anyhow!("Sealed value record key exceeds MaxKeyBytes"))?;
                    let epoch = value["epoch"].as_u64().and_then(|held| u32::try_from(held).ok())
                        .ok_or_else(|| anyhow!("Sealed value needs a u32 key epoch"))?;
                    let sealed = value["sealed"].as_str().ok_or_else(|| anyhow!("Sealed value needs ciphertext"))?;
                    writes.push(pallet_cerulea_collections::SealedFieldWrite {
                        collection: cerulea_blueprint::types::CollectionId::new(collection),
                        field: cerulea_blueprint::types::FieldName::new(field),
                        key, epoch, sealed: decode_hex_bytes(sealed)?,
                    });
                }
                writes
            } else { Vec::new() };
            let call = match target {
                SubstrateTarget::Native if !sealed_writes.is_empty() => {
                    let encoded_sealed = BoundedVec::try_from(sealed_writes.encode())
                        .map_err(|_| anyhow!("Sealed field values exceed the action payload bound"))?;
                    cerulea_runtime::RuntimeCall::Logic(pallet_cerulea_logic::Call::execute_action_with_sealed_fields {
                        deployment: dep_bytes, action: action_name, arguments: encoded_args, sealed_values: encoded_sealed,
                    })
                }
                SubstrateTarget::Native => cerulea_runtime::RuntimeCall::Logic(
                    pallet_cerulea_logic::Call::execute_action {
                        deployment: dep_bytes, action: action_name, arguments: encoded_args,
                    },
                ),
                SubstrateTarget::Evm | SubstrateTarget::Wasm => {
                    if !sealed_writes.is_empty() {
                        return Err(anyhow!("Atomic private-field actions currently require the native target"));
                    }
                    let artifact = action_storage_value(&rpc, "BlueprintActionArtifacts", dep_bytes, &action_key).await?
                        .ok_or_else(|| anyhow!("Action `{}` has no bound substrate artifact", action))?;
                    let artifact = decode_storage_value::<pallet_cerulea_logic::SubstrateArtifact>(
                        artifact, "BlueprintActionArtifacts",
                    )?;
                    match (target, artifact) {
                        (SubstrateTarget::Evm, pallet_cerulea_logic::SubstrateArtifact::Evm(address)) => {
                            let calldata = BoundedVec::try_from(decode_hex_bytes(&calldata)?)
                                .map_err(|_| anyhow!("EVM calldata exceeds the runtime bound"))?;
                            cerulea_runtime::RuntimeCall::Logic(pallet_cerulea_logic::Call::call_evm_action {
                                deployment: dep_bytes,
                                action: action_name,
                                arguments: encoded_args,
                                address,
                                calldata,
                                budget_limit,
                            })
                        }
                        (SubstrateTarget::Wasm, pallet_cerulea_logic::SubstrateArtifact::Wasm(code_hash)) => {
                            cerulea_runtime::RuntimeCall::Logic(pallet_cerulea_logic::Call::call_wasm_action {
                                deployment: dep_bytes,
                                action: action_name,
                                arguments: encoded_args,
                                code_hash,
                                fuel_limit: budget_limit,
                            })
                        }
                        _ => return Err(anyhow!("Action `{}` is bound to an artifact for a different substrate", action)),
                    }
                }
            };
            let calls = vec![call];
            let receipts = submit_signed_calls_with_receipts(&rpc, calls).await?;
            let receipt = receipts.into_iter().last();
            println!(
                "{}",
                serde_json::json!({
                    "ok": true,
                    "txHash": receipt.as_ref().map(|r| r.tx_hash.clone()).unwrap_or_default(),
                    "blockHash": receipt.as_ref().map(|r| r.block_hash.clone()).unwrap_or_default(),
                    "blockNumber": receipt.as_ref().map(|r| r.block_number).unwrap_or(0),
                    "events": receipt.map(|r| r.events).unwrap_or_default(),
                    "submissionStatus": "finalized",
                })
            );
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn action_values_use_declared_types_without_coercion() {
        assert_eq!(
            action_value(serde_json::json!("12.30"), &TypeExpr::Decimal { scale: 2 }).unwrap(),
            Value::Decimal(Decimal::new(1230, 2)),
        );
        assert!(action_value(serde_json::json!(12.3), &TypeExpr::Decimal { scale: 2 }).is_err());
        assert!(action_value(serde_json::json!("12.345"), &TypeExpr::Decimal { scale: 2 }).is_err());
        assert!(action_value(serde_json::json!("true"), &TypeExpr::Bool).is_err());
        assert!(action_value(serde_json::json!(-1), &TypeExpr::Timestamp).is_err());
        assert!(action_value(serde_json::json!("not-a-hash"), &TypeExpr::Hash).is_err());
        assert!(decode_hex_32(&"é".repeat(32)).is_err());
    }

    #[test]
    fn canonical_round_trip_reports_the_first_dropped_field() {
        let canonical = serde_json::to_value(Blueprint::default()).unwrap();
        let mut supplied = canonical.clone();
        supplied["modules"] = serde_json::json!([{"id": "payments"}]);
        assert_eq!(
            first_json_difference(&supplied, &canonical, "blueprint"),
            Some("blueprint.modules".to_string()),
        );
    }
}
