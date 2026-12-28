use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::{require_non_empty, require_positive_u128};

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

pub const ACTIONS: &[&str] = &[
    "create_request",
    "settle_request",
    "fail_request",
    "expire_stale",
    "get_request",
];

/// Builds the Blueprint fragment contributed by upi-payments.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum UpiStatus {
    Pending,
    Settled,
    Failed,
    Expired,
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

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ManagedUpiRequest {
    pub request: UpiCollectRequest,
    pub utr: Option<String>,
    pub expires_at: u64,
    pub updated_at: u64,
}

/// Stateful UPI collect request engine with VPA checks, UTR recording, and timeout expiry.
#[derive(Debug, Default)]
pub struct UpiPaymentsEngine {
    requests: BTreeMap<String, ManagedUpiRequest>,
    timeout_secs: u64,
}

impl UpiPaymentsEngine {
    pub fn new(timeout_secs: u64) -> Self {
        Self {
            requests: BTreeMap::new(),
            timeout_secs: timeout_secs.max(60),
        }
    }

    pub fn create_request(
        &mut self,
        reference_id: &str,
        payer_vpa: &str,
        payee_vpa: &str,
        amount_paise: u128,
        now: u64,
    ) -> Result<ManagedUpiRequest, ModuleError> {
        if self.requests.contains_key(reference_id) {
            return Err(ModuleError::AlreadyExists(format!(
                "UPI request '{reference_id}' already exists."
            )));
        }
        let req = create_collect_request(reference_id, payer_vpa, payee_vpa, amount_paise)?;
        let managed = ManagedUpiRequest {
            request: req,
            utr: None,
            expires_at: now.saturating_add(self.timeout_secs),
            updated_at: now,
        };
        self.requests.insert(reference_id.to_string(), managed.clone());
        Ok(managed)
    }

    pub fn settle_request(&mut self, reference_id: &str, utr: &str, now: u64) -> Result<(), ModuleError> {
        require_non_empty(utr, "utr")?;
        let item = self
            .requests
            .get_mut(reference_id)
            .ok_or_else(|| ModuleError::NotFound(format!("UPI request '{reference_id}' not found.")))?;
        if now > item.expires_at && item.request.status == UpiStatus::Pending {
            item.request.status = UpiStatus::Expired;
            item.updated_at = now;
            return Err(ModuleError::InvalidInput("UPI request has expired.".into()));
        }
        settle_collect_request(&mut item.request)?;
        item.utr = Some(utr.to_string());
        item.updated_at = now;
        Ok(())
    }

    pub fn fail_request(&mut self, reference_id: &str, now: u64) -> Result<(), ModuleError> {
        let item = self
            .requests
            .get_mut(reference_id)
            .ok_or_else(|| ModuleError::NotFound(format!("UPI request '{reference_id}' not found.")))?;
        if item.request.status != UpiStatus::Pending {
            return Err(ModuleError::InvalidInput("Only pending UPI requests can fail.".into()));
        }
        item.request.status = UpiStatus::Failed;
        item.updated_at = now;
        Ok(())
    }

    pub fn expire_stale(&mut self, now: u64) -> usize {
        let mut expired = 0usize;
        for item in self.requests.values_mut() {
            if item.request.status == UpiStatus::Pending && now > item.expires_at {
                item.request.status = UpiStatus::Expired;
                item.updated_at = now;
                expired += 1;
            }
        }
        expired
    }

    pub fn get_request(&self, reference_id: &str) -> Option<&ManagedUpiRequest> {
        self.requests.get(reference_id)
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
        assert!(!frag.action_names.is_empty());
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

    #[test]
    fn engine_records_utr_and_expires_stale_requests() {
        let mut engine = UpiPaymentsEngine::new(300);
        engine.create_request("ref-1", "alice@okaxis", "shop@okicici", 50_000, 100).unwrap();
        engine.settle_request("ref-1", "UTR123456", 150).unwrap();
        assert_eq!(engine.get_request("ref-1").unwrap().utr.as_deref(), Some("UTR123456"));
        engine.create_request("ref-2", "bob@okhdfc", "shop@okicici", 10_000, 100).unwrap();
        assert_eq!(engine.expire_stale(500), 1);
        assert_eq!(engine.get_request("ref-2").unwrap().request.status, UpiStatus::Expired);
    }
}
