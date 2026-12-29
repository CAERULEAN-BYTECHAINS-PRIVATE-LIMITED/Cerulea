use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "bridge-contracts-l1l2",
    title: "Bridge Contracts (L1↔L2)",
    raw_category: "Rollups & Interop",
    domain: "rollups_interop",
    division: None,
    blurb: "Gateway contracts for messages and assets across layers.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Bridge Contracts L1L2"];
pub const ACTIONS: &[&str] = &["send_packet", "execute_packet"];

pub const BRIDGE_PACKET_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "packet_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "src_chain", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "dst_chain", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "payload_hash", field_type: "hash", storage: FieldStorage::Database, required: true, unique: true, private: true },
    FieldSchema { name: "expires_at", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "executed", field_type: "boolean", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BridgePacket {
    pub packet_id: String,
    pub src_chain: String,
    pub dst_chain: String,
    pub payload_hash: String,
    pub expires_at: u64,
    pub executed: bool,
}

/// Cross-chain bridge packet engine with expiry checks and replay protection.
pub struct L1L2BridgeEngine {
    packets: BTreeMap<String, BridgePacket>,
    executed_ids: BTreeSet<String>,
}

impl L1L2BridgeEngine {
    pub fn new() -> Self {
        Self { packets: BTreeMap::new(), executed_ids: BTreeSet::new() }
    }

    pub fn send_packet(&mut self, packet_id: &str, src_chain: &str, dst_chain: &str, payload_hash: &str, expires_at: u64, now: u64) -> Result<(), EnterpriseError> {
        if packet_id.trim().is_empty() || src_chain == dst_chain || payload_hash.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("invalid bridge packet".into()));
        }
        if expires_at <= now {
            return Err(EnterpriseError::InvalidInput("expires_at must be in the future".into()));
        }
        if self.packets.contains_key(packet_id) {
            return Err(EnterpriseError::AlreadyExists(packet_id.into()));
        }
        self.packets.insert(packet_id.to_string(), BridgePacket {
            packet_id: packet_id.to_string(),
            src_chain: src_chain.to_string(),
            dst_chain: dst_chain.to_string(),
            payload_hash: payload_hash.to_string(),
            expires_at,
            executed: false,
        });
        Ok(())
    }

    pub fn execute_packet(&mut self, packet_id: &str, now: u64) -> Result<(), EnterpriseError> {
        if self.executed_ids.contains(packet_id) {
            return Err(EnterpriseError::AlreadyExists("packet replay rejected".into()));
        }
        let pkt = self.packets.get_mut(packet_id).ok_or_else(|| EnterpriseError::NotFound(packet_id.into()))?;
        if now >= pkt.expires_at {
            return Err(EnterpriseError::Expired("packet expired".into()));
        }
        pkt.executed = true;
        self.executed_ids.insert(packet_id.to_string());
        Ok(())
    }
}

impl Default for L1L2BridgeEngine {
    fn default() -> Self { Self::new() }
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
    fn executes_once_and_rejects_replay_or_expiry() {
        let mut br = L1L2BridgeEngine::new();
        br.send_packet("pkt_1", "chain_a", "chain_b", "0xabc", 200, 100).unwrap();
        assert!(matches!(br.execute_packet("pkt_1", 200), Err(EnterpriseError::Expired(_))));
        br.execute_packet("pkt_1", 150).unwrap();
        assert!(matches!(br.execute_packet("pkt_1", 160), Err(EnterpriseError::AlreadyExists(_))));
    }
}
