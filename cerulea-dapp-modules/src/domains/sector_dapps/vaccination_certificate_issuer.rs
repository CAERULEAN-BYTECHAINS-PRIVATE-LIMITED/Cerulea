use std::collections::BTreeMap;

use crate::crypto::sha256_hex;
use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "vaccination-cert",
    title: "Vaccination Certificate Issuer",
    raw_category: "Healthcare",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Issue WHO DDCC-compliant vaccination certificates with QR codes verifiable cross-border and offline.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["VaccinationCertificate", "IssuerKey"];

pub const ACTIONS: &[&str] = &[
    "register_issuer_key",
    "issue_certificate",
    "revoke_certificate",
    "verify_certificate",
    "anchor_record",
];

/// Represents one verifiable record anchored by vaccination-certificate-issuer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for vaccination-certificate-issuer.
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

/// Builds the Blueprint fragment contributed by vaccination-certificate-issuer.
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
pub struct VaccinationCertificate {
    pub cert_id: String,
    pub issuer_id: String,
    pub subject_hash: String,
    pub vaccine_code: String,
    pub dose_number: u8,
    pub qr_digest: String,
    pub issued_at: u64,
    pub revoked: bool,
}

/// Stateful WHO DDCC vaccination certificate issuer supporting offline digest verification.
#[derive(Debug, Default)]
pub struct VaccinationCertEngine {
    issuer_keys: BTreeMap<String, String>,
    certificates: BTreeMap<String, VaccinationCertificate>,
    max_doses: u8,
}

impl VaccinationCertEngine {
    pub fn new(max_doses: u8) -> Self {
        Self {
            issuer_keys: BTreeMap::new(),
            certificates: BTreeMap::new(),
            max_doses: max_doses.max(1),
        }
    }

    pub fn register_issuer_key(&mut self, issuer_id: &str, public_key_hex: &str) -> Result<(), ModuleError> {
        require_non_empty(issuer_id, "issuer_id")?;
        require_non_empty(public_key_hex, "public_key_hex")?;
        self.issuer_keys.insert(issuer_id.to_string(), public_key_hex.to_string());
        Ok(())
    }

    pub fn issue_certificate(
        &mut self,
        cert_id: &str,
        issuer_id: &str,
        subject_secret: &[u8],
        vaccine_code: &str,
        dose_number: u8,
        now: u64,
    ) -> Result<VaccinationCertificate, ModuleError> {
        require_non_empty(cert_id, "cert_id")?;
        require_non_empty(vaccine_code, "vaccine_code")?;
        if subject_secret.is_empty() {
            return Err(ModuleError::InvalidInput("Subject identifier bytes are required.".into()));
        }
        let pub_key = self
            .issuer_keys
            .get(issuer_id)
            .ok_or_else(|| ModuleError::Unauthorized("Unknown issuing authority.".into()))?;
        if dose_number == 0 || dose_number > self.max_doses {
            return Err(ModuleError::InvalidInput("Dose number is out of allowed range.".into()));
        }
        if self.certificates.contains_key(cert_id) {
            return Err(ModuleError::AlreadyExists(format!("Certificate '{cert_id}' already exists.")));
        }
        let subject_hash = sha256_hex(subject_secret);
        let qr_digest = sha256_hex(
            format!("{cert_id}|{issuer_id}|{pub_key}|{subject_hash}|{vaccine_code}|{dose_number}|{now}").as_bytes(),
        );
        let cert = VaccinationCertificate {
            cert_id: cert_id.to_string(),
            issuer_id: issuer_id.to_string(),
            subject_hash,
            vaccine_code: vaccine_code.to_string(),
            dose_number,
            qr_digest,
            issued_at: now,
            revoked: false,
        };
        self.certificates.insert(cert_id.to_string(), cert.clone());
        Ok(cert)
    }

    pub fn revoke_certificate(&mut self, cert_id: &str, issuer_id: &str) -> Result<(), ModuleError> {
        let c = self
            .certificates
            .get_mut(cert_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Certificate '{cert_id}' not found.")))?;
        if c.issuer_id != issuer_id {
            return Err(ModuleError::Unauthorized("Only the issuing authority can revoke.".into()));
        }
        c.revoked = true;
        Ok(())
    }

    pub fn verify_certificate(&self, cert_id: &str, expected_qr_digest: &str) -> bool {
        self.certificates
            .get(cert_id)
            .map(|c| !c.revoked && c.qr_digest.eq_ignore_ascii_case(expected_qr_digest.trim()))
            .unwrap_or(false)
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
    fn engine_issues_verifies_and_revokes_ddcc_certs() {
        let mut engine = VaccinationCertEngine::new(3);
        engine.register_issuer_key("clinic-1", "0xpub").unwrap();
        assert!(engine.issue_certificate("v1", "unknown", b"subj", "COV-19", 1, 10).is_err());
        let cert = engine.issue_certificate("v1", "clinic-1", b"subj", "COV-19", 1, 10).unwrap();
        assert!(engine.verify_certificate("v1", &cert.qr_digest));
        engine.revoke_certificate("v1", "clinic-1").unwrap();
        assert!(!engine.verify_certificate("v1", &cert.qr_digest));
    }
}
