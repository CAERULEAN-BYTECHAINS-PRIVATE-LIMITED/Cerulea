//! First-party Cerulea APIs write bridge for submitting Blueprints and actions
//! to `cerulea-node` using Cerulea's own runtime and Blueprint crates.

use anyhow::{anyhow, Context, Result};
use cerulea_blueprint::{
    actions::{Action, Effect, Param, TransactionClass},
    collections::{Collection, KeySelector, PurposeDeclaration},
    expression::Expr,
    governance::{ChangeProcess, ChangeStage, Governance, QuorumRule, UpgradeAuthority},
    identities::{Identities, OrganisationUnit, RoleDef},
    permissions::{Capability, CapabilityEntry, Permissions},
    types::{
        ActionId, CollectionId, FieldDef, FieldName, Hash32, Identity, ParamName, RecordDef,
        RoleId, Timestamp, TypeDef, TypeExpr, TypeId, UnitId, Value,
    },
    Blueprint, BlueprintMeta,
};
use clap::{Parser, Subcommand};
use codec::Encode;
use frame_support::BoundedVec;
use jsonrpsee::core::client::ClientT;
use jsonrpsee::http_client::HttpClientBuilder;
use jsonrpsee::rpc_params;
use serde::Deserialize;
use sp_core::crypto::Ss58Codec;
use sp_core::Pair;
use sp_keyring::Ed25519Keyring;
use sp_runtime::traits::SaturatedConversion;

#[derive(Parser)]
#[command(name = "cerulea-api-bridge")]
struct BridgeArgs {
    #[command(subcommand)]
    command: BridgeCommand,
}

#[derive(Subcommand)]
enum BridgeCommand {
    /// Validate, encode, sign, and submit a Blueprint (or Studio schema JSON) to cerulea-node.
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
        #[arg(long, default_value = "{}")]
        types: String,
    },
}

#[derive(Deserialize)]
struct StudioFieldInput {
    name: String,
    #[serde(rename = "type", default = "default_field_type")]
    field_type: String,
    #[serde(default)]
    description: String,
}

fn default_field_type() -> String {
    "string".to_string()
}

#[derive(Deserialize)]
struct StudioEntityInput {
    name: String,
    #[serde(default)]
    description: String,
    #[serde(default)]
    fields: Vec<StudioFieldInput>,
}

#[derive(Deserialize)]
struct StudioSpecInput {
    name: String,
    #[serde(default)]
    summary: String,
    #[serde(default)]
    entities: Vec<StudioEntityInput>,
}

fn sanitize_ident(raw: &str, fallback: &str) -> String {
    let mut out = String::new();
    for ch in raw.trim().to_lowercase().chars() {
        if ch.is_ascii_alphanumeric() || ch == '_' {
            out.push(ch);
        } else if (ch == '-' || ch == ' ') && !out.ends_with('_') {
            out.push('_');
        }
    }
    let trimmed = out.trim_matches('_').to_string();
    if trimmed.is_empty() {
        fallback.to_string()
    } else {
        trimmed
    }
}

fn map_studio_type(raw: &str) -> TypeExpr {
    match raw.trim().to_lowercase().as_str() {
        "int" | "integer" => TypeExpr::Integer,
        "float" | "decimal" | "number" => TypeExpr::Decimal { scale: 2 },
        "boolean" | "bool" => TypeExpr::Bool,
        "datetime" | "timestamp" | "date" => TypeExpr::Timestamp,
        "address" | "identity" => TypeExpr::Identity,
        "bytes32" | "hash" => TypeExpr::Hash,
        _ => TypeExpr::Text,
    }
}

fn build_blueprint_from_studio_spec(spec: StudioSpecInput) -> Result<Blueprint> {
    if spec.entities.is_empty() {
        return Err(anyhow!(
            "No entities/collections found in your Studio project. Add at least one entity in Step 3 (Data Schema) before installing on-chain."
        ));
    }

    let summary = if spec.summary.trim().is_empty() {
        format!("Cerulea application {}", spec.name)
    } else {
        spec.summary.clone()
    };

    let mut bp = Blueprint::new(BlueprintMeta::new(
        spec.name.trim(),
        &summary,
        "Cerulea Studio",
    ));

    bp.identities = Identities {
        units: vec![OrganisationUnit::top(
            "default",
            "Default Unit",
            "Workspace unit.",
        )],
        roles: vec![RoleDef::new(
            "member",
            Some("default"),
            "Member",
            "Authenticated application user.",
        )],
        credentials: vec![],
        delegations: vec![],
    };

    let mut types = Vec::new();
    let mut collections = Vec::new();
    let mut perm_entries = Vec::new();
    let mut actions = Vec::new();

    for (idx, ent) in spec.entities.iter().enumerate() {
        let col_ident = sanitize_ident(&ent.name, &format!("entity_{}", idx));
        let type_ident = format!("{}_record", col_ident);

        let mut field_defs = Vec::new();
        let mut params = Vec::new();
        let mut record_expr_fields = Vec::new();

        // Ensure a primary key field exists
        let mut pk_name: Option<String> = None;
        for (f_idx, f) in ent.fields.iter().enumerate() {
            let f_name = sanitize_ident(&f.name, &format!("field_{}", f_idx));
            if f_name == "createdat" || f_name == "updatedat" || f_name == "created_at" || f_name == "updated_at" {
                continue;
            }
            if pk_name.is_none() {
                pk_name = Some(f_name.clone());
            }
            let f_type = map_studio_type(&f.field_type);
            let f_doc = if f.description.trim().is_empty() {
                format!("Field {}", f_name)
            } else {
                f.description.clone()
            };
            field_defs.push(FieldDef::new(&f_name, f_type.clone(), &f_doc));
            params.push(Param::new(&f_name, f_type, &f_doc));
            record_expr_fields.push((FieldName::new(&f_name), Expr::bound(&f_name)));
        }

        if field_defs.is_empty() {
            let fallback_pk = "id".to_string();
            pk_name = Some(fallback_pk.clone());
            field_defs.push(FieldDef::new(&fallback_pk, TypeExpr::Text, "Record identifier."));
            params.push(Param::new(&fallback_pk, TypeExpr::Text, "Record identifier."));
            record_expr_fields.push((FieldName::new(&fallback_pk), Expr::bound(&fallback_pk)));
        }

        let pk = pk_name.unwrap_or_else(|| "id".to_string());
        let ent_doc = if ent.description.trim().is_empty() {
            format!("Records for {}", ent.name)
        } else {
            ent.description.clone()
        };

        types.push(TypeDef::Record(RecordDef {
            id: TypeId::new(&type_ident),
            fields: field_defs,
            summary: ent_doc.clone(),
        }));

        let mut col = Collection::new(&col_ident, &type_ident, &pk, &ent_doc);
        col.purpose = PurposeDeclaration::new(&ent_doc, &[col_ident.as_str()]);
        collections.push(col);

        let action_id = format!("create_{}", col_ident);

        perm_entries.push(
            CapabilityEntry::grant("member", &col_ident, Capability::Read)
                .for_purposes(&[col_ident.as_str()]),
        );
        perm_entries.push(CapabilityEntry::grant("member", &col_ident, Capability::Insert));
        perm_entries.push(CapabilityEntry::grant(
            "member",
            &col_ident,
            Capability::Invoke(ActionId::new(&action_id)),
        ));

        let mut act = Action::new(&action_id, &format!("Create a record in {}.", col_ident));
        act.params = params;
        act.roles = vec![RoleId::new("member")];
        act.class = TransactionClass::Routine;
        act.effects = vec![Effect::Insert {
            collection: CollectionId::new(&col_ident),
            key: KeySelector::Exact(Expr::bound(&pk)),
            record: Expr::MakeRecord {
                type_id: TypeId::new(&type_ident),
                fields: record_expr_fields,
            },
        }];
        actions.push(act);
    }

    bp.types = types;
    bp.collections = collections;
    bp.permissions = Permissions { entries: perm_entries };
    bp.actions = actions;
    bp.governance = Governance {
        authority: UpgradeAuthority::new(&["member"], 67, 1),
        quorum: vec![QuorumRule::standard(TransactionClass::Routine)],
        process: ChangeProcess {
            stages: vec![ChangeStage::new(
                "review",
                &["member"],
                86_400_000,
                "Standard review stage.",
            )],
        },
    };

    let _ = UnitId::new("default");
    Ok(bp)
}

fn decode_hex_32(hex_str: &str) -> Result<[u8; 32]> {
    let clean = hex_str.trim().strip_prefix("0x").unwrap_or(hex_str.trim());
    if clean.len() != 64 {
        return Err(anyhow!("Expected 32-byte hex string, got {} chars", clean.len()));
    }
    let mut out = [0u8; 32];
    for i in 0..32 {
        out[i] = u8::from_str_radix(&clean[i * 2..i * 2 + 2], 16)
            .with_context(|| format!("Invalid hex at byte {}", i))?;
    }
    Ok(out)
}

fn encode_hex(bytes: &[u8]) -> String {
    let mut s = String::with_capacity(2 + bytes.len() * 2);
    s.push_str("0x");
    for b in bytes {
        s.push_str(&format!("{:02x}", b));
    }
    s
}

fn parse_32_bytes(s: &str) -> [u8; 32] {
    if let Ok(arr) = decode_hex_32(s) {
        return arr;
    }
    if let Ok(acct) = sp_runtime::AccountId32::from_ss58check(s.trim()) {
        return *acct.as_ref();
    }
    sp_core::blake2_256(s.trim().as_bytes())
}

fn ensure_member_role_calls(
    dep_bytes: [u8; 32],
    account_id: &cerulea_runtime::AccountId,
) -> Result<Vec<cerulea_runtime::RuntimeCall>> {
    let id_bytes: [u8; 32] = *account_id.as_ref();
    let role_name = BoundedVec::try_from(b"member".to_vec())
        .map_err(|_| anyhow!("Role name too long"))?;
    let role_title = BoundedVec::try_from(b"Member".to_vec())
        .map_err(|_| anyhow!("Role title too long"))?;
    Ok(vec![
        cerulea_runtime::RuntimeCall::Identity(pallet_cerulea_identity::Call::register_account {
            who: account_id.clone(),
            identity: id_bytes,
        }),
        cerulea_runtime::RuntimeCall::Identity(pallet_cerulea_identity::Call::define_role {
            deployment: dep_bytes,
            role: role_name.clone(),
            unit: None,
            requires: BoundedVec::default(),
            title: role_title,
        }),
        cerulea_runtime::RuntimeCall::Identity(pallet_cerulea_identity::Call::assign_role {
            deployment: dep_bytes,
            who: account_id.clone(),
            role: role_name,
            expires_at: None,
        }),
    ])
}

fn ensure_collection_permission_calls(
    dep_bytes: [u8; 32],
    collection_names: &[&str],
    action_names: &[&str],
) -> Result<Vec<cerulea_runtime::RuntimeCall>> {
    use pallet_cerulea_permission::{CapabilityKey, GrantPayload};
    let role_name = BoundedVec::try_from(b"member".to_vec())
        .map_err(|_| anyhow!("Role name too long"))?;
    let payload_bytes = GrantPayload::everything().encode();
    let payload = BoundedVec::try_from(payload_bytes)
        .map_err(|_| anyhow!("Grant payload too large"))?;
    let mut out = Vec::new();
    for col in collection_names {
        let col_name = BoundedVec::try_from(col.as_bytes().to_vec())
            .map_err(|_| anyhow!("Collection name too long"))?;
        for capability in [
            CapabilityKey::Read,
            CapabilityKey::Insert,
            CapabilityKey::Update,
            CapabilityKey::Delete,
        ] {
            out.push(cerulea_runtime::RuntimeCall::Permission(
                pallet_cerulea_permission::Call::grant {
                    deployment: dep_bytes,
                    role: role_name.clone(),
                    collection: col_name.clone(),
                    capability,
                    payload: payload.clone(),
                },
            ));
        }
        for act in action_names {
            let act_name = BoundedVec::try_from(act.as_bytes().to_vec())
                .map_err(|_| anyhow!("Action name too long"))?;
            out.push(cerulea_runtime::RuntimeCall::Permission(
                pallet_cerulea_permission::Call::grant {
                    deployment: dep_bytes,
                    role: role_name.clone(),
                    collection: col_name.clone(),
                    capability: CapabilityKey::Invoke(act_name),
                    payload: payload.clone(),
                },
            ));
        }
    }
    Ok(out)
}

async fn submit_signed_calls(
    rpc_url: &str,
    calls: Vec<cerulea_runtime::RuntimeCall>,
) -> Result<Vec<String>> {
    let client = HttpClientBuilder::default().build(rpc_url)?;
    let sender = Ed25519Keyring::Alice.pair();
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
    Ok(hashes)
}

#[tokio::main]
async fn main() -> Result<()> {
    let args = BridgeArgs::parse();
    match args.command {
        BridgeCommand::InstallBlueprint { rpc, input } => {
            let raw = std::fs::read_to_string(&input)
                .with_context(|| format!("Failed to read {}", input))?;
            let bp: Blueprint = match serde_json::from_str::<Blueprint>(&raw) {
                Ok(full) => full,
                Err(_) => {
                    let spec: StudioSpecInput = serde_json::from_str(&raw)
                        .context("Input must be a Blueprint JSON or Studio schema JSON")?;
                    build_blueprint_from_studio_spec(spec)?
                }
            };

            bp.validate()
                .map_err(|r| anyhow!("Blueprint validation failed: {:?}", r))?;
            let dep_bytes = bp.id().0;
            let deployment_id = encode_hex(&dep_bytes);
            let encoded_bp = bp.encode();
            let bounded = BoundedVec::try_from(encoded_bp)
                .map_err(|_| anyhow!("Blueprint exceeds MaxBlueprintBytes"))?;

            let sender = Ed25519Keyring::Alice.pair();
            let account_id: cerulea_runtime::AccountId = sp_runtime::AccountId32::from(sender.public());
            let mut calls = vec![cerulea_runtime::RuntimeCall::Logic(
                pallet_cerulea_logic::Call::install_blueprint { blueprint: bounded },
            )];
            calls.extend(ensure_member_role_calls(dep_bytes, &account_id)?);
            let col_refs: Vec<&str> = bp.collections.iter().map(|c| c.id.as_str()).collect();
            let act_refs: Vec<&str> = bp.actions.iter().map(|a| a.id.as_str()).collect();
            calls.extend(ensure_collection_permission_calls(dep_bytes, &col_refs, &act_refs)?);
            let hashes = submit_signed_calls(&rpc, calls).await?;
            let tx_hash = hashes.into_iter().next().unwrap_or_default();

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
            types,
        } => {
            let dep_bytes = decode_hex_32(&deployment)?;
            let parsed_args: serde_json::Map<String, serde_json::Value> =
                serde_json::from_str(&args).context("Args must be a JSON object")?;
            let parsed_types: serde_json::Map<String, serde_json::Value> =
                serde_json::from_str(&types).unwrap_or_default();
            let mut bindings: pallet_cerulea_logic::Bindings = Vec::new();
            for (k, v) in parsed_args {
                let kind = parsed_types
                    .get(&k)
                    .and_then(|t| t.as_str())
                    .unwrap_or("Text")
                    .to_lowercase();
                let val = if kind.contains("identity") || kind.contains("address") {
                    Value::Identity(Identity(parse_32_bytes(&v.as_str().map(|s| s.to_string()).unwrap_or_else(|| v.to_string()))))
                } else if kind.contains("hash") || kind.contains("bytes32") {
                    Value::Hash(Hash32(parse_32_bytes(&v.as_str().map(|s| s.to_string()).unwrap_or_else(|| v.to_string()))))
                } else if kind.contains("timestamp") || kind.contains("date") {
                    let ms = v.as_i64().or_else(|| v.as_str().and_then(|s| s.parse::<i64>().ok())).unwrap_or(0) as u64;
                    Value::Timestamp(Timestamp::from_millis(ms))
                } else {
                    match v {
                        serde_json::Value::String(s) => Value::Text(s),
                        serde_json::Value::Bool(b) => Value::Bool(b),
                        serde_json::Value::Number(n) => {
                            if let Some(i) = n.as_i64() {
                                Value::Integer(i as i128)
                            } else {
                                Value::Text(n.to_string())
                            }
                        }
                        other => Value::Text(other.to_string()),
                    }
                };
                bindings.push((ParamName::new(&k), val));
            }

            let action_name = BoundedVec::try_from(action.as_bytes().to_vec())
                .map_err(|_| anyhow!("Action name too long"))?;
            let encoded_args = BoundedVec::try_from(bindings.encode())
                .map_err(|_| anyhow!("Action arguments exceed bound"))?;

            let sender = Ed25519Keyring::Alice.pair();
            let account_id: cerulea_runtime::AccountId = sp_runtime::AccountId32::from(sender.public());
            let mut calls = ensure_member_role_calls(dep_bytes, &account_id)?;
            if let Some(col_name) = action.strip_prefix("create_") {
                calls.extend(ensure_collection_permission_calls(
                    dep_bytes,
                    &[col_name],
                    &[action.as_str()],
                )?);
            }
            calls.push(cerulea_runtime::RuntimeCall::Logic(
                pallet_cerulea_logic::Call::execute_action {
                    deployment: dep_bytes,
                    action: action_name,
                    arguments: encoded_args,
                },
            ));
            let hashes = submit_signed_calls(&rpc, calls).await?;
            let tx_hash = hashes.into_iter().last().unwrap_or_default();
            println!(
                "{}",
                serde_json::json!({
                    "ok": true,
                    "txHash": tx_hash,
                })
            );
        }
    }
    Ok(())
}
