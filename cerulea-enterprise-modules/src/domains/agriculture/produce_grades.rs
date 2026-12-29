use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "produce-grades",
    title: "Produce Grades & Certificates",
    raw_category: "Agriculture",
    domain: "agriculture",
    division: None,
    blurb: "Grade attestations and certificates for lots/batches.",
    depends_on: &["stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Produce Grades"];
pub const ACTIONS: &[&str] = &["accredit_inspector", "register_lot", "issue_certificate", "revoke_certificate", "verify_lot"];

pub const GRADE_CERTIFICATE_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "certificate_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "lot_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "inspector_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "grade", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "moisture_bps", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "defect_bps", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "lab_report_hash", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "issued_at", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "expires_at", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "revoked", field_type: "boolean", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "revoke_reason", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: true },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum GradeTier {
    Rejected = 0,
    GradeC = 1,
    GradeB = 2,
    GradeA = 3,
    ExportPremium = 4,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProduceLot {
    pub lot_id: String,
    pub producer_id: String,
    pub commodity: String,
    pub weight_kg: u64,
    pub origin_region: String,
    pub harvested_at: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GradeCertificate {
    pub certificate_id: String,
    pub lot_id: String,
    pub inspector_id: String,
    pub grade: GradeTier,
    pub moisture_bps: u16,
    pub defect_bps: u16,
    pub lab_report_hash: String,
    pub issued_at: u64,
    pub expires_at: u64,
    pub revoked: bool,
    pub revoke_reason: Option<String>,
}

/// Produce grading and certification registry supporting accredited inspectors,
/// lot registration, quality metric checks, expiring grade certificates, and revocation.
pub struct ProduceGradeRegistry {
    admin: String,
    inspectors: BTreeSet<String>,
    lots: BTreeMap<String, ProduceLot>,
    certificates: BTreeMap<String, GradeCertificate>,
    latest_cert_by_lot: BTreeMap<String, String>,
    next_seq: u64,
}

impl ProduceGradeRegistry {
    pub fn new(admin: &str) -> Result<Self, EnterpriseError> {
        if admin.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("admin is required".into()));
        }
        let mut inspectors = BTreeSet::new();
        inspectors.insert(admin.to_string());
        Ok(Self {
            admin: admin.to_string(),
            inspectors,
            lots: BTreeMap::new(),
            certificates: BTreeMap::new(),
            latest_cert_by_lot: BTreeMap::new(),
            next_seq: 1,
        })
    }

    pub fn accredit_inspector(&mut self, caller: &str, inspector_id: &str) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can accredit inspectors".into()));
        }
        if inspector_id.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("inspector_id is required".into()));
        }
        self.inspectors.insert(inspector_id.to_string());
        Ok(())
    }

    pub fn register_lot(
        &mut self,
        lot_id: &str,
        producer_id: &str,
        commodity: &str,
        weight_kg: u64,
        origin_region: &str,
        harvested_at: u64,
    ) -> Result<ProduceLot, EnterpriseError> {
        if lot_id.trim().is_empty() || producer_id.trim().is_empty() || commodity.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("lot_id, producer_id, and commodity required".into()));
        }
        if weight_kg == 0 {
            return Err(EnterpriseError::InvalidInput("weight_kg must be positive".into()));
        }
        if self.lots.contains_key(lot_id) {
            return Err(EnterpriseError::AlreadyExists(lot_id.into()));
        }
        let lot = ProduceLot {
            lot_id: lot_id.to_string(),
            producer_id: producer_id.to_string(),
            commodity: commodity.to_ascii_lowercase(),
            weight_kg,
            origin_region: origin_region.to_string(),
            harvested_at,
        };
        self.lots.insert(lot_id.to_string(), lot.clone());
        Ok(lot)
    }

    pub fn issue_certificate(
        &mut self,
        inspector: &str,
        lot_id: &str,
        grade: GradeTier,
        moisture_bps: u16,
        defect_bps: u16,
        lab_report_hash: &str,
        now: u64,
        expires_at: u64,
    ) -> Result<GradeCertificate, EnterpriseError> {
        if !self.inspectors.contains(inspector) {
            return Err(EnterpriseError::Unauthorized("caller is not an accredited inspector".into()));
        }
        let lot = self
            .lots
            .get(lot_id)
            .ok_or_else(|| EnterpriseError::NotFound(lot_id.into()))?;
        if moisture_bps > 10_000 || defect_bps > 10_000 {
            return Err(EnterpriseError::InvalidInput("bps values cannot exceed 10000".into()));
        }
        if lab_report_hash.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("lab_report_hash is required".into()));
        }
        if now < lot.harvested_at {
            return Err(EnterpriseError::InvalidInput("inspection cannot precede harvest".into()));
        }
        if expires_at <= now {
            return Err(EnterpriseError::InvalidInput("expires_at must be in the future".into()));
        }
        let certificate_id = format!("cert_{:06}", self.next_seq);
        self.next_seq += 1;
        let cert = GradeCertificate {
            certificate_id: certificate_id.clone(),
            lot_id: lot_id.to_string(),
            inspector_id: inspector.to_string(),
            grade,
            moisture_bps,
            defect_bps,
            lab_report_hash: lab_report_hash.to_string(),
            issued_at: now,
            expires_at,
            revoked: false,
            revoke_reason: None,
        };
        self.latest_cert_by_lot
            .insert(lot_id.to_string(), certificate_id.clone());
        self.certificates.insert(certificate_id, cert.clone());
        Ok(cert)
    }

    pub fn revoke_certificate(
        &mut self,
        caller: &str,
        certificate_id: &str,
        reason: &str,
    ) -> Result<(), EnterpriseError> {
        let cert = self
            .certificates
            .get_mut(certificate_id)
            .ok_or_else(|| EnterpriseError::NotFound(certificate_id.into()))?;
        if caller != self.admin && caller != cert.inspector_id {
            return Err(EnterpriseError::Unauthorized("only issuer or admin can revoke".into()));
        }
        if cert.revoked {
            return Err(EnterpriseError::AlreadyExists("certificate already revoked".into()));
        }
        cert.revoked = true;
        cert.revoke_reason = Some(reason.to_string());
        Ok(())
    }

    pub fn verify_lot(
        &self,
        lot_id: &str,
        min_grade: GradeTier,
        now: u64,
    ) -> Result<&GradeCertificate, EnterpriseError> {
        let cert_id = self
            .latest_cert_by_lot
            .get(lot_id)
            .ok_or_else(|| EnterpriseError::NotFound(format!("no certificate for lot {lot_id}")))?;
        let cert = &self.certificates[cert_id];
        if cert.revoked {
            return Err(EnterpriseError::Restricted("certificate has been revoked".into()));
        }
        if now >= cert.expires_at {
            return Err(EnterpriseError::Expired(format!("certificate expired at {}", cert.expires_at)));
        }
        if cert.grade < min_grade {
            return Err(EnterpriseError::Restricted("lot grade below minimum requirement".into()));
        }
        Ok(cert)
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
    fn certifies_verifies_expires_and_revokes_produce_lots() {
        let mut reg = ProduceGradeRegistry::new("qa_admin").unwrap();
        reg.accredit_inspector("qa_admin", "lab_north").unwrap();
        reg.register_lot("lot_101", "farm_9", "Basmati Rice", 5_000, "Punjab", 100)
            .unwrap();

        // Non-accredited caller cannot issue
        assert!(matches!(
            reg.issue_certificate("untrusted", "lot_101", GradeTier::GradeA, 1200, 100, "0xabc", 150, 500),
            Err(EnterpriseError::Unauthorized(_))
        ));

        let cert = reg
            .issue_certificate("lab_north", "lot_101", GradeTier::ExportPremium, 1100, 50, "0xabc123", 150, 500)
            .unwrap();

        assert!(reg.verify_lot("lot_101", GradeTier::GradeA, 200).is_ok());
        assert!(matches!(
            reg.verify_lot("lot_101", GradeTier::GradeA, 500),
            Err(EnterpriseError::Expired(_))
        ));

        reg.revoke_certificate("lab_north", &cert.certificate_id, "contamination found")
            .unwrap();
        assert!(matches!(
            reg.verify_lot("lot_101", GradeTier::GradeC, 200),
            Err(EnterpriseError::Restricted(_))
        ));
    }
}
