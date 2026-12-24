use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "twilio-adapter",
    title: "Twilio Adapter",
    raw_category: "integrations",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "SMS and one time codes via Twilio.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by twilio-adapter.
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

/// Twilio SMS & OTP adapter with E.164 phone validation and single-use code expiry.
#[derive(Debug, Default)]
pub struct TwilioOtpEngine {
    codes: BTreeMap<String, (String, u64, bool)>,
}

fn validate_e164(phone: &str) -> Result<(), ModuleError> {
    let trimmed = phone.trim();
    if !trimmed.starts_with('+') || trimmed.len() < 8 || !trimmed[1..].chars().all(|c| c.is_ascii_digit()) {
        return Err(ModuleError::InvalidInput("Phone number must be E.164 format (+digits).".into()));
    }
    Ok(())
}

impl TwilioOtpEngine {
    pub fn issue_otp(&mut self, phone: &str, code: &str, expires_at: u64) -> Result<(), ModuleError> {
        validate_e164(phone)?;
        require_non_empty(code, "code")?;
        self.codes.insert(phone.trim().to_string(), (code.to_string(), expires_at, false));
        Ok(())
    }

    pub fn verify_otp(&mut self, phone: &str, code: &str, now: u64) -> Result<(), ModuleError> {
        let entry = self.codes.get_mut(phone.trim()).ok_or_else(|| ModuleError::NotFound("No OTP issued.".into()))?;
        if entry.2 { return Err(ModuleError::Unauthorized("OTP already used.".into())); }
        if now > entry.1 { return Err(ModuleError::Expired("OTP expired.".into())); }
        if entry.0 != code { return Err(ModuleError::Unauthorized("OTP mismatch.".into())); }
        entry.2 = true;
        Ok(())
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
    fn validates_e164_expiry_and_single_use_otp() {
        let mut tw = TwilioOtpEngine::default();
        assert!(tw.issue_otp("9876543210", "123456", 100).is_err());
        tw.issue_otp("+919876543210", "123456", 100).unwrap();
        assert!(tw.verify_otp("+919876543210", "000000", 50).is_err());
        assert!(tw.verify_otp("+919876543210", "123456", 101).is_err());
        tw.verify_otp("+919876543210", "123456", 50).unwrap();
        assert!(tw.verify_otp("+919876543210", "123456", 60).is_err());
    }
}
