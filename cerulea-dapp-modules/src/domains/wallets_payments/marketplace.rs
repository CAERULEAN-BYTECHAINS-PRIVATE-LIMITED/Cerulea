use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "marketplace",
    title: "Marketplace",
    raw_category: "wallets-payments",
    domain: DappDomain::WalletsPayments,
    division: Some("dapps"),
    blurb: "Provides Listing, Offer, Sale records for NFT Marketplace.",
    depends_on: &[],
    entity_preset_count: 3,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Listing", "Offer", "Sale"];

/// Builds the Blueprint fragment contributed by marketplace.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

use crate::types::ModuleError;
use crate::validator::{require_non_empty, require_positive_u128};

#[derive(Debug, Clone)]
pub struct Listing {
    pub listing_id: String,
    pub seller: String,
    pub price: u128,
    pub active: bool,
}

#[derive(Debug, Default)]
pub struct MarketplaceState {
    listings: BTreeMap<String, Listing>,
}

impl MarketplaceState {
    pub fn list(&mut self, listing_id: &str, seller: &str, price: u128) -> Result<(), ModuleError> {
        require_non_empty(listing_id, "listing_id")?;
        require_non_empty(seller, "seller")?;
        require_positive_u128(price, "price")?;
        self.listings.insert(listing_id.to_string(), Listing { listing_id: listing_id.to_string(), seller: seller.to_string(), price, active: true });
        Ok(())
    }

    pub fn buy(&mut self, listing_id: &str, payment: u128) -> Result<u128, ModuleError> {
        let item = self.listings.get_mut(listing_id).ok_or_else(|| ModuleError::NotFound("Listing not found".into()))?;
        if !item.active {
            return Err(ModuleError::AlreadyExists("Listing already sold".into()));
        }
        if payment < item.price {
            return Err(ModuleError::InsufficientBalance { available: payment, required: item.price });
        }
        item.active = false;
        Ok(item.price)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::WalletsPayments);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn lists_and_sells_item_once() {
        let mut mp = MarketplaceState::default();
        mp.list("l1", "alice", 200).unwrap();
        assert!(mp.buy("l1", 100).is_err());
        assert_eq!(mp.buy("l1", 200).unwrap(), 200);
        assert!(mp.buy("l1", 200).is_err());
    }
}
