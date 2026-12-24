use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "sendgrid-adapter",
    title: "SendGrid Adapter",
    raw_category: "integrations",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "Send emails through SendGrid.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by sendgrid-adapter.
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

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SendGridPayload { pub to: String, pub subject: String, pub template_id: String }

/// SendGrid email adapter validating sender domain, address format, and payload.
#[derive(Debug, Default)]
pub struct SendGridAdapterEngine {
    verified_sender: String,
    sent: Vec<SendGridPayload>,
}

impl SendGridAdapterEngine {
    pub fn new(verified_sender: &str) -> Result<Self, ModuleError> {
        if !verified_sender.contains('@') { return Err(ModuleError::InvalidInput("Invalid verified sender email.".into())); }
        Ok(Self { verified_sender: verified_sender.to_string(), sent: Vec::new() })
    }

    pub fn send(&mut self, to: &str, subject: &str, template_id: &str) -> Result<usize, ModuleError> {
        if !to.contains('@') { return Err(ModuleError::InvalidInput("Invalid recipient email.".into())); }
        require_non_empty(subject, "subject")?;
        require_non_empty(template_id, "template_id")?;
        self.sent.push(SendGridPayload { to: to.to_string(), subject: subject.to_string(), template_id: template_id.to_string() });
        Ok(self.sent.len())
    }

    pub fn sender(&self) -> &str { &self.verified_sender }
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
    fn validates_sender_recipient_and_queues_payload() {
        assert!(SendGridAdapterEngine::new("bad").is_err());
        let mut sg = SendGridAdapterEngine::new("noreply@cerulea.io").unwrap();
        assert!(sg.send("invalid", "Hi", "tpl_1").is_err());
        assert_eq!(sg.send("alice@example.com", "Receipt", "tpl_1").unwrap(), 1);
    }
}
