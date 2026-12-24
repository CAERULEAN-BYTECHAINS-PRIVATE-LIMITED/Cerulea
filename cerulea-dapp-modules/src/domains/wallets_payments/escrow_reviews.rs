use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "escrow-reviews",
    title: "Escrow Reviews",
    raw_category: "wallets-payments",
    domain: DappDomain::WalletsPayments,
    division: Some("dapps"),
    blurb: "Provides Escrow Reviews records for Services Marketplace.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Escrow Reviews"];

/// Builds the Blueprint fragment contributed by escrow-reviews.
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
pub enum EscrowStatus {
    Funded,
    Released,
    Refunded,
}

#[derive(Debug, Clone)]
pub struct EscrowState {
    pub amount: u128,
    pub status: EscrowStatus,
}

impl EscrowState {
    pub fn release(&mut self) -> Result<u128, ModuleError> {
        if self.status != EscrowStatus::Funded {
            return Err(ModuleError::InvalidInput("Escrow not funded".into()));
        }
        self.status = EscrowStatus::Released;
        Ok(self.amount)
    }

    pub fn refund(&mut self) -> Result<u128, ModuleError> {
        if self.status != EscrowStatus::Funded {
            return Err(ModuleError::InvalidInput("Escrow not funded".into()));
        }
        self.status = EscrowStatus::Refunded;
        Ok(self.amount)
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
    fn releases_or_refunds_funded_escrow_once() {
        let mut e = EscrowState { amount: 250, status: EscrowStatus::Funded };
        assert_eq!(e.release().unwrap(), 250);
        assert!(e.refund().is_err());
    }
}
