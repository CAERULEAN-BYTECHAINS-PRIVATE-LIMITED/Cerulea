use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "chainlink-adapter",
    title: "Chainlink Adapter",
    raw_category: "integrations",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "Price and data feeds through Chainlink.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by chainlink-adapter.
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
use crate::validator::require_non_empty;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PriceRound {
    pub round_id: u64,
    pub answer: i128,
    pub updated_at: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PriceFeed {
    pub feed_id: String,
    pub decimals: u8,
    pub max_staleness_secs: u64,
    pub latest: Option<PriceRound>,
    pub history: Vec<PriceRound>,
}

/// Chainlink feed adapter with monotonic round ids, positive-price & staleness checks.
#[derive(Debug, Default)]
pub struct ChainlinkAdapterEngine {
    feeds: BTreeMap<String, PriceFeed>,
}

impl ChainlinkAdapterEngine {
    pub fn register_feed(&mut self, feed_id: &str, decimals: u8, max_staleness_secs: u64) -> Result<(), ModuleError> {
        require_non_empty(feed_id, "feed_id")?;
        if decimals > 30 || max_staleness_secs == 0 {
            return Err(ModuleError::InvalidInput("Invalid decimals or staleness window.".into()));
        }
        self.feeds.insert(feed_id.to_string(), PriceFeed { feed_id: feed_id.to_string(), decimals, max_staleness_secs, latest: None, history: Vec::new() });
        Ok(())
    }

    pub fn submit_round(&mut self, feed_id: &str, round_id: u64, answer: i128, updated_at: u64) -> Result<(), ModuleError> {
        if answer <= 0 { return Err(ModuleError::InvalidInput("Feed price must be positive.".into())); }
        let feed = self.feeds.get_mut(feed_id).ok_or_else(|| ModuleError::NotFound("Feed not registered.".into()))?;
        if let Some(prev) = &feed.latest {
            if round_id <= prev.round_id {
                return Err(ModuleError::InvalidInput("round_id must strictly increase.".into()));
            }
        }
        let round = PriceRound { round_id, answer, updated_at };
        feed.latest = Some(round.clone());
        feed.history.push(round);
        Ok(())
    }

    pub fn read_fresh(&self, feed_id: &str, now: u64) -> Result<&PriceRound, ModuleError> {
        let feed = self.feeds.get(feed_id).ok_or_else(|| ModuleError::NotFound("Feed not registered.".into()))?;
        let latest = feed.latest.as_ref().ok_or_else(|| ModuleError::NotFound("No round submitted yet.".into()))?;
        if now.saturating_sub(latest.updated_at) > feed.max_staleness_secs {
            return Err(ModuleError::Expired("Price feed round is stale.".into()));
        }
        Ok(latest)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::AdaptersDevex);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn validates_monotonic_rounds_positive_answer_and_staleness() {
        let mut eng = ChainlinkAdapterEngine::default();
        eng.register_feed("ETH/USD", 8, 60).unwrap();
        assert!(eng.submit_round("ETH/USD", 1, -5, 100).is_err());
        eng.submit_round("ETH/USD", 1, 300_000_000_000, 100).unwrap();
        assert!(eng.submit_round("ETH/USD", 1, 305_000_000_000, 110).is_err());
        assert!(eng.read_fresh("ETH/USD", 150).is_ok());
        assert!(eng.read_fresh("ETH/USD", 161).is_err());
    }
}
