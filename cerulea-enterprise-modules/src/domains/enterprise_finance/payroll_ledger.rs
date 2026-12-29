use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "payroll-ledger",
    title: "Payroll Ledger",
    raw_category: "Enterprise Finance",
    domain: "enterprise_finance",
    division: Some("enterprise"),
    blurb: "Payroll cycles, benefits accruals, and payouts.",
    depends_on: &["stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Payroll Ledger"];
pub const ACTIONS: &[&str] = &["fund_treasury", "upsert_employee", "deactivate_employee", "draft_cycle", "approve_cycle", "execute_cycle", "treasury_balance", "employee"];

pub const PAYROLL_CYCLE_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "cycle_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "period_label", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "status", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "total_gross", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "total_tax", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: true },
    FieldSchema { name: "total_net", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "created_at", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "approved_by", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "executed_at", field_type: "string", storage: FieldStorage::OnChain, required: false, unique: false, private: false },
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
pub enum PayrollStatus {
    Draft,
    Approved,
    Executed,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EmployeeRecord {
    pub employee_id: String,
    pub department: String,
    pub gross_salary_per_cycle: u128,
    pub tax_withholding_bps: u16,
    pub benefit_accrual_per_cycle: u128,
    pub accrued_benefits: u128,
    pub active: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Payslip {
    pub employee_id: String,
    pub gross: u128,
    pub tax_withheld: u128,
    pub net_payout: u128,
    pub benefit_accrued: u128,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PayrollCycle {
    pub cycle_id: String,
    pub period_label: String,
    pub status: PayrollStatus,
    pub total_gross: u128,
    pub total_tax: u128,
    pub total_net: u128,
    pub payslips: Vec<Payslip>,
    pub created_at: u64,
    pub approved_by: Option<String>,
    pub executed_at: Option<u64>,
}

/// Enterprise payroll engine with employee roster, tax withholding in bps,
/// benefit accruals, maker-checker approval, and treasury payout tracking.
pub struct PayrollLedgerEngine {
    admin: String,
    approver: String,
    treasury_balance: u128,
    employees: BTreeMap<String, EmployeeRecord>,
    cycles: BTreeMap<String, PayrollCycle>,
    next_cycle_seq: u64,
}

impl PayrollLedgerEngine {
    pub fn new(admin: &str, approver: &str, initial_treasury: u128) -> Result<Self, EnterpriseError> {
        if admin.trim().is_empty() || approver.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("admin and approver are required".into()));
        }
        Ok(Self {
            admin: admin.to_string(),
            approver: approver.to_string(),
            treasury_balance: initial_treasury,
            employees: BTreeMap::new(),
            cycles: BTreeMap::new(),
            next_cycle_seq: 1,
        })
    }

    pub fn fund_treasury(&mut self, caller: &str, amount: u128) -> Result<u128, EnterpriseError> {
        if caller != self.admin && caller != self.approver {
            return Err(EnterpriseError::Unauthorized("caller cannot fund treasury".into()));
        }
        if amount == 0 {
            return Err(EnterpriseError::InvalidInput("amount must be positive".into()));
        }
        self.treasury_balance = self
            .treasury_balance
            .checked_add(amount)
            .ok_or_else(|| EnterpriseError::Overflow("treasury overflow".into()))?;
        Ok(self.treasury_balance)
    }

    pub fn upsert_employee(
        &mut self,
        caller: &str,
        employee_id: &str,
        department: &str,
        gross_salary_per_cycle: u128,
        tax_withholding_bps: u16,
        benefit_accrual_per_cycle: u128,
    ) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can manage employees".into()));
        }
        if employee_id.trim().is_empty() || department.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("employee_id and department required".into()));
        }
        if tax_withholding_bps > 10_000 {
            return Err(EnterpriseError::InvalidInput("tax_withholding_bps cannot exceed 10000".into()));
        }
        let accrued = self
            .employees
            .get(employee_id)
            .map(|e| e.accrued_benefits)
            .unwrap_or(0);
        self.employees.insert(
            employee_id.to_string(),
            EmployeeRecord {
                employee_id: employee_id.to_string(),
                department: department.to_string(),
                gross_salary_per_cycle,
                tax_withholding_bps,
                benefit_accrual_per_cycle,
                accrued_benefits: accrued,
                active: true,
            },
        );
        Ok(())
    }

    pub fn deactivate_employee(&mut self, caller: &str, employee_id: &str) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can deactivate employees".into()));
        }
        let emp = self
            .employees
            .get_mut(employee_id)
            .ok_or_else(|| EnterpriseError::NotFound(employee_id.into()))?;
        emp.active = false;
        Ok(())
    }

    pub fn draft_cycle(
        &mut self,
        caller: &str,
        period_label: &str,
        now: u64,
    ) -> Result<PayrollCycle, EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can draft payroll cycles".into()));
        }
        if period_label.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("period_label is required".into()));
        }
        if self.cycles.values().any(|c| c.period_label == period_label) {
            return Err(EnterpriseError::AlreadyExists(format!(
                "payroll period {period_label} already exists"
            )));
        }

        let mut payslips = Vec::new();
        let mut total_gross: u128 = 0;
        let mut total_tax: u128 = 0;
        let mut total_net: u128 = 0;
        for emp in self.employees.values().filter(|e| e.active) {
            let tax = emp.gross_salary_per_cycle.saturating_mul(emp.tax_withholding_bps as u128) / 10_000;
            let net = emp.gross_salary_per_cycle.saturating_sub(tax);
            total_gross = total_gross.saturating_add(emp.gross_salary_per_cycle);
            total_tax = total_tax.saturating_add(tax);
            total_net = total_net.saturating_add(net);
            payslips.push(Payslip {
                employee_id: emp.employee_id.clone(),
                gross: emp.gross_salary_per_cycle,
                tax_withheld: tax,
                net_payout: net,
                benefit_accrued: emp.benefit_accrual_per_cycle,
            });
        }
        if payslips.is_empty() {
            return Err(EnterpriseError::InvalidInput("no active employees for payroll".into()));
        }

        let cycle_id = format!("pay_{:06}", self.next_cycle_seq);
        self.next_cycle_seq += 1;
        let cycle = PayrollCycle {
            cycle_id: cycle_id.clone(),
            period_label: period_label.to_string(),
            status: PayrollStatus::Draft,
            total_gross,
            total_tax,
            total_net,
            payslips,
            created_at: now,
            approved_by: None,
            executed_at: None,
        };
        self.cycles.insert(cycle_id, cycle.clone());
        Ok(cycle)
    }

    pub fn approve_cycle(&mut self, caller: &str, cycle_id: &str) -> Result<(), EnterpriseError> {
        if caller != self.approver {
            return Err(EnterpriseError::Unauthorized("only designated approver can approve".into()));
        }
        let cycle = self
            .cycles
            .get_mut(cycle_id)
            .ok_or_else(|| EnterpriseError::NotFound(cycle_id.into()))?;
        if cycle.status != PayrollStatus::Draft {
            return Err(EnterpriseError::Restricted("only draft cycle can be approved".into()));
        }
        cycle.status = PayrollStatus::Approved;
        cycle.approved_by = Some(caller.to_string());
        Ok(())
    }

    pub fn execute_cycle(&mut self, caller: &str, cycle_id: &str, now: u64) -> Result<PayrollCycle, EnterpriseError> {
        if caller != self.admin && caller != self.approver {
            return Err(EnterpriseError::Unauthorized("caller cannot execute payroll".into()));
        }
        let total_gross = {
            let cycle = self
                .cycles
                .get(cycle_id)
                .ok_or_else(|| EnterpriseError::NotFound(cycle_id.into()))?;
            if cycle.status != PayrollStatus::Approved {
                return Err(EnterpriseError::Restricted("payroll cycle must be approved first".into()));
            }
            cycle.total_gross
        };
        if self.treasury_balance < total_gross {
            return Err(EnterpriseError::InsufficientFunds {
                available: self.treasury_balance as i128,
                required: total_gross as i128,
            });
        }
        self.treasury_balance -= total_gross;

        let cycle = self.cycles.get_mut(cycle_id).unwrap();
        for slip in &cycle.payslips {
            if let Some(emp) = self.employees.get_mut(&slip.employee_id) {
                emp.accrued_benefits = emp.accrued_benefits.saturating_add(slip.benefit_accrued);
            }
        }
        cycle.status = PayrollStatus::Executed;
        cycle.executed_at = Some(now);
        Ok(cycle.clone())
    }

    pub fn treasury_balance(&self) -> u128 {
        self.treasury_balance
    }

    pub fn employee(&self, employee_id: &str) -> Option<&EmployeeRecord> {
        self.employees.get(employee_id)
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
    fn runs_maker_checker_payroll_cycle_with_withholding_and_benefits() {
        let mut ledger = PayrollLedgerEngine::new("hr_admin", "cfo", 20_000).unwrap();
        ledger.upsert_employee("hr_admin", "emp_1", "eng", 10_000, 2_000, 500).unwrap();
        ledger.upsert_employee("hr_admin", "emp_2", "ops", 5_000, 1_000, 250).unwrap();

        let draft = ledger.draft_cycle("hr_admin", "2026-12", 100).unwrap();
        assert_eq!(draft.total_gross, 15_000);
        assert_eq!(draft.total_tax, 2_500);
        assert_eq!(draft.total_net, 12_500);

        // Cannot execute before approval
        assert!(matches!(
            ledger.execute_cycle("hr_admin", &draft.cycle_id, 110),
            Err(EnterpriseError::Restricted(_))
        ));
        // Admin cannot self-approve
        assert!(matches!(
            ledger.approve_cycle("hr_admin", &draft.cycle_id),
            Err(EnterpriseError::Unauthorized(_))
        ));

        ledger.approve_cycle("cfo", &draft.cycle_id).unwrap();
        let done = ledger.execute_cycle("hr_admin", &draft.cycle_id, 120).unwrap();
        assert_eq!(done.status, PayrollStatus::Executed);
        assert_eq!(ledger.treasury_balance(), 5_000);
        assert_eq!(ledger.employee("emp_1").unwrap().accrued_benefits, 500);
        assert_eq!(ledger.employee("emp_2").unwrap().accrued_benefits, 250);

        // Duplicate period rejected
        assert!(matches!(
            ledger.draft_cycle("hr_admin", "2026-12", 130),
            Err(EnterpriseError::AlreadyExists(_))
        ));
    }
}
