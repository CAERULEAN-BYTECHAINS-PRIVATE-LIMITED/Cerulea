use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "auction-engine",
    title: "Auction Engine",
    raw_category: "wallets-payments",
    domain: DappDomain::WalletsPayments,
    division: Some("dapps"),
    blurb: "Provides Auction, Bid records for NFT Marketplace.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Auction", "Bid"];

/// Builds the Blueprint fragment contributed by auction-engine.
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

#[derive(Debug, Clone)]
pub struct AuctionState {
    pub highest_bidder: Option<String>,
    pub highest_bid: u128,
    pub ends_at: u64,
    pub settled: bool,
}

impl AuctionState {
    pub fn place_bid(&mut self, bidder: &str, amount: u128, now: u64) -> Result<(), ModuleError> {
        if self.settled || now > self.ends_at {
            return Err(ModuleError::Expired("Auction has ended".into()));
        }
        if amount <= self.highest_bid {
            return Err(ModuleError::InvalidInput("Bid must exceed highest bid".into()));
        }
        self.highest_bidder = Some(bidder.to_string());
        self.highest_bid = amount;
        Ok(())
    }

    pub fn settle(&mut self, now: u64) -> Result<Option<(String, u128)>, ModuleError> {
        if self.settled {
            return Err(ModuleError::AlreadyExists("Auction already settled".into()));
        }
        if now < self.ends_at {
            return Err(ModuleError::InvalidInput("Auction not ended yet".into()));
        }
        self.settled = true;
        Ok(self.highest_bidder.clone().map(|b| (b, self.highest_bid)))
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
    fn accepts_higher_bids_and_settles() {
        let mut auc = AuctionState { highest_bidder: None, highest_bid: 0, ends_at: 100, settled: false };
        auc.place_bid("alice", 50, 10).unwrap();
        assert!(auc.place_bid("bob", 50, 20).is_err());
        auc.place_bid("bob", 75, 20).unwrap();
        assert_eq!(auc.settle(100).unwrap(), Some(("bob".into(), 75)));
    }
}
