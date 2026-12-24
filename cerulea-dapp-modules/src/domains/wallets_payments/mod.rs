pub mod handlers;
#[cfg(test)]
mod tests;

pub mod gasless_relayer;
pub mod fiat_onramp;
pub mod fiat_offramp;
pub mod invoices_billing;
pub mod discounts_coupons;
pub mod upi_payments;
pub mod payments_router;
pub mod payouts;
pub mod aa_session_keys;

use crate::types::DappModuleSpec;

pub const MODULES: &[DappModuleSpec] = &[
    gasless_relayer::SPEC,
    fiat_onramp::SPEC,
    fiat_offramp::SPEC,
    invoices_billing::SPEC,
    discounts_coupons::SPEC,
    upi_payments::SPEC,
    payments_router::SPEC,
    payouts::SPEC,
    aa_session_keys::SPEC,
];
