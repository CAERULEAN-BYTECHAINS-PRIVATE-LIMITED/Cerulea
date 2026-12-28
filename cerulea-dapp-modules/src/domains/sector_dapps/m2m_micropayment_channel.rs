use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::{require_non_empty, require_positive_u128};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "m2m-micropayment",
    title: "M2M Micropayment Channel",
    raw_category: "IoT",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Trustless machine-to-machine payment channels for autonomous IoT transactions without human approval per transaction.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["PaymentChannel", "ChannelSettlement"];

pub const ACTIONS: &[&str] = &[
    "open_channel",
    "record_voucher",
    "settle_channel",
    "get_channel",
    "anchor_record",
];

/// Represents one verifiable record anchored by m2m-micropayment-channel.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for m2m-micropayment-channel.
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

/// Builds the Blueprint fragment contributed by m2m-micropayment-channel.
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
pub struct MicropaymentChannel {
    pub id: String,
    pub payer_device: String,
    pub payee_device: String,
    pub deposited: u128,
    pub spent: u128,
    pub last_nonce: u64,
    pub closed: bool,
}

/// Stateful unidirectional M2M micropayment channel with monotonic nonces and deposit settlement.
#[derive(Debug, Default)]
pub struct M2mMicropaymentEngine {
    channels: BTreeMap<String, MicropaymentChannel>,
}

impl M2mMicropaymentEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn open_channel(
        &mut self,
        id: &str,
        payer_device: &str,
        payee_device: &str,
        deposit: u128,
    ) -> Result<MicropaymentChannel, ModuleError> {
        require_non_empty(id, "id")?;
        require_non_empty(payer_device, "payer_device")?;
        require_non_empty(payee_device, "payee_device")?;
        require_positive_u128(deposit, "deposit")?;
        if self.channels.contains_key(id) {
            return Err(ModuleError::AlreadyExists(format!("Channel '{id}' already exists.")));
        }
        let ch = MicropaymentChannel {
            id: id.to_string(),
            payer_device: payer_device.to_string(),
            payee_device: payee_device.to_string(),
            deposited: deposit,
            spent: 0,
            last_nonce: 0,
            closed: false,
        };
        self.channels.insert(id.to_string(), ch.clone());
        Ok(ch)
    }

    pub fn record_voucher(&mut self, id: &str, nonce: u64, amount: u128) -> Result<u128, ModuleError> {
        require_positive_u128(amount, "amount")?;
        let ch = self
            .channels
            .get_mut(id)
            .ok_or_else(|| ModuleError::NotFound(format!("Channel '{id}' not found.")))?;
        if ch.closed {
            return Err(ModuleError::InvalidInput("Channel is already closed.".into()));
        }
        if nonce <= ch.last_nonce {
            return Err(ModuleError::InvalidInput("Voucher nonce must be strictly increasing.".into()));
        }
        let next = ch.spent.saturating_add(amount);
        if next > ch.deposited {
            return Err(ModuleError::InsufficientBalance {
                available: ch.deposited.saturating_sub(ch.spent),
                required: amount,
            });
        }
        ch.last_nonce = nonce;
        ch.spent = next;
        Ok(ch.deposited.saturating_sub(ch.spent))
    }

    pub fn settle_channel(&mut self, id: &str) -> Result<(u128, u128), ModuleError> {
        let ch = self
            .channels
            .get_mut(id)
            .ok_or_else(|| ModuleError::NotFound(format!("Channel '{id}' not found.")))?;
        if ch.closed {
            return Err(ModuleError::InvalidInput("Channel is already settled.".into()));
        }
        ch.closed = true;
        Ok((ch.spent, ch.deposited.saturating_sub(ch.spent)))
    }

    pub fn get_channel(&self, id: &str) -> Option<&MicropaymentChannel> {
        self.channels.get(id)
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
    fn engine_enforces_nonces_and_settles_channel() {
        let mut engine = M2mMicropaymentEngine::new();
        engine.open_channel("ch-1", "ev-car", "charger", 1_000).unwrap();
        assert_eq!(engine.record_voucher("ch-1", 1, 300).unwrap(), 700);
        assert!(engine.record_voucher("ch-1", 1, 100).is_err());
        assert!(engine.record_voucher("ch-1", 2, 800).is_err());
        assert_eq!(engine.settle_channel("ch-1").unwrap(), (300, 700));
        assert!(engine.settle_channel("ch-1").is_err());
    }
}
