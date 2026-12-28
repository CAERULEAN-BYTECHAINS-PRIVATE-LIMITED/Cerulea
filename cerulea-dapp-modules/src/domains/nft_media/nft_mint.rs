use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "nft-mint",
    title: "NFT Minting",
    raw_category: "nft-and-media",
    domain: DappDomain::NftMedia,
    division: None,
    blurb: "Phased drops, allowlists, limits, and royalties.",
    depends_on: &["erc721"],
    entity_preset_count: 1,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["MintJob"];

/// Builds the Blueprint fragment contributed by nft-mint.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

use std::collections::BTreeSet;
use crate::types::ModuleError;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MintPhase { Closed, Allowlist, Public }

/// Phased NFT minting engine enforcing allowlist, per-wallet cap, supply cap, and payment.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NftMintEngine {
    pub phase: MintPhase,
    pub max_supply: u64,
    pub minted: u64,
    pub price: u128,
    pub max_per_wallet: u64,
    allowlist: BTreeSet<String>,
    minted_by: BTreeMap<String, u64>,
}

impl NftMintEngine {
    pub fn new(max_supply: u64, price: u128, max_per_wallet: u64) -> Self {
        Self { phase: MintPhase::Closed, max_supply, minted: 0, price, max_per_wallet, allowlist: BTreeSet::new(), minted_by: BTreeMap::new() }
    }

    pub fn allow(&mut self, wallet: &str) { self.allowlist.insert(wallet.to_string()); }
    pub fn set_phase(&mut self, phase: MintPhase) { self.phase = phase; }

    pub fn mint(&mut self, wallet: &str, qty: u64, payment: u128) -> Result<u64, ModuleError> {
        if qty == 0 { return Err(ModuleError::InvalidInput("qty must be > 0.".into())); }
        match self.phase {
            MintPhase::Closed => return Err(ModuleError::Unauthorized("Mint is closed.".into())),
            MintPhase::Allowlist if !self.allowlist.contains(wallet) => return Err(ModuleError::Unauthorized("Wallet not on allowlist.".into())),
            _ => {}
        }
        let cost = self.price.saturating_mul(u128::from(qty));
        if payment < cost { return Err(ModuleError::InsufficientBalance { available: payment, required: cost }); }
        let user_prev = self.minted_by.get(wallet).copied().unwrap_or(0);
        if user_prev + qty > self.max_per_wallet { return Err(ModuleError::LimitExceeded { current: u128::from(user_prev + qty), limit: u128::from(self.max_per_wallet) }); }
        if self.minted + qty > self.max_supply { return Err(ModuleError::LimitExceeded { current: u128::from(self.minted + qty), limit: u128::from(self.max_supply) }); }
        self.minted_by.insert(wallet.to_string(), user_prev + qty);
        self.minted += qty;
        Ok(self.minted)
    }
}

pub use crate::types::{FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER, route_storage, sql_ddl};

pub const NFT_MINT_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "collection", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "creatorId", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "status", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "txHash", field_type: "string", storage: FieldStorage::OnChain, required: false, unique: false, private: false },
    FieldSchema { name: "createdAt", field_type: "datetime", storage: FieldStorage::Database, required: true, unique: false, private: false },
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
    }

    #[test]
    fn enforces_mint_phases_allowlist_caps_and_price() {
        let mut m = NftMintEngine::new(5, 100, 2);
        assert!(m.mint("alice", 1, 100).is_err());
        m.set_phase(MintPhase::Allowlist);
        assert!(m.mint("alice", 1, 100).is_err());
        m.allow("alice");
        assert!(m.mint("alice", 1, 50).is_err());
        assert_eq!(m.mint("alice", 2, 200).unwrap(), 2);
        assert!(m.mint("alice", 1, 100).is_err());
    }

    #[test]
    fn routes_storage_and_generates_sql_ddl() {
        let mut row = BTreeMap::new();
        row.insert("id".into(), "rec-1".into());
        row.insert("txHash".into(), "onchain-val".into());
        row.insert("collection".into(), "db-val".into());
        let (on_chain, local_db) = route_storage(NFT_MINT_SCHEMA, &row);
        assert_eq!(on_chain.get("txHash").map(String::as_str), Some("onchain-val"));
        assert_eq!(local_db.get("txHash").map(String::as_str), Some(ON_CHAIN_DB_MARKER));
        assert!(sql_ddl("nft_mint", NFT_MINT_SCHEMA).contains("DEFAULT 'stored_on_chain'"));
        assert!(!on_chain.contains_key("collection"));
        assert_eq!(local_db.get("collection").map(String::as_str), Some("db-val"));
    }
}
