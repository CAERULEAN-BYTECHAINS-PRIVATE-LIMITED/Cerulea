use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "core-banking-accounts",
    title: "Core Banking Accounts",
    raw_category: "Finance & Settlement",
    domain: "finance_settlement",
    division: Some("enterprise"),
    blurb: "Retail/commercial accounts with double-entry postings.",
    depends_on: &["stf", "fees"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Core Banking Accounts"];
pub const ACTIONS: &[&str] = &["grant_officer", "open_account", "set_status", "post_journal", "reverse_journal", "account", "trial_balance_diff", "journal_count"];

pub const BANK_ACCOUNT_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "owner", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "account_type", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "currency", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "balance", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "overdraft_limit", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "status", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "created_at", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AccountType {
    Asset,
    Liability,
    Equity,
    Revenue,
    Expense,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AccountStatus {
    Active,
    Frozen,
    Closed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EntrySide {
    Debit,
    Credit,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BankAccount {
    pub id: String,
    pub owner: String,
    pub account_type: AccountType,
    pub currency: String,
    pub balance: i128,
    pub overdraft_limit: u128,
    pub status: AccountStatus,
    pub created_at: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PostingLine {
    pub account_id: String,
    pub side: EntrySide,
    pub amount: u128,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct JournalEntry {
    pub entry_id: String,
    pub idempotency_key: String,
    pub currency: String,
    pub memo: String,
    pub lines: Vec<PostingLine>,
    pub posted_by: String,
    pub posted_at: u64,
    pub reverses: Option<String>,
}

/// Double-entry core banking ledger enforcing balanced postings, currency matching,
/// overdraft ceilings, account status checks, and idempotent journal entries.
pub struct CoreBankingLedger {
    admin: String,
    officers: BTreeSet<String>,
    accounts: BTreeMap<String, BankAccount>,
    journals: BTreeMap<String, JournalEntry>,
    idempotency_keys: BTreeSet<String>,
    next_seq: u64,
}

impl CoreBankingLedger {
    pub fn new(admin: &str) -> Result<Self, EnterpriseError> {
        if admin.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("admin is required".into()));
        }
        let mut officers = BTreeSet::new();
        officers.insert(admin.to_string());
        Ok(Self {
            admin: admin.to_string(),
            officers,
            accounts: BTreeMap::new(),
            journals: BTreeMap::new(),
            idempotency_keys: BTreeSet::new(),
            next_seq: 1,
        })
    }

    pub fn grant_officer(&mut self, caller: &str, officer: &str) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can grant officer".into()));
        }
        if officer.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("officer is required".into()));
        }
        self.officers.insert(officer.to_string());
        Ok(())
    }

    pub fn open_account(
        &mut self,
        caller: &str,
        account_id: &str,
        owner: &str,
        account_type: AccountType,
        currency: &str,
        overdraft_limit: u128,
        now: u64,
    ) -> Result<BankAccount, EnterpriseError> {
        if !self.officers.contains(caller) {
            return Err(EnterpriseError::Unauthorized("caller is not an authorized officer".into()));
        }
        if account_id.trim().is_empty() || owner.trim().is_empty() || currency.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("account_id, owner, and currency are required".into()));
        }
        if self.accounts.contains_key(account_id) {
            return Err(EnterpriseError::AlreadyExists(account_id.into()));
        }
        let account = BankAccount {
            id: account_id.to_string(),
            owner: owner.to_string(),
            account_type,
            currency: currency.to_ascii_uppercase(),
            balance: 0,
            overdraft_limit,
            status: AccountStatus::Active,
            created_at: now,
        };
        self.accounts.insert(account_id.to_string(), account.clone());
        Ok(account)
    }

    pub fn set_status(
        &mut self,
        caller: &str,
        account_id: &str,
        status: AccountStatus,
    ) -> Result<(), EnterpriseError> {
        if !self.officers.contains(caller) {
            return Err(EnterpriseError::Unauthorized("caller is not an authorized officer".into()));
        }
        let acct = self
            .accounts
            .get_mut(account_id)
            .ok_or_else(|| EnterpriseError::NotFound(account_id.into()))?;
        if status == AccountStatus::Closed && acct.balance != 0 {
            return Err(EnterpriseError::Restricted("cannot close account with non-zero balance".into()));
        }
        acct.status = status;
        Ok(())
    }

    /// Computes signed delta for an account balance based on normal side:
    /// Asset / Expense increase on Debit; Liability / Equity / Revenue increase on Credit.
    fn signed_delta(account_type: AccountType, side: EntrySide, amount: u128) -> Result<i128, EnterpriseError> {
        let amt = i128::try_from(amount).map_err(|_| EnterpriseError::Overflow("amount exceeds i128".into()))?;
        let increases = matches!(
            (account_type, side),
            (AccountType::Asset | AccountType::Expense, EntrySide::Debit)
                | (
                    AccountType::Liability | AccountType::Equity | AccountType::Revenue,
                    EntrySide::Credit
                )
        );
        Ok(if increases { amt } else { -amt })
    }

    /// Posts an atomic double-entry journal entry. Debits must equal credits.
    pub fn post_journal(
        &mut self,
        caller: &str,
        idempotency_key: &str,
        currency: &str,
        memo: &str,
        lines: Vec<PostingLine>,
        now: u64,
    ) -> Result<JournalEntry, EnterpriseError> {
        self.post_journal_internal(caller, idempotency_key, currency, memo, lines, now, None)
    }

    fn post_journal_internal(
        &mut self,
        caller: &str,
        idempotency_key: &str,
        currency: &str,
        memo: &str,
        lines: Vec<PostingLine>,
        now: u64,
        reverses: Option<String>,
    ) -> Result<JournalEntry, EnterpriseError> {
        if !self.officers.contains(caller) {
            return Err(EnterpriseError::Unauthorized("caller is not an authorized officer".into()));
        }
        if idempotency_key.trim().is_empty() || currency.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("idempotency_key and currency are required".into()));
        }
        if self.idempotency_keys.contains(idempotency_key) {
            return Err(EnterpriseError::AlreadyExists(format!(
                "duplicate idempotency key: {idempotency_key}"
            )));
        }
        if lines.len() < 2 {
            return Err(EnterpriseError::InvalidInput(
                "double-entry journal requires at least 2 posting lines".into(),
            ));
        }
        let norm_ccy = currency.to_ascii_uppercase();
        let mut debits: u128 = 0;
        let mut credits: u128 = 0;
        for line in &lines {
            if line.amount == 0 {
                return Err(EnterpriseError::InvalidInput("posting amount must be positive".into()));
            }
            match line.side {
                EntrySide::Debit => {
                    debits = debits
                        .checked_add(line.amount)
                        .ok_or_else(|| EnterpriseError::Overflow("debit sum overflow".into()))?;
                }
                EntrySide::Credit => {
                    credits = credits
                        .checked_add(line.amount)
                        .ok_or_else(|| EnterpriseError::Overflow("credit sum overflow".into()))?;
                }
            }
        }
        if debits != credits {
            return Err(EnterpriseError::ImbalancedJournal { debits, credits });
        }

        // Validate all target accounts and compute projected balances before mutating.
        let mut projected: BTreeMap<String, i128> = BTreeMap::new();
        for line in &lines {
            let acct = self
                .accounts
                .get(&line.account_id)
                .ok_or_else(|| EnterpriseError::NotFound(line.account_id.clone()))?;
            if acct.status != AccountStatus::Active {
                return Err(EnterpriseError::Frozen(line.account_id.clone()));
            }
            if acct.currency != norm_ccy {
                return Err(EnterpriseError::InvalidInput(format!(
                    "currency mismatch for {}: expected {norm_ccy}, got {}",
                    acct.id, acct.currency
                )));
            }
            let current = *projected.get(&acct.id).unwrap_or(&acct.balance);
            let delta = Self::signed_delta(acct.account_type, line.side, line.amount)?;
            let next = current
                .checked_add(delta)
                .ok_or_else(|| EnterpriseError::Overflow("account balance overflow".into()))?;
            projected.insert(acct.id.clone(), next);
        }

        for (acct_id, next_balance) in &projected {
            let acct = &self.accounts[acct_id];
            let floor = -(i128::try_from(acct.overdraft_limit)
                .map_err(|_| EnterpriseError::Overflow("overdraft exceeds i128".into()))?);
            if *next_balance < floor {
                return Err(EnterpriseError::InsufficientFunds {
                    available: acct.balance.saturating_sub(floor),
                    required: acct.balance.saturating_sub(*next_balance),
                });
            }
        }

        // Commit projected balances atomically.
        for (acct_id, next_balance) in projected {
            if let Some(acct) = self.accounts.get_mut(&acct_id) {
                acct.balance = next_balance;
            }
        }

        let entry_id = format!("je_{:06}", self.next_seq);
        self.next_seq += 1;
        let entry = JournalEntry {
            entry_id: entry_id.clone(),
            idempotency_key: idempotency_key.to_string(),
            currency: norm_ccy,
            memo: memo.to_string(),
            lines,
            posted_by: caller.to_string(),
            posted_at: now,
            reverses,
        };
        self.idempotency_keys.insert(idempotency_key.to_string());
        self.journals.insert(entry_id, entry.clone());
        Ok(entry)
    }

    /// Posts a reversing journal entry with all sides inverted.
    pub fn reverse_journal(
        &mut self,
        caller: &str,
        entry_id: &str,
        idempotency_key: &str,
        now: u64,
    ) -> Result<JournalEntry, EnterpriseError> {
        let original = self
            .journals
            .get(entry_id)
            .ok_or_else(|| EnterpriseError::NotFound(entry_id.into()))?
            .clone();
        if self.journals.values().any(|j| j.reverses.as_deref() == Some(entry_id)) {
            return Err(EnterpriseError::AlreadyExists(format!(
                "journal {entry_id} already reversed"
            )));
        }
        let inverted: Vec<PostingLine> = original
            .lines
            .into_iter()
            .map(|l| PostingLine {
                account_id: l.account_id,
                side: match l.side {
                    EntrySide::Debit => EntrySide::Credit,
                    EntrySide::Credit => EntrySide::Debit,
                },
                amount: l.amount,
            })
            .collect();
        self.post_journal_internal(
            caller,
            idempotency_key,
            &original.currency,
            &format!("reversal of {entry_id}"),
            inverted,
            now,
            Some(entry_id.to_string()),
        )
    }

    pub fn account(&self, account_id: &str) -> Option<&BankAccount> {
        self.accounts.get(account_id)
    }

    /// Sums net debit-normal vs credit-normal balances across a currency; must match (0 diff).
    pub fn trial_balance_diff(&self, currency: &str) -> i128 {
        let norm = currency.to_ascii_uppercase();
        let mut debit_side: i128 = 0;
        let mut credit_side: i128 = 0;
        for acct in self.accounts.values().filter(|a| a.currency == norm) {
            match acct.account_type {
                AccountType::Asset | AccountType::Expense => debit_side += acct.balance,
                AccountType::Liability | AccountType::Equity | AccountType::Revenue => {
                    credit_side += acct.balance
                }
            }
        }
        debit_side - credit_side
    }

    pub fn journal_count(&self) -> usize {
        self.journals.len()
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
    fn double_entry_posting_reversal_and_trial_balance_work() {
        let mut ledger = CoreBankingLedger::new("ops_admin").unwrap();
        ledger
            .open_account("ops_admin", "cash_vault", "bank", AccountType::Asset, "usd", 0, 10)
            .unwrap();
        ledger
            .open_account("ops_admin", "acct_alice", "alice", AccountType::Liability, "USD", 0, 10)
            .unwrap();
        ledger
            .open_account("ops_admin", "acct_bob", "bob", AccountType::Liability, "USD", 500, 10)
            .unwrap();

        // Deposit 1000 USD into Alice: Dr Cash 1000, Cr Alice Liability 1000
        let deposit = ledger
            .post_journal(
                "ops_admin",
                "idem-1",
                "USD",
                "initial deposit",
                vec![
                    PostingLine {
                        account_id: "cash_vault".into(),
                        side: EntrySide::Debit,
                        amount: 1000,
                    },
                    PostingLine {
                        account_id: "acct_alice".into(),
                        side: EntrySide::Credit,
                        amount: 1000,
                    },
                ],
                20,
            )
            .unwrap();

        assert_eq!(ledger.account("cash_vault").unwrap().balance, 1000);
        assert_eq!(ledger.account("acct_alice").unwrap().balance, 1000);
        assert_eq!(ledger.trial_balance_diff("USD"), 0);

        // Idempotency blocks duplicate key
        let dup = ledger.post_journal(
            "ops_admin",
            "idem-1",
            "USD",
            "duplicate",
            vec![
                PostingLine {
                    account_id: "cash_vault".into(),
                    side: EntrySide::Debit,
                    amount: 100,
                },
                PostingLine {
                    account_id: "acct_alice".into(),
                    side: EntrySide::Credit,
                    amount: 100,
                },
            ],
            21,
        );
        assert!(matches!(dup, Err(EnterpriseError::AlreadyExists(_))));

        // Imbalanced journal is rejected
        let bad = ledger.post_journal(
            "ops_admin",
            "idem-bad",
            "USD",
            "imbalanced",
            vec![
                PostingLine {
                    account_id: "cash_vault".into(),
                    side: EntrySide::Debit,
                    amount: 100,
                },
                PostingLine {
                    account_id: "acct_alice".into(),
                    side: EntrySide::Credit,
                    amount: 99,
                },
            ],
            22,
        );
        assert!(matches!(bad, Err(EnterpriseError::ImbalancedJournal { .. })));

        // Bob can overdraft within 500 limit, but not beyond
        ledger
            .post_journal(
                "ops_admin",
                "idem-2",
                "USD",
                "bob transfer to alice",
                vec![
                    PostingLine {
                        account_id: "acct_bob".into(),
                        side: EntrySide::Debit,
                        amount: 400,
                    },
                    PostingLine {
                        account_id: "acct_alice".into(),
                        side: EntrySide::Credit,
                        amount: 400,
                    },
                ],
                25,
            )
            .unwrap();
        assert_eq!(ledger.account("acct_bob").unwrap().balance, -400);
        assert_eq!(ledger.trial_balance_diff("USD"), 0);

        let over = ledger.post_journal(
            "ops_admin",
            "idem-3",
            "USD",
            "exceeds overdraft",
            vec![
                PostingLine {
                    account_id: "acct_bob".into(),
                    side: EntrySide::Debit,
                    amount: 200,
                },
                PostingLine {
                    account_id: "acct_alice".into(),
                    side: EntrySide::Credit,
                    amount: 200,
                },
            ],
            26,
        );
        assert!(matches!(over, Err(EnterpriseError::InsufficientFunds { .. })));

        // Reverse original deposit works once and restores balances
        ledger.reverse_journal("ops_admin", &deposit.entry_id, "idem-rev", 30).unwrap();
        assert_eq!(ledger.account("cash_vault").unwrap().balance, 0);
        assert_eq!(ledger.account("acct_alice").unwrap().balance, 400);
        assert_eq!(ledger.trial_balance_diff("USD"), 0);

        let double_rev = ledger.reverse_journal("ops_admin", &deposit.entry_id, "idem-rev-2", 31);
        assert!(matches!(double_rev, Err(EnterpriseError::AlreadyExists(_))));
    }
}
