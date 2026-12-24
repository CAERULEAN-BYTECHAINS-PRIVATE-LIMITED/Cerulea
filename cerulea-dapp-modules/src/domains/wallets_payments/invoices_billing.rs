use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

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
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by invoices-billing.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

use crate::types::ModuleError;
use crate::validator::{require_non_empty, require_positive_u128};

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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::WalletsPayments);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn computes_invoice_tax_and_marks_paid_once() {
        let mut inv = create_invoice("inv_1", 1_000, 1_800).unwrap();
        assert_eq!(inv.total, 1_180);
        mark_paid(&mut inv).unwrap();
        assert!(mark_paid(&mut inv).is_err());
    }
}
