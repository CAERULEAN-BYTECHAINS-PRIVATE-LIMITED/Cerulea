use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "p2p",
    title: "P2P Networking",
    raw_category: "core-protocol",
    domain: "core_protocol",
    division: None,
    blurb: "Peer discovery and message propagation.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["P2P"];
pub const ACTIONS: &[&str] = &["allow_peer", "connect_peer", "adjust_score", "should_relay", "active_peer_count"];

pub const PEER_STATE_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "peer_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "score", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "banned", field_type: "boolean", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "reserved", field_type: "boolean", storage: FieldStorage::Database, required: true, unique: false, private: false },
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
pub struct PeerState {
    pub peer_id: String,
    pub score: i32,
    pub banned: bool,
    pub reserved: bool,
}

/// Manages P2P peer admission, reserved allowlists (for private chains), peer scoring,
/// automatic banning, and gossip message deduplication.
pub struct P2pNetworkEngine {
    admin: String,
    max_peers: usize,
    reserved_only: bool,
    ban_threshold: i32,
    allowlist: BTreeSet<String>,
    peers: BTreeMap<String, PeerState>,
    seen_messages: BTreeSet<String>,
}

impl P2pNetworkEngine {
    pub fn new(
        admin: &str,
        max_peers: usize,
        reserved_only: bool,
        ban_threshold: i32,
    ) -> Result<Self, EnterpriseError> {
        if admin.trim().is_empty() || max_peers == 0 {
            return Err(EnterpriseError::InvalidInput("admin and positive max_peers required".into()));
        }
        Ok(Self {
            admin: admin.to_string(),
            max_peers,
            reserved_only,
            ban_threshold,
            allowlist: BTreeSet::new(),
            peers: BTreeMap::new(),
            seen_messages: BTreeSet::new(),
        })
    }

    pub fn allow_peer(&mut self, caller: &str, peer_id: &str) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can update peer allowlist".into()));
        }
        if peer_id.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("peer_id is required".into()));
        }
        self.allowlist.insert(peer_id.to_string());
        Ok(())
    }

    pub fn connect_peer(&mut self, peer_id: &str) -> Result<(), EnterpriseError> {
        if let Some(p) = self.peers.get(peer_id) {
            if p.banned {
                return Err(EnterpriseError::Restricted("peer is banned".into()));
            }
            return Ok(());
        }
        if self.reserved_only && !self.allowlist.contains(peer_id) {
            return Err(EnterpriseError::Unauthorized("peer not in reserved allowlist".into()));
        }
        let active = self.peers.values().filter(|p| !p.banned).count();
        if active >= self.max_peers {
            return Err(EnterpriseError::Restricted("max_peers limit reached".into()));
        }
        self.peers.insert(
            peer_id.to_string(),
            PeerState {
                peer_id: peer_id.to_string(),
                score: 0,
                banned: false,
                reserved: self.allowlist.contains(peer_id),
            },
        );
        Ok(())
    }

    pub fn adjust_score(&mut self, caller: &str, peer_id: &str, delta: i32) -> Result<bool, EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can adjust peer scores".into()));
        }
        let peer = self
            .peers
            .get_mut(peer_id)
            .ok_or_else(|| EnterpriseError::NotFound(peer_id.into()))?;
        peer.score = peer.score.saturating_add(delta);
        if peer.score <= self.ban_threshold {
            peer.banned = true;
        }
        Ok(peer.banned)
    }

    /// Returns `true` if the gossip message is new and should be relayed, `false` if duplicate.
    pub fn should_relay(&mut self, peer_id: &str, message_id: &str) -> Result<bool, EnterpriseError> {
        let peer = self
            .peers
            .get(peer_id)
            .ok_or_else(|| EnterpriseError::Unauthorized("peer not connected".into()))?;
        if peer.banned {
            return Err(EnterpriseError::Restricted("banned peer cannot relay".into()));
        }
        Ok(self.seen_messages.insert(message_id.to_string()))
    }

    pub fn active_peer_count(&self) -> usize {
        self.peers.values().filter(|p| !p.banned).count()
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
    fn enforces_reserved_allowlist_ban_and_gossip_dedupe() {
        let mut net = P2pNetworkEngine::new("ops", 2, true, -10).unwrap();
        assert!(matches!(
            net.connect_peer("peer_x"),
            Err(EnterpriseError::Unauthorized(_))
        ));
        net.allow_peer("ops", "peer_a").unwrap();
        net.allow_peer("ops", "peer_b").unwrap();
        net.connect_peer("peer_a").unwrap();
        net.connect_peer("peer_b").unwrap();

        assert!(net.should_relay("peer_a", "msg_1").unwrap());
        assert!(!net.should_relay("peer_b", "msg_1").unwrap());

        assert!(net.adjust_score("ops", "peer_a", -12).unwrap());
        assert_eq!(net.active_peer_count(), 1);
        assert!(matches!(
            net.should_relay("peer_a", "msg_2"),
            Err(EnterpriseError::Restricted(_))
        ));
    }
}
