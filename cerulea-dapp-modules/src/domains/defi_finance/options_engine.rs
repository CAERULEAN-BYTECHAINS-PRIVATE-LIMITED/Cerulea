use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "options-engine",
    title: "Options Engine",
    raw_category: "defi-finance",
    domain: DappDomain::DefiFinance,
    division: Some("dapps"),
    blurb: "Provides Options Engine records for Derivatives Exchange.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Options Engine"];

/// Builds the Blueprint fragment contributed by options-engine.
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

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OptionKind { Call, Put }

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OptionContract {
    pub kind: OptionKind,
    pub strike: u128,
    pub size: u128,
    pub expires_at: u64,
    pub exercised: bool,
}

impl OptionContract {
    pub fn intrinsic_value(&self, spot: u128) -> u128 {
        match self.kind {
            OptionKind::Call => spot.saturating_sub(self.strike).saturating_mul(self.size),
            OptionKind::Put => self.strike.saturating_sub(spot).saturating_mul(self.size),
        }
    }

    pub fn exercise(&mut self, spot: u128, now: u64) -> Result<u128, ModuleError> {
        if self.exercised { return Err(ModuleError::AlreadyExists("Option already exercised.".into())); }
        if now > self.expires_at { return Err(ModuleError::Expired("Option expired.".into())); }
        let payout = self.intrinsic_value(spot);
        if payout == 0 { return Err(ModuleError::InvalidInput("Option is out of the money.".into())); }
        self.exercised = true;
        Ok(payout)
    }
}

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
    fn calculates_call_and_put_payoffs_with_expiry() {
        let mut call = OptionContract { kind: OptionKind::Call, strike: 100, size: 5, expires_at: 200, exercised: false };
        assert!(call.exercise(90, 100).is_err());
        assert!(call.exercise(120, 250).is_err());
        assert_eq!(call.exercise(120, 100).unwrap(), 100);
        let put = OptionContract { kind: OptionKind::Put, strike: 100, size: 2, expires_at: 200, exercised: false };
        assert_eq!(put.intrinsic_value(85), 30);
    }
}
