use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::{require_non_empty, require_positive_u128};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "rental-agreement-engine",
    title: "Rental Agreement Engine",
    raw_category: "Real Estate",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Lease creation, deposit escrow, rent collection scheduling, renewal options, and exit condition enforcement with landlord and tenant credential binding.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["LeaseAgreement", "RentSchedule"];

pub const ACTIONS: &[&str] = &[
    "create_lease",
    "fund_deposit",
    "record_rent_payment",
    "close_lease",
    "get_lease",
    "anchor_record",
];

/// Represents one verifiable record anchored by rental-agreement-engine.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for rental-agreement-engine.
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

/// Builds the Blueprint fragment contributed by rental-agreement-engine.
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
pub enum LeaseStatus {
    Draft,
    Active,
    Closed,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LeaseAgreement {
    pub id: String,
    pub landlord_id: String,
    pub tenant_id: String,
    pub monthly_rent: u128,
    pub security_deposit: u128,
    pub deposit_escrowed: u128,
    pub months_paid: u32,
    pub status: LeaseStatus,
}

/// Stateful rental agreement engine managing deposit escrow, rent tracking, and exit settlement.
#[derive(Debug, Default)]
pub struct RentalAgreementEngine {
    leases: BTreeMap<String, LeaseAgreement>,
}

impl RentalAgreementEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn create_lease(
        &mut self,
        id: &str,
        landlord_id: &str,
        tenant_id: &str,
        monthly_rent: u128,
        security_deposit: u128,
    ) -> Result<LeaseAgreement, ModuleError> {
        require_non_empty(id, "id")?;
        require_non_empty(landlord_id, "landlord_id")?;
        require_non_empty(tenant_id, "tenant_id")?;
        require_positive_u128(monthly_rent, "monthly_rent")?;
        if self.leases.contains_key(id) {
            return Err(ModuleError::AlreadyExists(format!("Lease '{id}' already exists.")));
        }
        let lease = LeaseAgreement {
            id: id.to_string(),
            landlord_id: landlord_id.to_string(),
            tenant_id: tenant_id.to_string(),
            monthly_rent,
            security_deposit,
            deposit_escrowed: 0,
            months_paid: 0,
            status: LeaseStatus::Draft,
        };
        self.leases.insert(id.to_string(), lease.clone());
        Ok(lease)
    }

    pub fn fund_deposit(&mut self, id: &str, amount: u128) -> Result<(), ModuleError> {
        let lease = self
            .leases
            .get_mut(id)
            .ok_or_else(|| ModuleError::NotFound(format!("Lease '{id}' not found.")))?;
        if lease.status != LeaseStatus::Draft {
            return Err(ModuleError::InvalidInput("Lease deposit already funded.".into()));
        }
        if amount != lease.security_deposit {
            return Err(ModuleError::InvalidInput("Deposit must match required security_deposit.".into()));
        }
        lease.deposit_escrowed = amount;
        lease.status = LeaseStatus::Active;
        Ok(())
    }

    pub fn record_rent_payment(&mut self, id: &str, amount: u128) -> Result<u32, ModuleError> {
        let lease = self
            .leases
            .get_mut(id)
            .ok_or_else(|| ModuleError::NotFound(format!("Lease '{id}' not found.")))?;
        if lease.status != LeaseStatus::Active {
            return Err(ModuleError::InvalidInput("Lease is not active.".into()));
        }
        if amount != lease.monthly_rent {
            return Err(ModuleError::InvalidInput("Payment must match monthly_rent.".into()));
        }
        lease.months_paid += 1;
        Ok(lease.months_paid)
    }

    pub fn close_lease(&mut self, id: &str, deductions: u128) -> Result<(u128, u128), ModuleError> {
        let lease = self
            .leases
            .get_mut(id)
            .ok_or_else(|| ModuleError::NotFound(format!("Lease '{id}' not found.")))?;
        if lease.status != LeaseStatus::Active {
            return Err(ModuleError::InvalidInput("Only active leases can be closed.".into()));
        }
        let withheld = deductions.min(lease.deposit_escrowed);
        let refund = lease.deposit_escrowed.saturating_sub(withheld);
        lease.deposit_escrowed = 0;
        lease.status = LeaseStatus::Closed;
        Ok((withheld, refund))
    }

    pub fn get_lease(&self, id: &str) -> Option<&LeaseAgreement> {
        self.leases.get(id)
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
    fn engine_runs_lease_escrow_rent_and_exit() {
        let mut engine = RentalAgreementEngine::new();
        engine.create_lease("lease-1", "ll", "tn", 1_000, 3_000).unwrap();
        assert!(engine.record_rent_payment("lease-1", 1_000).is_err());
        engine.fund_deposit("lease-1", 3_000).unwrap();
        assert_eq!(engine.record_rent_payment("lease-1", 1_000).unwrap(), 1);
        assert_eq!(engine.close_lease("lease-1", 500).unwrap(), (500, 2_500));
        assert_eq!(engine.get_lease("lease-1").unwrap().status, LeaseStatus::Closed);
    }
}
