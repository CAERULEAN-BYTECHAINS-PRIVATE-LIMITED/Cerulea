use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "p2p-energy-market",
    title: "P2P Energy Market",
    raw_category: "Energy & Environment",
    domain: DappDomain::SectorDapps,
    division: Some("shared"),
    blurb: "Provides P2P Energy Market records for P2P Energy Trading / Microgrids.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["P2P Energy Market"];

/// Builds the Blueprint fragment contributed by p2p-energy-market.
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
use crate::validator::require_positive_u128;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EnergyOffer { pub offer_id: String, pub seller: String, pub kwh: u128, pub price_per_kwh: u128, pub settled: bool }

/// P2P energy market matching buyers to open kWh sell offers.
#[derive(Debug, Default)]
pub struct P2pEnergyMarket {
    offers: BTreeMap<String, EnergyOffer>,
}

impl P2pEnergyMarket {
    pub fn post_offer(&mut self, offer_id: &str, seller: &str, kwh: u128, price_per_kwh: u128) -> Result<(), ModuleError> {
        require_positive_u128(kwh, "kwh")?;
        require_positive_u128(price_per_kwh, "price_per_kwh")?;
        self.offers.insert(offer_id.to_string(), EnergyOffer { offer_id: offer_id.to_string(), seller: seller.to_string(), kwh, price_per_kwh, settled: false });
        Ok(())
    }

    pub fn buy(&mut self, offer_id: &str, payment: u128) -> Result<u128, ModuleError> {
        let o = self.offers.get_mut(offer_id).ok_or_else(|| ModuleError::NotFound("Offer not found.".into()))?;
        if o.settled { return Err(ModuleError::AlreadyExists("Offer already settled.".into())); }
        let cost = o.kwh.saturating_mul(o.price_per_kwh);
        if payment < cost { return Err(ModuleError::InsufficientBalance { available: payment, required: cost }); }
        o.settled = true;
        Ok(o.kwh)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::SectorDapps);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn matches_energy_offer_with_price_check() {
        let mut mkt = P2pEnergyMarket::default();
        mkt.post_offer("o1", "solar1", 50, 8).unwrap();
        assert!(mkt.buy("o1", 399).is_err());
        assert_eq!(mkt.buy("o1", 400).unwrap(), 50);
        assert!(mkt.buy("o1", 400).is_err());
    }
}
