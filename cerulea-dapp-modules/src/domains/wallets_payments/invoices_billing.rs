use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::{require_non_empty, require_positive_u128};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "invoices-billing",
    title: "Invoices and Billing",
    raw_category: "wallets-payments",
    domain: DappDomain::WalletsPayments,
    division: None,
    blurb: "Invoices, receipts, and tax friendly records.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

pub const ACTIONS: &[&str] = &[
    "issue_invoice",
    "pay_invoice",
    "void_invoice",
    "get_invoice",
    "total_outstanding",
];

/// Builds the Blueprint fragment contributed by invoices-billing.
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
pub struct Invoice {
    pub invoice_id: String,
    pub subtotal: u128,
    pub tax_bps: u16,
    pub total: u128,
    pub paid: bool,
}

pub fn create_invoice(invoice_id: &str, subtotal: u128, tax_bps: u16) -> Result<Invoice, ModuleError> {
    require_non_empty(invoice_id, "invoice_id")?;
    require_positive_u128(subtotal, "subtotal")?;
    let tax = subtotal.saturating_mul(u128::from(tax_bps)) / 10_000;
    Ok(Invoice {
        invoice_id: invoice_id.to_string(),
        subtotal,
        tax_bps,
        total: subtotal.saturating_add(tax),
        paid: false,
    })
}

pub fn mark_paid(inv: &mut Invoice) -> Result<(), ModuleError> {
    if inv.paid {
        return Err(ModuleError::AlreadyExists("Invoice already paid".into()));
    }
    inv.paid = true;
    Ok(())
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ManagedInvoice {
    pub invoice: Invoice,
    pub customer_id: String,
    pub currency: String,
    pub voided: bool,
    pub payment_ref: Option<String>,
    pub issued_at: u64,
    pub paid_at: Option<u64>,
}

/// Stateful invoice ledger with sequential numbering, tax computation, voiding, and receipts.
#[derive(Debug, Default)]
pub struct InvoiceBillingEngine {
    prefix: String,
    next_seq: u64,
    invoices: BTreeMap<String, ManagedInvoice>,
}

impl InvoiceBillingEngine {
    pub fn new(prefix: &str) -> Self {
        Self {
            prefix: if prefix.trim().is_empty() { "INV".into() } else { prefix.trim().to_ascii_uppercase() },
            next_seq: 0,
            invoices: BTreeMap::new(),
        }
    }

    pub fn issue_invoice(
        &mut self,
        customer_id: &str,
        currency: &str,
        subtotal: u128,
        tax_bps: u16,
        now: u64,
    ) -> Result<ManagedInvoice, ModuleError> {
        require_non_empty(customer_id, "customer_id")?;
        require_non_empty(currency, "currency")?;
        self.next_seq += 1;
        let id = format!("{}-{:05}", self.prefix, self.next_seq);
        let invoice = create_invoice(&id, subtotal, tax_bps)?;
        let managed = ManagedInvoice {
            invoice,
            customer_id: customer_id.to_string(),
            currency: currency.to_ascii_uppercase(),
            voided: false,
            payment_ref: None,
            issued_at: now,
            paid_at: None,
        };
        self.invoices.insert(id, managed.clone());
        Ok(managed)
    }

    pub fn pay_invoice(&mut self, invoice_id: &str, payment_ref: &str, now: u64) -> Result<(), ModuleError> {
        require_non_empty(payment_ref, "payment_ref")?;
        let item = self
            .invoices
            .get_mut(invoice_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Invoice '{invoice_id}' not found.")))?;
        if item.voided {
            return Err(ModuleError::InvalidInput("Cannot pay a voided invoice.".into()));
        }
        mark_paid(&mut item.invoice)?;
        item.payment_ref = Some(payment_ref.to_string());
        item.paid_at = Some(now);
        Ok(())
    }

    pub fn void_invoice(&mut self, invoice_id: &str) -> Result<(), ModuleError> {
        let item = self
            .invoices
            .get_mut(invoice_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Invoice '{invoice_id}' not found.")))?;
        if item.invoice.paid {
            return Err(ModuleError::InvalidInput("Cannot void a paid invoice.".into()));
        }
        item.voided = true;
        Ok(())
    }

    pub fn get_invoice(&self, invoice_id: &str) -> Option<&ManagedInvoice> {
        self.invoices.get(invoice_id)
    }

    pub fn total_outstanding(&self, customer_id: &str) -> u128 {
        self.invoices
            .values()
            .filter(|i| i.customer_id == customer_id && !i.invoice.paid && !i.voided)
            .map(|i| i.invoice.total)
            .fold(0u128, u128::saturating_add)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::WalletsPayments);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
        assert!(!frag.action_names.is_empty());
    }

    #[test]
    fn computes_invoice_tax_and_marks_paid_once() {
        let mut inv = create_invoice("inv_1", 1_000, 1_800).unwrap();
        assert_eq!(inv.total, 1_180);
        mark_paid(&mut inv).unwrap();
        assert!(mark_paid(&mut inv).is_err());
    }

    #[test]
    fn engine_issues_pays_voids_and_sums_outstanding() {
        let mut engine = InvoiceBillingEngine::new("cer");
        let a = engine.issue_invoice("cust-1", "usd", 1_000, 1_800, 10).unwrap();
        let b = engine.issue_invoice("cust-1", "usd", 500, 0, 11).unwrap();
        assert_eq!(engine.total_outstanding("cust-1"), 1_680);
        engine.pay_invoice(&a.invoice.invoice_id, "pay-1", 12).unwrap();
        assert!(engine.void_invoice(&a.invoice.invoice_id).is_err());
        engine.void_invoice(&b.invoice.invoice_id).unwrap();
        assert_eq!(engine.total_outstanding("cust-1"), 0);
    }
}
