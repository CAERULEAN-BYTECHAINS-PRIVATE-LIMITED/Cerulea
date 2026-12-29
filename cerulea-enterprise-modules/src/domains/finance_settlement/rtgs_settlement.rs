use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "rtgs-settlement",
    title: "RTGS Settlement",
    raw_category: "Finance & Settlement",
    domain: "finance_settlement",
    division: Some("enterprise"),
    blurb: "Real-time gross/net settlement with queues and windows.",
    depends_on: &["fees", "evm-config"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Rtgs Settlement"];
pub const ACTIONS: &[&str] = &["set_window", "register_participant", "fund_participant", "submit", "process_queue", "cancel_queued", "participant", "queued_count"];

pub const SETTLEMENT_INSTRUCTION_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "sender_bic", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "receiver_bic", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "amount", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "priority", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "submitted_at", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "settled_at", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "status", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum PaymentPriority {
    Urgent = 0,
    High = 1,
    Normal = 2,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum InstructionStatus {
    Queued,
    Settled,
    Cancelled,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParticipantAccount {
    pub bic: String,
    pub balance: u128,
    pub intraday_limit: u128,
    pub intraday_used: u128,
    pub active: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SettlementInstruction {
    pub id: String,
    pub sender_bic: String,
    pub receiver_bic: String,
    pub amount: u128,
    pub priority: PaymentPriority,
    pub submitted_at: u64,
    pub settled_at: Option<u64>,
    pub status: InstructionStatus,
}

/// Real-time gross settlement engine supporting settlement windows, intraday liquidity
/// credit caps, priority queuing, and deterministic queue draining.
pub struct RtgsEngine {
    operator: String,
    window_open: bool,
    participants: BTreeMap<String, ParticipantAccount>,
    instructions: BTreeMap<String, SettlementInstruction>,
    next_seq: u64,
}

impl RtgsEngine {
    pub fn new(operator: &str) -> Result<Self, EnterpriseError> {
        if operator.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("operator is required".into()));
        }
        Ok(Self {
            operator: operator.to_string(),
            window_open: true,
            participants: BTreeMap::new(),
            instructions: BTreeMap::new(),
            next_seq: 1,
        })
    }

    pub fn set_window(&mut self, caller: &str, open: bool) -> Result<(), EnterpriseError> {
        if caller != self.operator {
            return Err(EnterpriseError::Unauthorized("only operator can toggle window".into()));
        }
        self.window_open = open;
        Ok(())
    }

    pub fn register_participant(
        &mut self,
        caller: &str,
        bic: &str,
        initial_balance: u128,
        intraday_limit: u128,
    ) -> Result<(), EnterpriseError> {
        if caller != self.operator {
            return Err(EnterpriseError::Unauthorized("only operator can register participants".into()));
        }
        if bic.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("bic is required".into()));
        }
        if self.participants.contains_key(bic) {
            return Err(EnterpriseError::AlreadyExists(bic.into()));
        }
        self.participants.insert(
            bic.to_string(),
            ParticipantAccount {
                bic: bic.to_string(),
                balance: initial_balance,
                intraday_limit,
                intraday_used: 0,
                active: true,
            },
        );
        Ok(())
    }

    pub fn fund_participant(&mut self, caller: &str, bic: &str, amount: u128) -> Result<(), EnterpriseError> {
        if caller != self.operator {
            return Err(EnterpriseError::Unauthorized("only operator can fund participants".into()));
        }
        if amount == 0 {
            return Err(EnterpriseError::InvalidInput("amount must be positive".into()));
        }
        let p = self
            .participants
            .get_mut(bic)
            .ok_or_else(|| EnterpriseError::NotFound(bic.into()))?;
        // Repay intraday liquidity used before crediting free balance.
        let repay = amount.min(p.intraday_used);
        p.intraday_used -= repay;
        let remainder = amount - repay;
        p.balance = p
            .balance
            .checked_add(remainder)
            .ok_or_else(|| EnterpriseError::Overflow("participant balance overflow".into()))?;
        Ok(())
    }

    fn available_liquidity(p: &ParticipantAccount) -> u128 {
        p.balance.saturating_add(p.intraday_limit.saturating_sub(p.intraday_used))
    }

    fn try_settle_balances(
        participants: &mut BTreeMap<String, ParticipantAccount>,
        sender_bic: &str,
        receiver_bic: &str,
        amount: u128,
    ) -> Result<bool, EnterpriseError> {
        let avail = participants
            .get(sender_bic)
            .map(Self::available_liquidity)
            .ok_or_else(|| EnterpriseError::NotFound(sender_bic.into()))?;
        if avail < amount {
            return Ok(false);
        }
        let sender = participants.get_mut(sender_bic).unwrap();
        if sender.balance >= amount {
            sender.balance -= amount;
        } else {
            let draw = amount - sender.balance;
            sender.balance = 0;
            sender.intraday_used += draw;
        }
        let receiver = participants
            .get_mut(receiver_bic)
            .ok_or_else(|| EnterpriseError::NotFound(receiver_bic.into()))?;
        receiver.balance = receiver
            .balance
            .checked_add(amount)
            .ok_or_else(|| EnterpriseError::Overflow("receiver balance overflow".into()))?;
        Ok(true)
    }

    /// Submits an RTGS instruction; settles immediately if liquidity allows, else queues it.
    pub fn submit(
        &mut self,
        sender_bic: &str,
        receiver_bic: &str,
        amount: u128,
        priority: PaymentPriority,
        now: u64,
    ) -> Result<SettlementInstruction, EnterpriseError> {
        if !self.window_open {
            return Err(EnterpriseError::WindowClosed("RTGS window is closed".into()));
        }
        if sender_bic == receiver_bic {
            return Err(EnterpriseError::InvalidInput("sender and receiver must differ".into()));
        }
        if amount == 0 {
            return Err(EnterpriseError::InvalidInput("amount must be positive".into()));
        }
        let sender = self
            .participants
            .get(sender_bic)
            .ok_or_else(|| EnterpriseError::NotFound(sender_bic.into()))?;
        let receiver = self
            .participants
            .get(receiver_bic)
            .ok_or_else(|| EnterpriseError::NotFound(receiver_bic.into()))?;
        if !sender.active || !receiver.active {
            return Err(EnterpriseError::Frozen("participant is inactive".into()));
        }

        let settled = Self::try_settle_balances(&mut self.participants, sender_bic, receiver_bic, amount)?;
        let id = format!("rtgs_{:06}", self.next_seq);
        self.next_seq += 1;
        let inst = SettlementInstruction {
            id: id.clone(),
            sender_bic: sender_bic.to_string(),
            receiver_bic: receiver_bic.to_string(),
            amount,
            priority,
            submitted_at: now,
            settled_at: if settled { Some(now) } else { None },
            status: if settled {
                InstructionStatus::Settled
            } else {
                InstructionStatus::Queued
            },
        };
        self.instructions.insert(id, inst.clone());
        Ok(inst)
    }

    /// Drains queued instructions in (priority, submitted_at, id) order while liquidity permits.
    pub fn process_queue(&mut self, now: u64) -> Result<Vec<String>, EnterpriseError> {
        if !self.window_open {
            return Err(EnterpriseError::WindowClosed("RTGS window is closed".into()));
        }
        let mut order: Vec<(PaymentPriority, u64, String)> = self
            .instructions
            .values()
            .filter(|i| i.status == InstructionStatus::Queued)
            .map(|i| (i.priority, i.submitted_at, i.id.clone()))
            .collect();
        order.sort();

        let mut settled_ids = Vec::new();
        for (_, _, id) in order {
            let (s_bic, r_bic, amt) = {
                let i = &self.instructions[&id];
                (i.sender_bic.clone(), i.receiver_bic.clone(), i.amount)
            };
            if Self::try_settle_balances(&mut self.participants, &s_bic, &r_bic, amt)? {
                let i = self.instructions.get_mut(&id).unwrap();
                i.status = InstructionStatus::Settled;
                i.settled_at = Some(now);
                settled_ids.push(id);
            }
        }
        Ok(settled_ids)
    }

    pub fn cancel_queued(&mut self, sender_bic: &str, id: &str) -> Result<(), EnterpriseError> {
        let inst = self
            .instructions
            .get_mut(id)
            .ok_or_else(|| EnterpriseError::NotFound(id.into()))?;
        if inst.sender_bic != sender_bic {
            return Err(EnterpriseError::Unauthorized("only sender can cancel queued payment".into()));
        }
        if inst.status != InstructionStatus::Queued {
            return Err(EnterpriseError::Restricted("only queued instructions can be cancelled".into()));
        }
        inst.status = InstructionStatus::Cancelled;
        Ok(())
    }

    pub fn participant(&self, bic: &str) -> Option<&ParticipantAccount> {
        self.participants.get(bic)
    }

    pub fn queued_count(&self) -> usize {
        self.instructions
            .values()
            .filter(|i| i.status == InstructionStatus::Queued)
            .count()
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
    fn settles_with_intraday_credit_and_priority_queue_draining() {
        let mut rtgs = RtgsEngine::new("central_bank").unwrap();
        rtgs.register_participant("central_bank", "BANKA", 500, 300).unwrap();
        rtgs.register_participant("central_bank", "BANKB", 100, 0).unwrap();

        // Uses 500 balance + 200 intraday credit
        let first = rtgs.submit("BANKA", "BANKB", 700, PaymentPriority::High, 10).unwrap();
        assert_eq!(first.status, InstructionStatus::Settled);
        assert_eq!(rtgs.participant("BANKA").unwrap().balance, 0);
        assert_eq!(rtgs.participant("BANKA").unwrap().intraday_used, 200);
        assert_eq!(rtgs.participant("BANKB").unwrap().balance, 800);

        // Two payments exceed remaining 100 intraday liquidity -> queued
        let normal = rtgs.submit("BANKA", "BANKB", 200, PaymentPriority::Normal, 11).unwrap();
        let urgent = rtgs.submit("BANKA", "BANKB", 250, PaymentPriority::Urgent, 12).unwrap();
        assert_eq!(normal.status, InstructionStatus::Queued);
        assert_eq!(urgent.status, InstructionStatus::Queued);
        assert_eq!(rtgs.queued_count(), 2);

        // Fund 400: 200 repays intraday credit, 200 free balance + 300 intraday = 500 avail -> drains both
        rtgs.fund_participant("central_bank", "BANKA", 400).unwrap();
        let drained = rtgs.process_queue(20).unwrap();
        assert_eq!(drained, vec![urgent.id, normal.id]);
        assert_eq!(rtgs.queued_count(), 0);
        assert_eq!(rtgs.participant("BANKB").unwrap().balance, 1250);

        // Window closure blocks new submissions
        rtgs.set_window("central_bank", false).unwrap();
        assert!(matches!(
            rtgs.submit("BANKB", "BANKA", 50, PaymentPriority::Normal, 30),
            Err(EnterpriseError::WindowClosed(_))
        ));
    }
}
