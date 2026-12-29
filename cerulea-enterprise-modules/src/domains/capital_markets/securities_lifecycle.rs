use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "securities-lifecycle",
    title: "Securities Lifecycle",
    raw_category: "Capital Markets",
    domain: "capital_markets",
    division: Some("enterprise"),
    blurb: "Issuance, transfers, and corporate actions with restrictions.",
    depends_on: &["stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Securities Lifecycle"];
pub const ACTIONS: &[&str] = &["isin", "whitelist_holder", "set_frozen", "issue", "transfer", "force_transfer", "execute_split", "balance_of", "total_supply", "corporate_actions"];

pub const HOLDER_PROFILE_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "holder_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "jurisdiction", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "accredited", field_type: "boolean", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "lockup_until", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "frozen", field_type: "boolean", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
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
pub struct HolderProfile {
    pub holder_id: String,
    pub jurisdiction: String,
    pub accredited: bool,
    pub lockup_until: u64,
    pub frozen: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CorporateAction {
    pub action_id: String,
    pub kind: String,
    pub ratio_num: u64,
    pub ratio_den: u64,
    pub executed_at: u64,
}

/// Restricted securities registry supporting holder allowlisting, jurisdiction gating,
/// lockup periods, issuance, transfers, compliance force-transfer, and stock splits.
pub struct SecuritiesRegistry {
    issuer: String,
    isin: String,
    allowed_jurisdictions: BTreeSet<String>,
    require_accredited: bool,
    holders: BTreeMap<String, HolderProfile>,
    balances: BTreeMap<String, u128>,
    total_supply: u128,
    max_supply: u128,
    actions: Vec<CorporateAction>,
    next_action_seq: u64,
}

impl SecuritiesRegistry {
    pub fn new(
        issuer: &str,
        isin: &str,
        max_supply: u128,
        require_accredited: bool,
        jurisdictions: &[&str],
    ) -> Result<Self, EnterpriseError> {
        if issuer.trim().is_empty() || isin.trim().is_empty() || max_supply == 0 {
            return Err(EnterpriseError::InvalidInput("issuer, isin, and positive max_supply required".into()));
        }
        Ok(Self {
            issuer: issuer.to_string(),
            isin: isin.to_string(),
            allowed_jurisdictions: jurisdictions.iter().map(|j| j.to_ascii_uppercase()).collect(),
            require_accredited,
            holders: BTreeMap::new(),
            balances: BTreeMap::new(),
            total_supply: 0,
            max_supply,
            actions: Vec::new(),
            next_action_seq: 1,
        })
    }

    pub fn isin(&self) -> &str {
        &self.isin
    }

    pub fn whitelist_holder(
        &mut self,
        caller: &str,
        holder_id: &str,
        jurisdiction: &str,
        accredited: bool,
        lockup_until: u64,
    ) -> Result<(), EnterpriseError> {
        if caller != self.issuer {
            return Err(EnterpriseError::Unauthorized("only issuer can whitelist holders".into()));
        }
        let jur = jurisdiction.to_ascii_uppercase();
        if !self.allowed_jurisdictions.is_empty() && !self.allowed_jurisdictions.contains(&jur) {
            return Err(EnterpriseError::Restricted(format!("jurisdiction {jur} not permitted")));
        }
        if self.require_accredited && !accredited {
            return Err(EnterpriseError::Restricted("accredited investor status required".into()));
        }
        self.holders.insert(
            holder_id.to_string(),
            HolderProfile {
                holder_id: holder_id.to_string(),
                jurisdiction: jur,
                accredited,
                lockup_until,
                frozen: false,
            },
        );
        Ok(())
    }

    pub fn set_frozen(&mut self, caller: &str, holder_id: &str, frozen: bool) -> Result<(), EnterpriseError> {
        if caller != self.issuer {
            return Err(EnterpriseError::Unauthorized("only issuer can freeze holders".into()));
        }
        let profile = self
            .holders
            .get_mut(holder_id)
            .ok_or_else(|| EnterpriseError::NotFound(holder_id.into()))?;
        profile.frozen = frozen;
        Ok(())
    }

    pub fn issue(&mut self, caller: &str, to: &str, amount: u128) -> Result<(), EnterpriseError> {
        if caller != self.issuer {
            return Err(EnterpriseError::Unauthorized("only issuer can issue securities".into()));
        }
        if amount == 0 {
            return Err(EnterpriseError::InvalidInput("amount must be positive".into()));
        }
        let holder = self
            .holders
            .get(to)
            .ok_or_else(|| EnterpriseError::Restricted(format!("holder {to} not whitelisted")))?;
        if holder.frozen {
            return Err(EnterpriseError::Frozen(to.into()));
        }
        let next_supply = self
            .total_supply
            .checked_add(amount)
            .ok_or_else(|| EnterpriseError::Overflow("supply overflow".into()))?;
        if next_supply > self.max_supply {
            return Err(EnterpriseError::Restricted("exceeds authorized max supply".into()));
        }
        *self.balances.entry(to.to_string()).or_insert(0) += amount;
        self.total_supply = next_supply;
        Ok(())
    }

    pub fn transfer(&mut self, from: &str, to: &str, amount: u128, now: u64) -> Result<(), EnterpriseError> {
        if amount == 0 {
            return Err(EnterpriseError::InvalidInput("amount must be positive".into()));
        }
        let sender = self
            .holders
            .get(from)
            .ok_or_else(|| EnterpriseError::Restricted(format!("sender {from} not whitelisted")))?;
        let receiver = self
            .holders
            .get(to)
            .ok_or_else(|| EnterpriseError::Restricted(format!("receiver {to} not whitelisted")))?;
        if sender.frozen {
            return Err(EnterpriseError::Frozen(from.into()));
        }
        if receiver.frozen {
            return Err(EnterpriseError::Frozen(to.into()));
        }
        if now < sender.lockup_until {
            return Err(EnterpriseError::Restricted(format!(
                "sender {from} is locked until {}",
                sender.lockup_until
            )));
        }
        self.move_balance(from, to, amount)
    }

    pub fn force_transfer(
        &mut self,
        caller: &str,
        from: &str,
        to: &str,
        amount: u128,
    ) -> Result<(), EnterpriseError> {
        if caller != self.issuer {
            return Err(EnterpriseError::Unauthorized("only issuer can force transfer".into()));
        }
        if !self.holders.contains_key(to) {
            return Err(EnterpriseError::Restricted(format!("receiver {to} not whitelisted")));
        }
        self.move_balance(from, to, amount)
    }

    fn move_balance(&mut self, from: &str, to: &str, amount: u128) -> Result<(), EnterpriseError> {
        let bal = *self.balances.get(from).unwrap_or(&0);
        if bal < amount {
            return Err(EnterpriseError::InsufficientFunds {
                available: bal as i128,
                required: amount as i128,
            });
        }
        self.balances.insert(from.to_string(), bal - amount);
        *self.balances.entry(to.to_string()).or_insert(0) += amount;
        Ok(())
    }

    /// Executes a proportional stock split (e.g. 2:1 -> ratio_num=2, ratio_den=1).
    pub fn execute_split(
        &mut self,
        caller: &str,
        ratio_num: u64,
        ratio_den: u64,
        now: u64,
    ) -> Result<CorporateAction, EnterpriseError> {
        if caller != self.issuer {
            return Err(EnterpriseError::Unauthorized("only issuer can run corporate actions".into()));
        }
        if ratio_num == 0 || ratio_den == 0 {
            return Err(EnterpriseError::InvalidInput("split ratio values must be positive".into()));
        }
        let mut new_total: u128 = 0;
        let mut new_balances = BTreeMap::new();
        for (holder, bal) in &self.balances {
            let scaled = bal
                .checked_mul(ratio_num as u128)
                .ok_or_else(|| EnterpriseError::Overflow("split multiplication overflow".into()))?
                / (ratio_den as u128);
            new_total += scaled;
            new_balances.insert(holder.clone(), scaled);
        }
        self.balances = new_balances;
        self.total_supply = new_total;
        self.max_supply = self.max_supply.saturating_mul(ratio_num as u128) / (ratio_den as u128);

        let action = CorporateAction {
            action_id: format!("ca_{:04}", self.next_action_seq),
            kind: "stock_split".into(),
            ratio_num,
            ratio_den,
            executed_at: now,
        };
        self.next_action_seq += 1;
        self.actions.push(action.clone());
        Ok(action)
    }

    pub fn balance_of(&self, holder_id: &str) -> u128 {
        *self.balances.get(holder_id).unwrap_or(&0)
    }

    pub fn total_supply(&self) -> u128 {
        self.total_supply
    }

    pub fn corporate_actions(&self) -> &[CorporateAction] {
        &self.actions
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
    fn enforces_restrictions_lockup_and_corporate_split() {
        let mut reg = SecuritiesRegistry::new("issuer", "US0001234567", 10_000, true, &["US", "SG"]).unwrap();
        assert!(matches!(
            reg.whitelist_holder("issuer", "bad_jur", "XX", true, 0),
            Err(EnterpriseError::Restricted(_))
        ));
        assert!(matches!(
            reg.whitelist_holder("issuer", "retail", "US", false, 0),
            Err(EnterpriseError::Restricted(_))
        ));

        reg.whitelist_holder("issuer", "inv_a", "US", true, 100).unwrap();
        reg.whitelist_holder("issuer", "inv_b", "SG", true, 0).unwrap();
        reg.issue("issuer", "inv_a", 1_000).unwrap();

        // Lockup blocks early transfer
        assert!(matches!(
            reg.transfer("inv_a", "inv_b", 200, 50),
            Err(EnterpriseError::Restricted(_))
        ));
        // After lockup transfer succeeds
        reg.transfer("inv_a", "inv_b", 200, 100).unwrap();
        assert_eq!(reg.balance_of("inv_a"), 800);
        assert_eq!(reg.balance_of("inv_b"), 200);

        // Freeze blocks normal transfer but issuer can force_transfer
        reg.set_frozen("issuer", "inv_b", true).unwrap();
        assert!(matches!(
            reg.transfer("inv_b", "inv_a", 50, 120),
            Err(EnterpriseError::Frozen(_))
        ));
        reg.force_transfer("issuer", "inv_b", "inv_a", 50).unwrap();
        assert_eq!(reg.balance_of("inv_a"), 850);
        assert_eq!(reg.balance_of("inv_b"), 150);

        // 2:1 stock split
        reg.execute_split("issuer", 2, 1, 200).unwrap();
        assert_eq!(reg.balance_of("inv_a"), 1_700);
        assert_eq!(reg.balance_of("inv_b"), 300);
        assert_eq!(reg.total_supply(), 2_000);
        assert_eq!(reg.corporate_actions().len(), 1);
    }
}
