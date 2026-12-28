use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "amm",
    title: "Automated Market Maker",
    raw_category: "defi-finance",
    domain: DappDomain::DefiFinance,
    division: None,
    blurb: "Simple swaps with constant product pools.",
    depends_on: &["erc20"],
    entity_preset_count: 3,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["Pool", "Swap", "LPPosition"];

/// Builds the Blueprint fragment contributed by amm.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

pub use super::handlers::constant_product_quote;

use crate::types::ModuleError;
use crate::validator::require_positive_u128;

/// Constant-product AMM pool (x * y = k) supporting liquidity add/remove & fee-adjusted swaps.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AmmPool {
    pub reserve_a: u128,
    pub reserve_b: u128,
    pub total_lp: u128,
    pub fee_bps: u16,
    lp_balances: BTreeMap<String, u128>,
}

impl AmmPool {
    pub fn new(fee_bps: u16) -> Result<Self, ModuleError> {
        if fee_bps >= 1_000 { return Err(ModuleError::InvalidInput("fee_bps must be < 1000.".into())); }
        Ok(Self { reserve_a: 0, reserve_b: 0, total_lp: 0, fee_bps, lp_balances: BTreeMap::new() })
    }

    pub fn add_liquidity(&mut self, provider: &str, amount_a: u128, amount_b: u128) -> Result<u128, ModuleError> {
        require_positive_u128(amount_a, "amount_a")?;
        require_positive_u128(amount_b, "amount_b")?;
        let minted = if self.total_lp == 0 {
            ((amount_a.saturating_mul(amount_b)) as f64).sqrt() as u128
        } else {
            let lp_a = amount_a.saturating_mul(self.total_lp) / self.reserve_a;
            let lp_b = amount_b.saturating_mul(self.total_lp) / self.reserve_b;
            lp_a.min(lp_b)
        };
        if minted == 0 { return Err(ModuleError::InvalidInput("Liquidity too small.".into())); }
        self.reserve_a = self.reserve_a.checked_add(amount_a).ok_or_else(|| ModuleError::InvalidInput("Overflow.".into()))?;
        self.reserve_b = self.reserve_b.checked_add(amount_b).ok_or_else(|| ModuleError::InvalidInput("Overflow.".into()))?;
        self.total_lp = self.total_lp.saturating_add(minted);
        *self.lp_balances.entry(provider.to_string()).or_insert(0) += minted;
        Ok(minted)
    }

    pub fn swap_a_for_b(&mut self, amount_in: u128, min_out: u128) -> Result<u128, ModuleError> {
        let out = constant_product_quote(self.reserve_a, self.reserve_b, amount_in, self.fee_bps)?;
        if out < min_out { return Err(ModuleError::InvalidInput("Slippage exceeded min_out.".into())); }
        self.reserve_a = self.reserve_a.checked_add(amount_in).ok_or_else(|| ModuleError::InvalidInput("Overflow.".into()))?;
        self.reserve_b -= out;
        Ok(out)
    }
}

pub use crate::types::{FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER, route_storage, sql_ddl};

pub const AMM_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "tokenA", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "tokenB", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "fee", field_type: "decimal", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "tvl", field_type: "decimal", storage: FieldStorage::Database, required: false, unique: false, private: false },
];
pub const SWAP_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "poolId", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "inAmount", field_type: "decimal", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "inToken", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "outAmount", field_type: "decimal", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "outToken", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "ts", field_type: "datetime", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "txHash", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
];
pub const LPPOSITION_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "poolId", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "owner", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "shares", field_type: "decimal", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::DefiFinance);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn adds_liquidity_and_enforces_slippage_on_swap() {
        let mut pool = AmmPool::new(30).unwrap();
        let lp = pool.add_liquidity("alice", 100_000, 100_000).unwrap();
        assert_eq!(lp, 100_000);
        assert!(pool.swap_a_for_b(1_000, 1_000).is_err());
        let out = pool.swap_a_for_b(1_000, 980).unwrap();
        assert!(out > 980 && out < 1_000);
        assert_eq!(pool.reserve_a, 101_000);
    }

    #[test]
    fn routes_storage_and_generates_sql_ddl() {
        let mut row = BTreeMap::new();
        row.insert("id".into(), "rec-1".into());
        row.insert("tokenA".into(), "db-val".into());
        let (on_chain, local_db) = route_storage(AMM_SCHEMA, &row);
        assert!(on_chain.is_empty());
        assert!(sql_ddl("amm", AMM_SCHEMA).contains("amm"));
        assert!(!on_chain.contains_key("tokenA"));
        assert_eq!(local_db.get("tokenA").map(String::as_str), Some("db-val"));
    }
}
