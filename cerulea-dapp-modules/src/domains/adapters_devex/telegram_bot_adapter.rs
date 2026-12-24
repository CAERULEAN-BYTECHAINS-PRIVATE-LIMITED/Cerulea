use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "telegram-bot-adapter",
    title: "Telegram Bot Adapter",
    raw_category: "integrations",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "Telegram bot for commands and alerts.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by telegram-bot-adapter.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

use std::collections::BTreeSet;

use crate::types::ModuleError;
use crate::validator::require_non_empty;

/// Telegram bot adapter enforcing allowed chat ids and message length limits.
#[derive(Debug, Default)]
pub struct TelegramBotEngine {
    allowed_chats: BTreeSet<String>,
    sent_count: u64,
}

impl TelegramBotEngine {
    pub fn allow_chat(&mut self, chat_id: &str) -> Result<(), ModuleError> {
        require_non_empty(chat_id, "chat_id")?;
        self.allowed_chats.insert(chat_id.to_string());
        Ok(())
    }

    pub fn send_alert(&mut self, chat_id: &str, text: &str) -> Result<u64, ModuleError> {
        if !self.allowed_chats.contains(chat_id) {
            return Err(ModuleError::Unauthorized("Chat id is not allowlisted.".into()));
        }
        require_non_empty(text, "text")?;
        if text.len() > 4_096 {
            return Err(ModuleError::LimitExceeded { current: text.len() as u128, limit: 4_096 });
        }
        self.sent_count += 1;
        Ok(self.sent_count)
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
    fn enforces_chat_allowlist_and_message_length() {
        let mut tg = TelegramBotEngine::default();
        assert!(tg.send_alert("123", "hi").is_err());
        tg.allow_chat("123").unwrap();
        assert_eq!(tg.send_alert("123", "Node healthy").unwrap(), 1);
    }
}
