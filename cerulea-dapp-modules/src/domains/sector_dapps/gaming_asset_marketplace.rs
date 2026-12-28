use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::{require_non_empty, require_positive_u128};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "gaming-marketplace",
    title: "Gaming Asset Marketplace",
    raw_category: "Gaming",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "In-game asset marketplace with listing, bidding, instant sale, cross-game asset transfer, and configurable platform fee and creator royalty.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["MarketListing", "MarketBid"];

pub const ACTIONS: &[&str] = &[
    "create_listing",
    "place_bid",
    "buy_now",
    "cancel_listing",
    "get_listing",
    "anchor_record",
];

/// Represents one verifiable record anchored by gaming-asset-marketplace.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for gaming-asset-marketplace.
pub fn anchor_record(
    record_id: &str,
    actor: &str,
    status: &str,
    content_hash: &str,
) -> Result<ModuleRecord, ModuleError> {
    require_non_empty(record_id, "record_id")?;
    require_non_empty(actor, "actor")?;
    require_non_empty(status, "status")?;
    require_non_empty(content_hash, "content_hash")?;
    Ok(ModuleRecord {
        record_id: record_id.to_string(),
        actor: actor.to_string(),
        status: status.to_string(),
        content_hash: content_hash.to_string(),
    })
}

/// Builds the Blueprint fragment contributed by gaming-asset-marketplace.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ListingStatus {
    Active,
    Sold,
    Cancelled,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MarketListing {
    pub id: String,
    pub seller: String,
    pub asset_ref: String,
    pub price: u128,
    pub highest_bid: Option<(String, u128)>,
    pub buyer: Option<String>,
    pub status: ListingStatus,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SaleSettlement {
    pub listing_id: String,
    pub buyer: String,
    pub gross_price: u128,
    pub platform_fee: u128,
    pub seller_proceeds: u128,
}

/// Stateful in-game asset marketplace supporting listings, bids, instant buy, and platform fees.
#[derive(Debug, Default)]
pub struct GamingMarketplaceEngine {
    platform_fee_bps: u16,
    listings: BTreeMap<String, MarketListing>,
}

impl GamingMarketplaceEngine {
    pub fn new(platform_fee_bps: u16) -> Self {
        Self {
            platform_fee_bps: platform_fee_bps.min(2_500),
            listings: BTreeMap::new(),
        }
    }

    pub fn create_listing(
        &mut self,
        id: &str,
        seller: &str,
        asset_ref: &str,
        price: u128,
    ) -> Result<MarketListing, ModuleError> {
        require_non_empty(id, "id")?;
        require_non_empty(seller, "seller")?;
        require_non_empty(asset_ref, "asset_ref")?;
        require_positive_u128(price, "price")?;
        if self.listings.contains_key(id) {
            return Err(ModuleError::AlreadyExists(format!("Listing '{id}' already exists.")));
        }
        let listing = MarketListing {
            id: id.to_string(),
            seller: seller.to_string(),
            asset_ref: asset_ref.to_string(),
            price,
            highest_bid: None,
            buyer: None,
            status: ListingStatus::Active,
        };
        self.listings.insert(id.to_string(), listing.clone());
        Ok(listing)
    }

    pub fn place_bid(&mut self, id: &str, bidder: &str, amount: u128) -> Result<(), ModuleError> {
        require_non_empty(bidder, "bidder")?;
        require_positive_u128(amount, "amount")?;
        let listing = self
            .listings
            .get_mut(id)
            .ok_or_else(|| ModuleError::NotFound(format!("Listing '{id}' not found.")))?;
        if listing.status != ListingStatus::Active {
            return Err(ModuleError::InvalidInput("Listing is not active.".into()));
        }
        if let Some((_, best)) = listing.highest_bid {
            if amount <= best {
                return Err(ModuleError::InvalidInput("Bid must exceed current highest bid.".into()));
            }
        }
        listing.highest_bid = Some((bidder.to_string(), amount));
        Ok(())
    }

    pub fn buy_now(&mut self, id: &str, buyer: &str) -> Result<SaleSettlement, ModuleError> {
        require_non_empty(buyer, "buyer")?;
        let listing = self
            .listings
            .get_mut(id)
            .ok_or_else(|| ModuleError::NotFound(format!("Listing '{id}' not found.")))?;
        if listing.status != ListingStatus::Active {
            return Err(ModuleError::InvalidInput("Listing is not active.".into()));
        }
        let fee = listing.price.saturating_mul(u128::from(self.platform_fee_bps)) / 10_000;
        let proceeds = listing.price.saturating_sub(fee);
        listing.buyer = Some(buyer.to_string());
        listing.status = ListingStatus::Sold;
        Ok(SaleSettlement {
            listing_id: id.to_string(),
            buyer: buyer.to_string(),
            gross_price: listing.price,
            platform_fee: fee,
            seller_proceeds: proceeds,
        })
    }

    pub fn cancel_listing(&mut self, id: &str, caller: &str) -> Result<(), ModuleError> {
        let listing = self
            .listings
            .get_mut(id)
            .ok_or_else(|| ModuleError::NotFound(format!("Listing '{id}' not found.")))?;
        if listing.seller != caller {
            return Err(ModuleError::Unauthorized("Only the seller can cancel.".into()));
        }
        if listing.status != ListingStatus::Active {
            return Err(ModuleError::InvalidInput("Listing is not active.".into()));
        }
        listing.status = ListingStatus::Cancelled;
        Ok(())
    }

    pub fn get_listing(&self, id: &str) -> Option<&MarketListing> {
        self.listings.get(id)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment_and_anchors_record() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::SectorDapps);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
        assert!(frag.action_names.len() >= 2);

        let rec = anchor_record("rec_1", "actor_1", "active", "0xabc123").unwrap();
        assert_eq!(rec.record_id, "rec_1");
        assert!(anchor_record("", "actor_1", "active", "0xabc123").is_err());
    }

    #[test]
    fn engine_handles_bids_and_buy_now_settlement() {
        let mut engine = GamingMarketplaceEngine::new(250);
        engine.create_listing("l1", "seller-1", "sword-99", 1_000).unwrap();
        engine.place_bid("l1", "b1", 500).unwrap();
        assert!(engine.place_bid("l1", "b2", 500).is_err());
        let settlement = engine.buy_now("l1", "buyer-1").unwrap();
        assert_eq!(settlement.platform_fee, 25);
        assert_eq!(settlement.seller_proceeds, 975);
        assert!(engine.cancel_listing("l1", "seller-1").is_err());
    }
}
