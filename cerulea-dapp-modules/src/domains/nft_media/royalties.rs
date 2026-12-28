use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "royalties",
    title: "Royalty Standard",
    raw_category: "nft-and-media",
    domain: DappDomain::NftMedia,
    division: None,
    blurb: "EIP-2981 royalties for creators.",
    depends_on: &["erc721"],
    entity_preset_count: 1,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["RoyaltyConfig"];

pub const ACTIONS: &[&str] = &[
    "set_collection_royalty",
    "set_token_royalty",
    "royalty_info",
    "split_payout",
    "remove_token_override",
];

/// Builds the Blueprint fragment contributed by royalties.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

pub use super::handlers::calculate_royalty;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RoyaltyRecipient {
    pub address: String,
    pub share_bps: u16,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RoyaltyConfig {
    pub bps: u16,
    pub recipients: Vec<RoyaltyRecipient>,
}

impl RoyaltyConfig {
    pub fn validate(&self) -> Result<(), ModuleError> {
        if self.bps > 10_000 {
            return Err(ModuleError::InvalidInput("Royalty bps cannot exceed 10000.".into()));
        }
        if self.recipients.is_empty() {
            return Err(ModuleError::InvalidInput("At least one royalty recipient is required.".into()));
        }
        let mut total_share: u32 = 0;
        for r in &self.recipients {
            if r.address.trim().is_empty() {
                return Err(ModuleError::InvalidInput("Recipient address is required.".into()));
            }
            if r.share_bps == 0 {
                return Err(ModuleError::InvalidInput("Recipient share_bps must be positive.".into()));
            }
            total_share += u32::from(r.share_bps);
        }
        if total_share != 10_000 {
            return Err(ModuleError::InvalidInput("Recipient shares must sum to exactly 10000 bps.".into()));
        }
        Ok(())
    }
}

/// Stateful EIP-2981 royalty registry with per-token overrides and multi-recipient splits.
#[derive(Debug, Default)]
pub struct RoyaltyEngine {
    collections: BTreeMap<String, RoyaltyConfig>,
    token_overrides: BTreeMap<(String, u64), RoyaltyConfig>,
}

impl RoyaltyEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn set_collection_royalty(
        &mut self,
        collection: &str,
        config: RoyaltyConfig,
    ) -> Result<(), ModuleError> {
        if collection.trim().is_empty() {
            return Err(ModuleError::InvalidInput("Collection identifier is required.".into()));
        }
        config.validate()?;
        self.collections.insert(collection.to_string(), config);
        Ok(())
    }

    pub fn set_token_royalty(
        &mut self,
        collection: &str,
        token_id: u64,
        config: RoyaltyConfig,
    ) -> Result<(), ModuleError> {
        if collection.trim().is_empty() {
            return Err(ModuleError::InvalidInput("Collection identifier is required.".into()));
        }
        config.validate()?;
        self.token_overrides.insert((collection.to_string(), token_id), config);
        Ok(())
    }

    pub fn remove_token_override(&mut self, collection: &str, token_id: u64) -> Option<RoyaltyConfig> {
        self.token_overrides.remove(&(collection.to_string(), token_id))
    }

    pub fn royalty_info(
        &self,
        collection: &str,
        token_id: u64,
        sale_price: u128,
    ) -> Result<(u128, Vec<(String, u128)>), ModuleError> {
        let cfg = self
            .token_overrides
            .get(&(collection.to_string(), token_id))
            .or_else(|| self.collections.get(collection))
            .ok_or_else(|| ModuleError::NotFound(format!("No royalty config for '{collection}'.")))?;
        let total = calculate_royalty(sale_price, cfg.bps)?;
        let mut allocated = 0u128;
        let mut splits = Vec::with_capacity(cfg.recipients.len());
        for (idx, r) in cfg.recipients.iter().enumerate() {
            let amt = if idx + 1 == cfg.recipients.len() {
                total.saturating_sub(allocated)
            } else {
                let share = total.saturating_mul(u128::from(r.share_bps)) / 10_000;
                allocated = allocated.saturating_add(share);
                share
            };
            splits.push((r.address.clone(), amt));
        }
        Ok((total, splits))
    }
}

pub use crate::types::{FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER, route_storage, sql_ddl};

pub const ROYALTIES_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "collection", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "bps", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "recipients", field_type: "json", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::NftMedia);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
        assert!(!frag.action_names.is_empty());
    }

    #[test]
    fn calculates_eip2981_royalty_and_rejects_invalid_bps() {
        assert_eq!(calculate_royalty(10_000, 750).unwrap(), 750);
        assert!(calculate_royalty(10_000, 10_001).is_err());
    }

    #[test]
    fn engine_splits_royalties_and_supports_token_overrides() {
        let mut engine = RoyaltyEngine::new();
        let cfg = RoyaltyConfig {
            bps: 500,
            recipients: vec![
                RoyaltyRecipient { address: "0xcreator".into(), share_bps: 7_000 },
                RoyaltyRecipient { address: "0xcollab".into(), share_bps: 3_000 },
            ],
        };
        engine.set_collection_royalty("col-1", cfg).unwrap();
        let (total, splits) = engine.royalty_info("col-1", 1, 10_000).unwrap();
        assert_eq!(total, 500);
        assert_eq!(splits, vec![("0xcreator".into(), 350), ("0xcollab".into(), 150)]);
        assert!(engine
            .set_token_royalty(
                "col-1",
                2,
                RoyaltyConfig {
                    bps: 1_000,
                    recipients: vec![RoyaltyRecipient { address: "0xsolo".into(), share_bps: 5_000 }],
                },
            )
            .is_err());
    }

    #[test]
    fn routes_storage_and_generates_sql_ddl() {
        let mut row = BTreeMap::new();
        row.insert("collection".into(), "col-1".into());
        row.insert("bps".into(), "500".into());
        row.insert("recipients".into(), "[]".into());
        let (on_chain, local_db) = route_storage(ROYALTIES_SCHEMA, &row);
        assert_eq!(on_chain.get("collection").map(String::as_str), Some("col-1"));
        assert_eq!(local_db.get("collection").map(String::as_str), Some(ON_CHAIN_DB_MARKER));
        assert_eq!(local_db.get("recipients").map(String::as_str), Some("[]"));
        assert!(sql_ddl("royalties", ROYALTIES_SCHEMA).contains("DEFAULT 'stored_on_chain'"));
    }
}
