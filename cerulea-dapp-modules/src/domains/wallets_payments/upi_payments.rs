use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "upi-payments",
    title: "UPI Payments",
    raw_category: "wallets-payments",
    domain: DappDomain::WalletsPayments,
    division: None,
    blurb: "Unified Payments Interface support for India.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by upi-payments.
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

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum UpiStatus {
    Pending,
    Settled,
    Failed,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UpiCollectRequest {
    pub reference_id: String,
    pub payer_vpa: String,
    pub payee_vpa: String,
    pub amount_paise: u128,
    pub status: UpiStatus,
}

pub fn validate_vpa(vpa: &str) -> Result<(), ModuleError> {
    let trimmed = vpa.trim();
    let Some((handle, psp)) = trimmed.split_once('@') else {
        return Err(ModuleError::InvalidInput("UPI VPA must contain '@'.".into()));
    };
    if handle.is_empty() || psp.is_empty() || psp.contains('@') {
        return Err(ModuleError::InvalidInput("UPI VPA must have the form handle@psp.".into()));
    }
    Ok(())
}

pub fn create_collect_request(
    reference_id: &str,
    payer_vpa: &str,
    payee_vpa: &str,
    amount_paise: u128,
) -> Result<UpiCollectRequest, ModuleError> {
    require_non_empty(reference_id, "reference_id")?;
    validate_vpa(payer_vpa)?;
    validate_vpa(payee_vpa)?;
    require_positive_u128(amount_paise, "amount_paise")?;
    Ok(UpiCollectRequest {
        reference_id: reference_id.to_string(),
        payer_vpa: payer_vpa.to_string(),
        payee_vpa: payee_vpa.to_string(),
        amount_paise,
        status: UpiStatus::Pending,
    })
}

pub fn settle_collect_request(req: &mut UpiCollectRequest) -> Result<(), ModuleError> {
    if req.status != UpiStatus::Pending {
        return Err(ModuleError::InvalidInput("Only pending UPI requests can settle.".into()));
    }
    req.status = UpiStatus::Settled;
    Ok(())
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
    fn creates_and_settles_upi_collect_request() {
        let mut req = create_collect_request("ref_1", "alice@okaxis", "shop@okicici", 50_000).unwrap();
        assert_eq!(req.status, UpiStatus::Pending);
        settle_collect_request(&mut req).unwrap();
        assert_eq!(req.status, UpiStatus::Settled);
        assert!(settle_collect_request(&mut req).is_err());
        assert!(validate_vpa("invalid-vpa").is_err());
    }
}
