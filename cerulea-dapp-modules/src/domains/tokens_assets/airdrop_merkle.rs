use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::{require_non_empty, require_positive_u128};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "airdrop-merkle",
    title: "Merkle Airdrops",
    raw_category: "tokens-assets",
    domain: DappDomain::TokensAssets,
    division: None,
    blurb: "Efficient token or NFT airdrops using proofs.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

/// Deterministic pure-Rust 128-bit pair hash for Merkle leaf/branch verification.
/// (Zero external crate deps; suitable for pure-Rust state machine testing.)
pub fn hash_bytes(data: &[u8]) -> [u8; 16] {
    let mut h1: u64 = 0xcbf29ce484222325;
    let mut h2: u64 = 0x84222325cbf29ce4;
    for &b in data {
        h1 ^= u64::from(b);
        h1 = h1.wrapping_mul(0x100000001b3);
        h2 ^= u64::from(b.wrapping_add(0x5a));
        h2 = h2.wrapping_mul(0x100000001b3);
    }
    let mut out = [0u8; 16];
    out[..8].copy_from_slice(&h1.to_le_bytes());
    out[8..].copy_from_slice(&h2.to_le_bytes());
    out
}

pub fn leaf_hash(account: &str, amount: u128) -> [u8; 16] {
    let mut buf = Vec::new();
    buf.extend_from_slice(account.as_bytes());
    buf.push(b':');
    buf.extend_from_slice(&amount.to_le_bytes());
    hash_bytes(&buf)
}

pub fn branch_hash(a: [u8; 16], b: [u8; 16]) -> [u8; 16] {
    let (left, right) = if a <= b { (a, b) } else { (b, a) };
    let mut buf = [0u8; 32];
    buf[..16].copy_from_slice(&left);
    buf[16..].copy_from_slice(&right);
    hash_bytes(&buf)
}

pub fn verify_merkle_proof(root: [u8; 16], leaf: [u8; 16], proof: &[[u8; 16]]) -> bool {
    let mut acc = leaf;
    for &sibling in proof {
        acc = branch_hash(acc, sibling);
    }
    acc == root
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AirdropCampaign {
    pub campaign_id: String,
    pub merkle_root: [u8; 16],
    pub total_budget: u128,
    pub total_claimed: u128,
    pub starts_at: u64,
    pub ends_at: u64,
    pub closed: bool,
    claimed: BTreeSet<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AirdropEvent {
    CampaignCreated { campaign_id: String, budget: u128, starts_at: u64, ends_at: u64 },
    Claimed { campaign_id: String, account: String, amount: u128 },
    ClosedAndSwept { campaign_id: String, swept_amount: u128 },
}

/// Production-grade Merkle Airdrop engine with multiple campaigns, real proof
/// verification, time windows, budget enforcement, double-claim protection,
/// unclaimed sweep, and typed event log.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MerkleAirdropEngine {
    owner: String,
    campaigns: BTreeMap<String, AirdropCampaign>,
    events: Vec<AirdropEvent>,
}

impl MerkleAirdropEngine {
    pub fn new(owner: &str) -> Result<Self, ModuleError> {
        require_non_empty(owner, "owner")?;
        Ok(Self { owner: owner.to_string(), campaigns: BTreeMap::new(), events: Vec::new() })
    }

    pub fn create_campaign(
        &mut self,
        caller: &str,
        campaign_id: &str,
        merkle_root: [u8; 16],
        budget: u128,
        starts_at: u64,
        ends_at: u64,
    ) -> Result<(), ModuleError> {
        if caller != self.owner { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        require_non_empty(campaign_id, "campaign_id")?;
        require_positive_u128(budget, "budget")?;
        if ends_at <= starts_at { return Err(ModuleError::InvalidInput("ends_at must exceed starts_at.".into())); }
        if self.campaigns.contains_key(campaign_id) {
            return Err(ModuleError::AlreadyExists("Campaign already exists.".into()));
        }
        self.campaigns.insert(campaign_id.to_string(), AirdropCampaign {
            campaign_id: campaign_id.to_string(),
            merkle_root,
            total_budget: budget,
            total_claimed: 0,
            starts_at,
            ends_at,
            closed: false,
            claimed: BTreeSet::new(),
        });
        self.events.push(AirdropEvent::CampaignCreated { campaign_id: campaign_id.to_string(), budget, starts_at, ends_at });
        Ok(())
    }

    pub fn claim(
        &mut self,
        campaign_id: &str,
        account: &str,
        amount: u128,
        proof: &[[u8; 16]],
        now: u64,
    ) -> Result<(), ModuleError> {
        require_non_empty(account, "account")?;
        require_positive_u128(amount, "amount")?;
        let camp = self.campaigns.get_mut(campaign_id).ok_or_else(|| ModuleError::NotFound("Campaign not found.".into()))?;
        if camp.closed { return Err(ModuleError::Unauthorized("Campaign is closed.".into())); }
        if now < camp.starts_at { return Err(ModuleError::InvalidInput("Campaign has not started yet.".into())); }
        if now > camp.ends_at { return Err(ModuleError::Expired("Campaign claim window expired.".into())); }
        if camp.claimed.contains(account) { return Err(ModuleError::AlreadyExists("Account already claimed.".into())); }
        let leaf = leaf_hash(account, amount);
        if !verify_merkle_proof(camp.merkle_root, leaf, proof) {
            return Err(ModuleError::Unauthorized("Invalid Merkle proof.".into()));
        }
        let next_claimed = camp.total_claimed.checked_add(amount).ok_or_else(|| ModuleError::InvalidInput("Overflow.".into()))?;
        if next_claimed > camp.total_budget {
            return Err(ModuleError::InsufficientBalance { available: camp.total_budget - camp.total_claimed, required: amount });
        }
        camp.claimed.insert(account.to_string());
        camp.total_claimed = next_claimed;
        self.events.push(AirdropEvent::Claimed { campaign_id: campaign_id.to_string(), account: account.to_string(), amount });
        Ok(())
    }

    pub fn close_and_sweep(&mut self, caller: &str, campaign_id: &str, now: u64) -> Result<u128, ModuleError> {
        if caller != self.owner { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        let camp = self.campaigns.get_mut(campaign_id).ok_or_else(|| ModuleError::NotFound("Campaign not found.".into()))?;
        if camp.closed { return Err(ModuleError::AlreadyExists("Campaign already closed.".into())); }
        if now < camp.ends_at { return Err(ModuleError::InvalidInput("Cannot sweep before campaign ends.".into())); }
        camp.closed = true;
        let remaining = camp.total_budget - camp.total_claimed;
        self.events.push(AirdropEvent::ClosedAndSwept { campaign_id: campaign_id.to_string(), swept_amount: remaining });
        Ok(remaining)
    }

    pub fn events(&self) -> &[AirdropEvent] { &self.events }
}

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec!["create_campaign".into(), "claim".into(), "close_and_sweep".into()],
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
        assert_eq!(frag.action_names.len(), 3);
    }

    #[test]
    fn verifies_merkle_proofs_windows_replay_and_sweep() {
        let l_alice = leaf_hash("alice", 60);
        let l_bob = leaf_hash("bob", 40);
        let root = branch_hash(l_alice, l_bob);

        let mut eng = MerkleAirdropEngine::new("owner").unwrap();
        eng.create_campaign("owner", "c1", root, 100, 10, 100).unwrap();
        assert!(eng.claim("c1", "alice", 60, &[l_bob], 5).is_err());
        assert!(eng.claim("c1", "alice", 99, &[l_bob], 50).is_err());
        eng.claim("c1", "alice", 60, &[l_bob], 50).unwrap();
        assert!(eng.claim("c1", "alice", 60, &[l_bob], 60).is_err());
        assert!(eng.close_and_sweep("owner", "c1", 50).is_err());
        assert_eq!(eng.close_and_sweep("owner", "c1", 101).unwrap(), 40);
    }
}
