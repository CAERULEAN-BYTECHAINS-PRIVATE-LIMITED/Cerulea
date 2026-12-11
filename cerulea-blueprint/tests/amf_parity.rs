use std::collections::BTreeMap;

use cerulea_blueprint::{
    actions::{
        AccessEntry, Action, BlockDefinition, BlockSource, Effect, Param, TransactionClass,
    },
    collections::{KeyRange, KeySelector},
    expression::Expr,
    types::{
        ActionId, BlockId, CollectionId, FieldPath, ParamName, StateId, Timestamp, TypeExpr,
        Value, WorkflowId,
    },
    Identity, Path,
};
use serde::Deserialize;

#[derive(Deserialize)]
struct GoldenFile {
    composedBlocks: Vec<GoldenBlock>,
    actions: Vec<GoldenAction>,
    expected: Vec<GoldenExpected>,
}

#[derive(Deserialize)]
struct GoldenBlock {
    id: String,
    effects: Vec<GoldenEffect>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GoldenAction {
    name: String,
    params: Vec<GoldenParam>,
    transaction_class: String,
    effects: Vec<GoldenEffect>,
    #[serde(default)]
    compensation: Vec<GoldenEffect>,
}

#[derive(Deserialize)]
struct GoldenParam {
    name: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GoldenEffect {
    kind: String,
    #[serde(default)]
    collection: String,
    #[serde(default)]
    key_selector: Option<String>,
    #[serde(default)]
    prefix: Option<String>,
    #[serde(default)]
    block: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GoldenExpected {
    action: String,
    transaction_class: String,
    reads: Vec<GoldenAccess>,
    writes: Vec<GoldenAccess>,
}

#[derive(Deserialize, Debug, PartialEq, Eq)]
struct GoldenAccess {
    collection: String,
    span: String,
}

struct GoldenBlocks(BTreeMap<BlockId, BlockDefinition>);

impl BlockSource for GoldenBlocks {
    fn block(&self, id: &BlockId) -> Option<&BlockDefinition> {
        self.0.get(id)
    }
}

fn parse_selector(eff: &GoldenEffect) -> KeySelector {
    if let Some(prefix) = &eff.prefix {
        if let Some(p) = prefix.strip_prefix("param:") {
            return KeySelector::Prefix(Expr::bound(p));
        }
        return KeySelector::Prefix(Expr::Literal(Value::Text(prefix.clone())));
    }
    match eff.key_selector.as_deref() {
        Some("*") => KeySelector::Full,
        Some(expr) if expr.starts_with("param:") => {
            KeySelector::Exact(Expr::bound(expr.trim_start_matches("param:")))
        }
        Some(lit) => KeySelector::Exact(Expr::Literal(Value::Text(lit.to_string()))),
        None => KeySelector::Full,
    }
}

fn to_effect(eff: &GoldenEffect) -> Effect {
    match eff.kind.as_str() {
        "read" => Effect::Read {
            collection: CollectionId::new(&eff.collection),
            key: parse_selector(eff),
            binding: ParamName::new("rec"),
            element: TypeExpr::Text,
        },
        "prefix_scan" => Effect::Read {
            collection: CollectionId::new(&eff.collection),
            key: parse_selector(eff),
            binding: ParamName::new("rec"),
            element: TypeExpr::Text,
        },
        "insert" => Effect::Insert {
            collection: CollectionId::new(&eff.collection),
            key: parse_selector(eff),
            record: Expr::Literal(Value::Text("ok".to_string())),
        },
        "update" => Effect::Update {
            collection: CollectionId::new(&eff.collection),
            key: parse_selector(eff),
            field: FieldPath::parse("status"),
            value: Expr::Literal(Value::Text("settled".to_string())),
        },
        "delete" => Effect::Delete {
            collection: CollectionId::new(&eff.collection),
            key: parse_selector(eff),
        },
        "transition" => Effect::Transition {
            workflow: WorkflowId::new("wf"),
            collection: CollectionId::new(&eff.collection),
            key: parse_selector(eff),
            to: StateId::new("archived"),
        },
        "fold" => Effect::Emit {
            event: cerulea_blueprint::types::EventId::new("folded"),
            payload: Expr::Fold(cerulea_blueprint::fold::FoldExpr {
                source: cerulea_blueprint::fold::FoldSource::Collection {
                    collection: CollectionId::new(&eff.collection),
                    keys: parse_selector(eff),
                    element: TypeExpr::Text,
                },
                binding: ParamName::new("item"),
                initial: Box::new(Expr::Literal(Value::Int(0))),
                accumulator: ParamName::new("acc"),
                step: Box::new(Expr::bound("acc")),
                limit: 10,
            }),
        },
        "run_block" => Effect::RunBlock {
            block: BlockId::new(eff.block.as_deref().unwrap_or("")),
            arguments: vec![],
        },
        other => panic!("unsupported golden effect kind: {other}"),
    }
}

fn span_label(range: &KeyRange) -> &'static str {
    match range {
        KeyRange::Exact(_) => "exact",
        KeyRange::Prefix(_) => "prefix",
        KeyRange::Full => "full",
    }
}

fn merge_spans(entries: &[AccessEntry]) -> Vec<GoldenAccess> {
    let rank = |s: &str| match s {
        "exact" => 1,
        "prefix" => 2,
        "full" => 3,
        _ => 0,
    };
    let mut map: BTreeMap<String, &'static str> = BTreeMap::new();
    for e in entries {
        let s = span_label(&e.range);
        map.entry(e.collection.as_str().to_string())
            .and_modify(|prev| {
                if rank(s) > rank(prev) {
                    *prev = s;
                }
            })
            .or_insert(s);
    }
    map.into_iter()
        .map(|(collection, span)| GoldenAccess {
            collection,
            span: span.to_string(),
        })
        .collect()
}

#[test]
fn rust_blueprint_matches_shared_amf_golden_vectors() {
    let raw = include_str!("amf_golden_vectors.json");
    let golden: GoldenFile = serde_json::from_str(raw).expect("valid golden JSON");

    let mut blocks = BTreeMap::new();
    for b in &golden.composedBlocks {
        blocks.insert(
            BlockId::new(&b.id),
            BlockDefinition {
                id: BlockId::new(&b.id),
                summary: "golden".to_string(),
                params: vec![],
                effects: b.effects.iter().map(to_effect).collect(),
            },
        );
    }
    let block_source = GoldenBlocks(blocks);

    for (idx, act) in golden.actions.iter().enumerate() {
        let class = match act.transaction_class.as_str() {
            "routine" => TransactionClass::Routine,
            "financial" => TransactionClass::Financial,
            "structural" => TransactionClass::Structural,
            "constitutional" => TransactionClass::Constitutional,
            other => panic!("unknown class: {other}"),
        };
        let rust_action = Action {
            id: ActionId::new(&act.name),
            summary: "golden".to_string(),
            params: act
                .params
                .iter()
                .map(|p| Param {
                    name: ParamName::new(&p.name),
                    ty: TypeExpr::Text,
                })
                .collect(),
            roles: vec![],
            preconditions: vec![],
            effects: act.effects.iter().map(to_effect).collect(),
            compensation: act.compensation.iter().map(to_effect).collect(),
            class,
        };
        let mut args = BTreeMap::new();
        for p in &act.params {
            args.insert(ParamName::new(&p.name), Value::Text(format!("{}-val", p.name)));
        }

        let manifest = rust_action
            .derive_manifest(
                &args,
                Identity::from_bytes([1u8; 32]),
                Timestamp::new(1),
                &block_source,
                &Path::root(),
            )
            .expect("derive_manifest succeeds");

        let expected = &golden.expected[idx];
        assert_eq!(manifest.action.as_str(), expected.action);
        assert_eq!(merge_spans(&manifest.reads), expected.reads);
        assert_eq!(merge_spans(&manifest.writes), expected.writes);
        let expected_class = match expected.transaction_class.as_str() {
            "routine" => TransactionClass::Routine,
            "financial" => TransactionClass::Financial,
            "structural" => TransactionClass::Structural,
            "constitutional" => TransactionClass::Constitutional,
            _ => unreachable!(),
        };
        assert_eq!(manifest.class, expected_class);
    }
}
