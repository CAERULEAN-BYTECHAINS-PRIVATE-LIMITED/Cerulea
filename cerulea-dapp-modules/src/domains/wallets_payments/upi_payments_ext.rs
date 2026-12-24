use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "upi-payments-ext",
    title: "UPI & India Payments",
    raw_category: "Payments",
    domain: DappDomain::WalletsPayments,
    division: None,
    blurb: "UPI collect/pay plus India PSP adapters.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by upi-payments-ext.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

pub use super::upi_payments::{
    create_collect_request, settle_collect_request, validate_vpa, UpiCollectRequest, UpiStatus,
};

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
    fn delegates_upi_validation_and_settlement() {
        let mut req = create_collect_request("ext_1", "user@okhdfcbank", "merchant@okicici", 10_000).unwrap();
        settle_collect_request(&mut req).unwrap();
        assert_eq!(req.status, UpiStatus::Settled);
    }
}
