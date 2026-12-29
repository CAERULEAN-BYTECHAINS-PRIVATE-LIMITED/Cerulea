use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "mempool-policy",
    title: "Mempool Policy",
    raw_category: "Core Architecture",
    domain: "core_architecture",
    division: None,
    blurb: "Adjustable acceptance policies for pending txs.",
    depends_on: &["evm-config", "fees"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Mempool Policy"];
pub const ACTIONS: &[&str] = &["update_policy", "set_sender_blocked", "accept_tx", "evict_expired", "select_for_block", "pending_count", "policy"];

pub const MEMPOOL_POLICY_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "min_gas_price", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "max_tx_bytes", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "max_tx_gas", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "max_pool_size", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "max_per_sender", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "rbf_bump_bps", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "tx_ttl_secs", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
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
pub struct MempoolPolicy {
    pub min_gas_price: u128,
    pub max_tx_bytes: usize,
    pub max_tx_gas: u64,
    pub max_pool_size: usize,
    pub max_per_sender: usize,
    pub rbf_bump_bps: u16,
    pub tx_ttl_secs: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PendingTx {
    pub tx_hash: String,
    pub sender: String,
    pub nonce: u64,
    pub gas_price: u128,
    pub gas_limit: u64,
    pub size_bytes: usize,
    pub received_at: u64,
}

/// Mempool acceptance and ordering engine enforcing dynamic fee floors, size/gas limits,
/// per-sender quotas, sender blocklists, replace-by-fee bumps, and TTL eviction.
pub struct MempoolPolicyEngine {
    admin: String,
    policy: MempoolPolicy,
    blocked_senders: BTreeSet<String>,
    pending: BTreeMap<String, PendingTx>,
    by_sender_nonce: BTreeMap<(String, u64), String>,
}

impl MempoolPolicyEngine {
    pub fn new(admin: &str, policy: MempoolPolicy) -> Result<Self, EnterpriseError> {
        if admin.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("admin is required".into()));
        }
        Self::validate_policy(&policy)?;
        Ok(Self {
            admin: admin.to_string(),
            policy,
            blocked_senders: BTreeSet::new(),
            pending: BTreeMap::new(),
            by_sender_nonce: BTreeMap::new(),
        })
    }

    fn validate_policy(p: &MempoolPolicy) -> Result<(), EnterpriseError> {
        if p.max_tx_bytes == 0 || p.max_tx_gas == 0 || p.max_pool_size == 0 || p.max_per_sender == 0 {
            return Err(EnterpriseError::InvalidInput("pool limits must be positive".into()));
        }
        if p.rbf_bump_bps > 10_000 {
            return Err(EnterpriseError::InvalidInput("rbf_bump_bps cannot exceed 10000".into()));
        }
        if p.tx_ttl_secs == 0 {
            return Err(EnterpriseError::InvalidInput("tx_ttl_secs must be positive".into()));
        }
        Ok(())
    }

    pub fn update_policy(&mut self, caller: &str, next: MempoolPolicy) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can update mempool policy".into()));
        }
        Self::validate_policy(&next)?;
        self.policy = next;
        Ok(())
    }

    pub fn set_sender_blocked(
        &mut self,
        caller: &str,
        sender: &str,
        blocked: bool,
    ) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can update sender blocklist".into()));
        }
        if blocked {
            self.blocked_senders.insert(sender.to_string());
        } else {
            self.blocked_senders.remove(sender);
        }
        Ok(())
    }

    pub fn accept_tx(&mut self, tx: PendingTx, now: u64) -> Result<Option<String>, EnterpriseError> {
        if tx.tx_hash.trim().is_empty() || tx.sender.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("tx_hash and sender are required".into()));
        }
        if self.blocked_senders.contains(&tx.sender) {
            return Err(EnterpriseError::Restricted(format!("sender {} is blocked", tx.sender)));
        }
        if self.pending.contains_key(&tx.tx_hash) {
            return Err(EnterpriseError::AlreadyExists(tx.tx_hash));
        }
        if tx.size_bytes == 0 || tx.size_bytes > self.policy.max_tx_bytes {
            return Err(EnterpriseError::Restricted("tx size outside policy limit".into()));
        }
        if tx.gas_limit == 0 || tx.gas_limit > self.policy.max_tx_gas {
            return Err(EnterpriseError::Restricted("tx gas_limit outside policy limit".into()));
        }
        if tx.gas_price < self.policy.min_gas_price {
            return Err(EnterpriseError::Restricted("gas_price below mempool minimum".into()));
        }

        let key = (tx.sender.clone(), tx.nonce);
        let mut replaced_hash = None;
        if let Some(existing_hash) = self.by_sender_nonce.get(&key).cloned() {
            let existing = &self.pending[&existing_hash];
            let min_bump = existing
                .gas_price
                .saturating_mul(10_000 + self.policy.rbf_bump_bps as u128)
                / 10_000;
            if tx.gas_price < min_bump {
                return Err(EnterpriseError::Restricted(format!(
                    "replacement requires gas_price >= {min_bump}"
                )));
            }
            self.pending.remove(&existing_hash);
            replaced_hash = Some(existing_hash);
        } else {
            if self.pending.len() >= self.policy.max_pool_size {
                return Err(EnterpriseError::Restricted("mempool capacity reached".into()));
            }
            let sender_count = self.pending.values().filter(|t| t.sender == tx.sender).count();
            if sender_count >= self.policy.max_per_sender {
                return Err(EnterpriseError::Restricted("sender pending quota reached".into()));
            }
        }

        let mut accepted = tx;
        accepted.received_at = now;
        let hash = accepted.tx_hash.clone();
        self.by_sender_nonce.insert(key, hash.clone());
        self.pending.insert(hash, accepted);
        Ok(replaced_hash)
    }

    pub fn evict_expired(&mut self, now: u64) -> Vec<String> {
        let ttl = self.policy.tx_ttl_secs;
        let expired: Vec<String> = self
            .pending
            .values()
            .filter(|t| now.saturating_sub(t.received_at) >= ttl)
            .map(|t| t.tx_hash.clone())
            .collect();
        for hash in &expired {
            if let Some(tx) = self.pending.remove(hash) {
                self.by_sender_nonce.remove(&(tx.sender, tx.nonce));
            }
        }
        expired
    }

    /// Selects pending transactions ordered by highest gas price (oldest first on ties)
    /// without exceeding `block_gas_limit`.
    pub fn select_for_block(&self, block_gas_limit: u64) -> Vec<PendingTx> {
        let mut candidates: Vec<&PendingTx> = self.pending.values().collect();
        candidates.sort_by(|a, b| {
            b.gas_price
                .cmp(&a.gas_price)
                .then_with(|| a.received_at.cmp(&b.received_at))
                .then_with(|| a.nonce.cmp(&b.nonce))
        });
        let mut used = 0u64;
        let mut selected = Vec::new();
        for tx in candidates {
            if used.saturating_add(tx.gas_limit) <= block_gas_limit {
                used += tx.gas_limit;
                selected.push(tx.clone());
            }
        }
        selected
    }

    pub fn pending_count(&self) -> usize {
        self.pending.len()
    }

    pub fn policy(&self) -> &MempoolPolicy {
        &self.policy
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn base_policy() -> MempoolPolicy {
        MempoolPolicy {
            min_gas_price: 100,
            max_tx_bytes: 1_024,
            max_tx_gas: 500_000,
            max_pool_size: 4,
            max_per_sender: 2,
            rbf_bump_bps: 1_000, // 10%
            tx_ttl_secs: 60,
        }
    }

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn enforces_fee_floor_rbf_ordering_and_ttl_eviction() {
        let mut mp = MempoolPolicyEngine::new("net_admin", base_policy()).unwrap();

        let low_fee = PendingTx {
            tx_hash: "tx_low".into(),
            sender: "alice".into(),
            nonce: 0,
            gas_price: 50,
            gas_limit: 21_000,
            size_bytes: 200,
            received_at: 0,
        };
        assert!(matches!(mp.accept_tx(low_fee, 10), Err(EnterpriseError::Restricted(_))));

        mp.accept_tx(
            PendingTx {
                tx_hash: "tx_1".into(),
                sender: "alice".into(),
                nonce: 0,
                gas_price: 100,
                gas_limit: 21_000,
                size_bytes: 200,
                received_at: 0,
            },
            10,
        )
        .unwrap();

        // Replace-by-fee with <10% bump fails
        assert!(matches!(
            mp.accept_tx(
                PendingTx {
                    tx_hash: "tx_1_low".into(),
                    sender: "alice".into(),
                    nonce: 0,
                    gas_price: 105,
                    gas_limit: 21_000,
                    size_bytes: 200,
                    received_at: 0,
                },
                12,
            ),
            Err(EnterpriseError::Restricted(_))
        ));

        // 10% bump succeeds and replaces tx_1
        let replaced = mp
            .accept_tx(
                PendingTx {
                    tx_hash: "tx_1_rbf".into(),
                    sender: "alice".into(),
                    nonce: 0,
                    gas_price: 110,
                    gas_limit: 21_000,
                    size_bytes: 200,
                    received_at: 0,
                },
                15,
            )
            .unwrap();
        assert_eq!(replaced.as_deref(), Some("tx_1"));

        mp.accept_tx(
            PendingTx {
                tx_hash: "tx_2".into(),
                sender: "bob".into(),
                nonce: 0,
                gas_price: 250,
                gas_limit: 30_000,
                size_bytes: 200,
                received_at: 0,
            },
            20,
        )
        .unwrap();

        let block = mp.select_for_block(60_000);
        assert_eq!(block[0].tx_hash, "tx_2");
        assert_eq!(block[1].tx_hash, "tx_1_rbf");

        // At t=75, tx_1_rbf (received at 15, ttl 60) expires; tx_2 (received at 20) stays
        let evicted = mp.evict_expired(75);
        assert_eq!(evicted, vec!["tx_1_rbf"]);
        assert_eq!(mp.pending_count(), 1);
    }
}
