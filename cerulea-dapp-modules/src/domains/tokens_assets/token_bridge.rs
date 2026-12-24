use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::{require_non_empty, require_positive_u128};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "token-bridge",
    title: "Token Bridge",
    raw_category: "tokens-assets",
    domain: DappDomain::TokensAssets,
    division: None,
    blurb: "Abstraction for bridging tokens across chains.",
    depends_on: &["erc20"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BridgeMessageStatus {
    Locked,
    Released,
    Cancelled,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BridgeMessage {
    pub message_id: String,
    pub source_chain: String,
    pub destination_chain: String,
    pub sender: String,
    pub recipient: String,
    pub amount: u128,
    pub fee: u128,
    pub expires_at: u64,
    pub status: BridgeMessageStatus,
}

/// Production-grade Token Bridge state machine with allowed chain routes,
/// fee bps deduction, message expiry, replay protection, relayer RBAC,
/// cancellation refund, and locked-balance invariants.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TokenBridgeEngine {
    owner: String,
    fee_bps: u16,
    relayers: BTreeSet<String>,
    allowed_chains: BTreeSet<String>,
    locked_balance: u128,
    collected_fees: u128,
    messages: BTreeMap<String, BridgeMessage>,
    processed_inbound: BTreeSet<String>,
}

impl TokenBridgeEngine {
    pub fn new(owner: &str, fee_bps: u16) -> Result<Self, ModuleError> {
        require_non_empty(owner, "owner")?;
        if fee_bps >= 1_000 {
            return Err(ModuleError::InvalidInput("fee_bps must be < 1000 (10%).".into()));
        }
        let mut relayers = BTreeSet::new();
        relayers.insert(owner.to_string());
        Ok(Self {
            owner: owner.to_string(),
            fee_bps,
            relayers,
            allowed_chains: BTreeSet::new(),
            locked_balance: 0,
            collected_fees: 0,
            messages: BTreeMap::new(),
            processed_inbound: BTreeSet::new(),
        })
    }

    pub fn locked_balance(&self) -> u128 { self.locked_balance }
    pub fn collected_fees(&self) -> u128 { self.collected_fees }

    pub fn allow_chain(&mut self, caller: &str, chain_id: &str) -> Result<(), ModuleError> {
        if caller != self.owner { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        require_non_empty(chain_id, "chain_id")?;
        self.allowed_chains.insert(chain_id.to_string());
        Ok(())
    }

    pub fn grant_relayer(&mut self, caller: &str, relayer: &str) -> Result<(), ModuleError> {
        if caller != self.owner { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        require_non_empty(relayer, "relayer")?;
        self.relayers.insert(relayer.to_string());
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    pub fn lock_outbound(
        &mut self,
        message_id: &str,
        source_chain: &str,
        destination_chain: &str,
        sender: &str,
        recipient: &str,
        gross_amount: u128,
        expires_at: u64,
    ) -> Result<u128, ModuleError> {
        require_non_empty(message_id, "message_id")?;
        require_non_empty(sender, "sender")?;
        require_non_empty(recipient, "recipient")?;
        require_positive_u128(gross_amount, "gross_amount")?;
        if !self.allowed_chains.contains(destination_chain) {
            return Err(ModuleError::Unauthorized(format!("Chain '{destination_chain}' not supported.")));
        }
        if self.messages.contains_key(message_id) {
            return Err(ModuleError::AlreadyExists("Message id already used.".into()));
        }
        let fee = gross_amount.saturating_mul(u128::from(self.fee_bps)) / 10_000;
        let net = gross_amount - fee;
        self.locked_balance = self.locked_balance.checked_add(net).ok_or_else(|| ModuleError::InvalidInput("Overflow.".into()))?;
        self.collected_fees = self.collected_fees.saturating_add(fee);
        self.messages.insert(message_id.to_string(), BridgeMessage {
            message_id: message_id.to_string(),
            source_chain: source_chain.to_string(),
            destination_chain: destination_chain.to_string(),
            sender: sender.to_string(),
            recipient: recipient.to_string(),
            amount: net,
            fee,
            expires_at,
            status: BridgeMessageStatus::Locked,
        });
        Ok(net)
    }

    pub fn finalize_inbound(
        &mut self,
        caller: &str,
        message_id: &str,
        amount: u128,
        expires_at: u64,
        now: u64,
    ) -> Result<(), ModuleError> {
        if !self.relayers.contains(caller) { return Err(ModuleError::Unauthorized("Relayer role required.".into())); }
        require_non_empty(message_id, "message_id")?;
        if now > expires_at { return Err(ModuleError::Expired("Bridge message expired.".into())); }
        if !self.processed_inbound.insert(message_id.to_string()) {
            return Err(ModuleError::AlreadyExists("Bridge message already processed.".into()));
        }
        if self.locked_balance < amount {
            return Err(ModuleError::InsufficientBalance { available: self.locked_balance, required: amount });
        }
        self.locked_balance -= amount;
        if let Some(msg) = self.messages.get_mut(message_id) {
            msg.status = BridgeMessageStatus::Released;
        }
        Ok(())
    }

    pub fn cancel_expired(&mut self, caller: &str, message_id: &str, now: u64) -> Result<u128, ModuleError> {
        let msg = self.messages.get_mut(message_id).ok_or_else(|| ModuleError::NotFound("Message not found.".into()))?;
        if caller != msg.sender && caller != self.owner {
            return Err(ModuleError::Unauthorized("Only sender or owner can cancel.".into()));
        }
        if msg.status != BridgeMessageStatus::Locked {
            return Err(ModuleError::InvalidInput("Message is not locked.".into()));
        }
        if now <= msg.expires_at {
            return Err(ModuleError::InvalidInput("Message has not expired yet.".into()));
        }
        msg.status = BridgeMessageStatus::Cancelled;
        self.locked_balance = self.locked_balance.saturating_sub(msg.amount);
        Ok(msg.amount)
    }
}

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![
            "allow_chain".into(), "grant_relayer".into(),
            "lock_outbound".into(), "finalize_inbound".into(), "cancel_expired".into(),
        ],
        params,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.action_names.len(), 5);
    }

    #[test]
    fn locks_releases_prevents_replay_and_cancels_expired() {
        let mut br = TokenBridgeEngine::new("owner", 100).unwrap();
        br.allow_chain("owner", "cerulea-main").unwrap();
        br.grant_relayer("owner", "rel").unwrap();
        assert!(br.lock_outbound("m0", "a", "unknown", "s", "r", 100, 100).is_err());

        let net = br.lock_outbound("m1", "a", "cerulea-main", "alice", "bob", 1_000, 100).unwrap();
        assert_eq!(net, 990);
        assert_eq!(br.collected_fees(), 10);
        assert!(br.finalize_inbound("stranger", "m1", 500, 100, 50).is_err());
        br.finalize_inbound("rel", "m1", 500, 100, 50).unwrap();
        assert!(br.finalize_inbound("rel", "m1", 100, 100, 60).is_err());

        let net2 = br.lock_outbound("m2", "a", "cerulea-main", "alice", "bob", 500, 200).unwrap();
        assert!(br.cancel_expired("alice", "m2", 150).is_err());
        assert_eq!(br.cancel_expired("alice", "m2", 250).unwrap(), net2);
    }
}
