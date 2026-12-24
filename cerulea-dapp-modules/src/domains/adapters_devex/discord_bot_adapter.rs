use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "discord-bot-adapter",
    title: "Discord Bot Adapter",
    raw_category: "integrations",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "Discord bot for commands and alerts.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by discord-bot-adapter.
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

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DiscordAlert {
    pub channel_id: String,
    pub content: String,
}

/// Discord bot adapter with slash-command allowlist and channel alerts.
#[derive(Debug, Default)]
pub struct DiscordBotEngine {
    commands: BTreeSet<String>,
    outbox: Vec<DiscordAlert>,
}

impl DiscordBotEngine {
    pub fn register_command(&mut self, command: &str) -> Result<(), ModuleError> {
        require_non_empty(command, "command")?;
        let norm = command.trim().to_lowercase();
        if !norm.starts_with('/') { return Err(ModuleError::InvalidInput("Command must start with '/'.".into())); }
        self.commands.insert(norm);
        Ok(())
    }

    pub fn dispatch_command(&self, command: &str) -> Result<(), ModuleError> {
        if !self.commands.contains(&command.trim().to_lowercase()) {
            return Err(ModuleError::NotFound("Unknown slash command.".into()));
        }
        Ok(())
    }

    pub fn queue_alert(&mut self, channel_id: &str, content: &str) -> Result<usize, ModuleError> {
        require_non_empty(channel_id, "channel_id")?;
        require_non_empty(content, "content")?;
        if content.len() > 2_000 {
            return Err(ModuleError::LimitExceeded { current: content.len() as u128, limit: 2_000 });
        }
        self.outbox.push(DiscordAlert { channel_id: channel_id.to_string(), content: content.to_string() });
        Ok(self.outbox.len())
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
    fn validates_commands_and_alert_limits() {
        let mut bot = DiscordBotEngine::default();
        assert!(bot.register_command("status").is_err());
        bot.register_command("/status").unwrap();
        assert!(bot.dispatch_command("/status").is_ok());
        assert!(bot.dispatch_command("/unknown").is_err());
        assert_eq!(bot.queue_alert("ch_1", "Block finalized").unwrap(), 1);
    }
}
