use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "farm-subsidy-ledger",
    title: "Farm Subsidy Ledger",
    raw_category: "Agriculture",
    domain: "agriculture",
    division: None,
    blurb: "Eligibility, disbursement, and auditability for farm programs.",
    depends_on: &["stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Farm Subsidy Ledger"];
pub const ACTIONS: &[&str] = &["grant_officer", "create_program", "register_farmer", "submit_claim", "approve_claim", "reject_claim", "disburse_claim", "program", "claim"];

pub const SUBSIDY_CLAIM_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "claim_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "program_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "farmer_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "crop", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "hectares", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "amount", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "status", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "submitted_at", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "decided_by", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "disbursed_at", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "decision_note", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: true },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ClaimStatus {
    Pending,
    Approved,
    Disbursed,
    Rejected,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SubsidyProgram {
    pub program_id: String,
    pub name: String,
    pub eligible_crops: BTreeSet<String>,
    pub max_hectares: u64,
    pub payout_per_hectare: u128,
    pub total_budget: u128,
    pub disbursed_total: u128,
    pub starts_at: u64,
    pub ends_at: u64,
    pub active: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FarmerProfile {
    pub farmer_id: String,
    pub region: String,
    pub verified: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SubsidyClaim {
    pub claim_id: String,
    pub program_id: String,
    pub farmer_id: String,
    pub crop: String,
    pub hectares: u64,
    pub amount: u128,
    pub status: ClaimStatus,
    pub submitted_at: u64,
    pub decided_by: Option<String>,
    pub disbursed_at: Option<u64>,
    pub decision_note: Option<String>,
}

/// Farm subsidy ledger enforcing program budgets, farmer verification, crop & acreage
/// eligibility, duplicate-claim prevention, approval, and disbursement auditability.
pub struct FarmSubsidyLedger {
    admin: String,
    officers: BTreeSet<String>,
    programs: BTreeMap<String, SubsidyProgram>,
    farmers: BTreeMap<String, FarmerProfile>,
    claims: BTreeMap<String, SubsidyClaim>,
    claimed_keys: BTreeSet<(String, String)>,
    next_seq: u64,
}

impl FarmSubsidyLedger {
    pub fn new(admin: &str) -> Result<Self, EnterpriseError> {
        if admin.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("admin is required".into()));
        }
        let mut officers = BTreeSet::new();
        officers.insert(admin.to_string());
        Ok(Self {
            admin: admin.to_string(),
            officers,
            programs: BTreeMap::new(),
            farmers: BTreeMap::new(),
            claims: BTreeMap::new(),
            claimed_keys: BTreeSet::new(),
            next_seq: 1,
        })
    }

    pub fn grant_officer(&mut self, caller: &str, officer: &str) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can grant officer".into()));
        }
        if officer.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("officer is required".into()));
        }
        self.officers.insert(officer.to_string());
        Ok(())
    }

    pub fn create_program(
        &mut self,
        caller: &str,
        program_id: &str,
        name: &str,
        eligible_crops: &[&str],
        max_hectares: u64,
        payout_per_hectare: u128,
        total_budget: u128,
        starts_at: u64,
        ends_at: u64,
    ) -> Result<SubsidyProgram, EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can create programs".into()));
        }
        if program_id.trim().is_empty() || name.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("program_id and name required".into()));
        }
        if self.programs.contains_key(program_id) {
            return Err(EnterpriseError::AlreadyExists(program_id.into()));
        }
        if eligible_crops.is_empty() || max_hectares == 0 || payout_per_hectare == 0 || total_budget == 0 {
            return Err(EnterpriseError::InvalidInput("crops, limits, payout, and budget must be non-zero".into()));
        }
        if ends_at <= starts_at {
            return Err(EnterpriseError::InvalidInput("ends_at must be after starts_at".into()));
        }
        let program = SubsidyProgram {
            program_id: program_id.to_string(),
            name: name.to_string(),
            eligible_crops: eligible_crops.iter().map(|c| c.to_ascii_lowercase()).collect(),
            max_hectares,
            payout_per_hectare,
            total_budget,
            disbursed_total: 0,
            starts_at,
            ends_at,
            active: true,
        };
        self.programs.insert(program_id.to_string(), program.clone());
        Ok(program)
    }

    pub fn register_farmer(
        &mut self,
        caller: &str,
        farmer_id: &str,
        region: &str,
        verified: bool,
    ) -> Result<(), EnterpriseError> {
        if !self.officers.contains(caller) {
            return Err(EnterpriseError::Unauthorized("caller is not an authorized officer".into()));
        }
        if farmer_id.trim().is_empty() || region.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("farmer_id and region required".into()));
        }
        self.farmers.insert(
            farmer_id.to_string(),
            FarmerProfile {
                farmer_id: farmer_id.to_string(),
                region: region.to_string(),
                verified,
            },
        );
        Ok(())
    }

    pub fn submit_claim(
        &mut self,
        program_id: &str,
        farmer_id: &str,
        crop: &str,
        hectares: u64,
        now: u64,
    ) -> Result<SubsidyClaim, EnterpriseError> {
        let farmer = self
            .farmers
            .get(farmer_id)
            .ok_or_else(|| EnterpriseError::NotFound(farmer_id.into()))?;
        if !farmer.verified {
            return Err(EnterpriseError::Restricted("farmer is not verified".into()));
        }
        let program = self
            .programs
            .get(program_id)
            .ok_or_else(|| EnterpriseError::NotFound(program_id.into()))?;
        if !program.active {
            return Err(EnterpriseError::Restricted("subsidy program is inactive".into()));
        }
        if now < program.starts_at || now > program.ends_at {
            return Err(EnterpriseError::Expired("outside subsidy program window".into()));
        }
        let key = (program_id.to_string(), farmer_id.to_string());
        if self.claimed_keys.contains(&key) {
            return Err(EnterpriseError::AlreadyExists("farmer already claimed this program".into()));
        }
        let norm_crop = crop.to_ascii_lowercase();
        if !program.eligible_crops.contains(&norm_crop) {
            return Err(EnterpriseError::Restricted(format!("crop {norm_crop} not eligible")));
        }
        if hectares == 0 || hectares > program.max_hectares {
            return Err(EnterpriseError::InvalidInput(format!(
                "hectares must be between 1 and {}",
                program.max_hectares
            )));
        }
        let amount = program
            .payout_per_hectare
            .checked_mul(hectares as u128)
            .ok_or_else(|| EnterpriseError::Overflow("claim payout overflow".into()))?;
        let claim_id = format!("sub_{:06}", self.next_seq);
        self.next_seq += 1;
        let claim = SubsidyClaim {
            claim_id: claim_id.clone(),
            program_id: program_id.to_string(),
            farmer_id: farmer_id.to_string(),
            crop: norm_crop,
            hectares,
            amount,
            status: ClaimStatus::Pending,
            submitted_at: now,
            decided_by: None,
            disbursed_at: None,
            decision_note: None,
        };
        self.claimed_keys.insert(key);
        self.claims.insert(claim_id, claim.clone());
        Ok(claim)
    }

    pub fn approve_claim(&mut self, caller: &str, claim_id: &str) -> Result<(), EnterpriseError> {
        if !self.officers.contains(caller) {
            return Err(EnterpriseError::Unauthorized("caller is not an authorized officer".into()));
        }
        let claim = self
            .claims
            .get_mut(claim_id)
            .ok_or_else(|| EnterpriseError::NotFound(claim_id.into()))?;
        if claim.status != ClaimStatus::Pending {
            return Err(EnterpriseError::Restricted("only pending claim can be approved".into()));
        }
        claim.status = ClaimStatus::Approved;
        claim.decided_by = Some(caller.to_string());
        Ok(())
    }

    pub fn reject_claim(&mut self, caller: &str, claim_id: &str, note: &str) -> Result<(), EnterpriseError> {
        if !self.officers.contains(caller) {
            return Err(EnterpriseError::Unauthorized("caller is not an authorized officer".into()));
        }
        let claim = self
            .claims
            .get_mut(claim_id)
            .ok_or_else(|| EnterpriseError::NotFound(claim_id.into()))?;
        if claim.status != ClaimStatus::Pending {
            return Err(EnterpriseError::Restricted("only pending claim can be rejected".into()));
        }
        claim.status = ClaimStatus::Rejected;
        claim.decided_by = Some(caller.to_string());
        claim.decision_note = Some(note.to_string());
        Ok(())
    }

    pub fn disburse_claim(
        &mut self,
        caller: &str,
        claim_id: &str,
        now: u64,
    ) -> Result<SubsidyClaim, EnterpriseError> {
        if !self.officers.contains(caller) {
            return Err(EnterpriseError::Unauthorized("caller is not an authorized officer".into()));
        }
        let (program_id, amount) = {
            let claim = self
                .claims
                .get(claim_id)
                .ok_or_else(|| EnterpriseError::NotFound(claim_id.into()))?;
            if claim.status != ClaimStatus::Approved {
                return Err(EnterpriseError::Restricted("claim must be approved before disbursement".into()));
            }
            (claim.program_id.clone(), claim.amount)
        };
        let program = self
            .programs
            .get_mut(&program_id)
            .ok_or_else(|| EnterpriseError::NotFound(program_id))?;
        let remaining = program.total_budget.saturating_sub(program.disbursed_total);
        if amount > remaining {
            return Err(EnterpriseError::InsufficientFunds {
                available: remaining as i128,
                required: amount as i128,
            });
        }
        program.disbursed_total += amount;

        let claim = self.claims.get_mut(claim_id).unwrap();
        claim.status = ClaimStatus::Disbursed;
        claim.disbursed_at = Some(now);
        Ok(claim.clone())
    }

    pub fn program(&self, program_id: &str) -> Option<&SubsidyProgram> {
        self.programs.get(program_id)
    }

    pub fn claim(&self, claim_id: &str) -> Option<&SubsidyClaim> {
        self.claims.get(claim_id)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn enforces_eligibility_dedupe_and_budget_on_disbursement() {
        let mut ledger = FarmSubsidyLedger::new("agri_admin").unwrap();
        ledger.grant_officer("agri_admin", "officer_1").unwrap();
        ledger
            .create_program("agri_admin", "kharif-2026", "Kharif Support", &["wheat", "rice"], 10, 500, 6_000, 100, 500)
            .unwrap();
        ledger.register_farmer("officer_1", "f_1", "Punjab", true).unwrap();
        ledger.register_farmer("officer_1", "f_2", "Haryana", true).unwrap();
        ledger.register_farmer("officer_1", "f_unverified", "MP", false).unwrap();

        // Unverified farmer blocked
        assert!(matches!(
            ledger.submit_claim("kharif-2026", "f_unverified", "wheat", 2, 150),
            Err(EnterpriseError::Restricted(_))
        ));
        // Ineligible crop blocked
        assert!(matches!(
            ledger.submit_claim("kharif-2026", "f_1", "coffee", 2, 150),
            Err(EnterpriseError::Restricted(_))
        ));

        let c1 = ledger.submit_claim("kharif-2026", "f_1", "Wheat", 8, 150).unwrap();
        assert_eq!(c1.amount, 4_000);
        // Duplicate claim blocked
        assert!(matches!(
            ledger.submit_claim("kharif-2026", "f_1", "wheat", 2, 160),
            Err(EnterpriseError::AlreadyExists(_))
        ));

        ledger.approve_claim("officer_1", &c1.claim_id).unwrap();
        let paid = ledger.disburse_claim("officer_1", &c1.claim_id, 200).unwrap();
        assert_eq!(paid.status, ClaimStatus::Disbursed);
        assert_eq!(ledger.program("kharif-2026").unwrap().disbursed_total, 4_000);

        // Second claim exceeds remaining 2,000 budget
        let c2 = ledger.submit_claim("kharif-2026", "f_2", "rice", 6, 210).unwrap();
        ledger.approve_claim("officer_1", &c2.claim_id).unwrap();
        assert!(matches!(
            ledger.disburse_claim("officer_1", &c2.claim_id, 220),
            Err(EnterpriseError::InsufficientFunds { .. })
        ));
    }
}
