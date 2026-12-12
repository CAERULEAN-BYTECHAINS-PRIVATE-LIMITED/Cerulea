//! First-party Cerulea APIs write bridge for submitting Blueprints and actions
//! to `cerulea-node` using Cerulea's own runtime and Blueprint crates.

use anyhow::{anyhow, Context, Result};
use cerulea_blueprint::{
    types::{Decimal, Hash32, Identity, ParamName, Timestamp, TypeExpr, Value},
    Blueprint,
};
use clap::{Parser, Subcommand};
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
    /// Validate, encode, sign, and submit a canonical on-chain Blueprint.
    InstallBlueprint {
        #[arg(long, default_value = "http://127.0.0.1:9944")]
        rpc: String,
        #[arg(long)]
        input: String,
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

async fn submit_signed_calls(
    rpc_url: &str,
    calls: Vec<cerulea_runtime::RuntimeCall>,
) -> Result<Vec<String>> {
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
                    "state_getStorage", rpc_params![events_key.clone(), block_hash],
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
                    let outcome = records.iter().find_map(|record| {
                        if record.phase != frame_system::Phase::ApplyExtrinsic(index) {
                            return None;
                        }
                        match &record.event {
                            cerulea_runtime::RuntimeEvent::System(frame_system::Event::ExtrinsicSuccess { .. }) => Some(Ok(())),
                            cerulea_runtime::RuntimeEvent::System(frame_system::Event::ExtrinsicFailed { dispatch_error, .. }) => {
                                Some(Err(anyhow!("Transaction {} failed on-chain: {:?}", hash, dispatch_error)))
                            }
                            _ => None,
                        }
                    }).ok_or_else(|| anyhow!("Transaction {} was included without a dispatch outcome", hash))?;
                    outcome?;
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
    Ok(hashes)
}

#[tokio::main]
async fn main() -> Result<()> {
    let args = BridgeArgs::parse();
    match args.command {
        BridgeCommand::InstallBlueprint { rpc, input } => {
            let raw = std::fs::read_to_string(&input)
                .with_context(|| format!("Failed to read {}", input))?;
            let bp: Blueprint = serde_json::from_str(&raw).context(
                "The saved Studio document is not yet compatible with the on-chain Blueprint schema; refusing to discard its sections during installation",
            )?;
            let supplied: serde_json::Value = serde_json::from_str(&raw)?;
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
                pallet_cerulea_logic::Call::install_blueprint { blueprint: bounded },
            )];
            let hashes = submit_signed_calls(&rpc, calls).await?;
            let tx_hash = hashes.into_iter().next().unwrap_or_default();

            let installed = installed_blueprint(&rpc, dep_bytes).await?;
            if installed != bp || installed.id().0 != dep_bytes {
                return Err(anyhow!(
                    "The finalized deployment does not contain the exact Blueprint that was submitted"
                ));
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
                    "submissionStatus": "finalized",
                    "collections": bp.collections.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(),
                    "actions": actions_meta,
                })
            );
        }
        BridgeCommand::ExecuteAction {
            rpc,
            deployment,
            action,
            args,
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
                let value = action_value(raw, &param.ty)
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

            let calls = vec![cerulea_runtime::RuntimeCall::Logic(
                pallet_cerulea_logic::Call::execute_action {
                    deployment: dep_bytes,
                    action: action_name,
                    arguments: encoded_args,
                },
            )];
            let hashes = submit_signed_calls(&rpc, calls).await?;
            let tx_hash = hashes.into_iter().last().unwrap_or_default();
            println!(
                "{}",
                serde_json::json!({
                    "ok": true,
                    "txHash": tx_hash,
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
