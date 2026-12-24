use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "ses-adapter",
    title: "SES Adapter",
    raw_category: "integrations",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "Send emails through Amazon SES.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by ses-adapter.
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

/// Amazon SES email adapter enforcing region, verified sender, and daily send quota.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SesAdapterEngine {
    pub region: String,
    pub verified_sender: String,
    daily_quota: u64,
    sent_today: u64,
}

impl SesAdapterEngine {
    pub fn new(region: &str, verified_sender: &str, daily_quota: u64) -> Result<Self, ModuleError> {
        require_non_empty(region, "region")?;
        if !verified_sender.contains('@') || daily_quota == 0 {
            return Err(ModuleError::InvalidInput("Invalid SES sender or quota.".into()));
        }
        Ok(Self { region: region.to_string(), verified_sender: verified_sender.to_string(), daily_quota, sent_today: 0 })
    }

    pub fn send(&mut self, to: &str, subject: &str) -> Result<u64, ModuleError> {
        if !to.contains('@') { return Err(ModuleError::InvalidInput("Invalid recipient email.".into())); }
        require_non_empty(subject, "subject")?;
        if self.sent_today >= self.daily_quota {
            return Err(ModuleError::LimitExceeded { current: u128::from(self.sent_today) + 1, limit: u128::from(self.daily_quota) });
        }
        self.sent_today += 1;
        Ok(self.daily_quota - self.sent_today)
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
    fn enforces_daily_ses_quota() {
        let mut ses = SesAdapterEngine::new("ap-south-1", "ops@cerulea.io", 1).unwrap();
        assert_eq!(ses.send("alice@example.com", "Alert").unwrap(), 0);
        assert!(ses.send("bob@example.com", "Alert").is_err());
    }
}
