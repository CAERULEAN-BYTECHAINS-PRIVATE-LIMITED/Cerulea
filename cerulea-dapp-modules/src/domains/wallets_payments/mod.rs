pub mod handlers;
#[cfg(test)]
mod tests;

pub mod gasless_relayer;
pub mod fiat_onramp;
pub mod fiat_offramp;
pub mod invoices_billing;
pub mod discounts_coupons;
pub mod upi_payments;
pub mod upi_payments_ext;
pub mod payments_router;
pub mod payouts;
pub mod aa_session_keys;
pub mod auction_engine;
pub mod donations_splits;
pub mod escrow_reviews;
pub mod marketplace;
pub mod subscriptions;
pub mod tipping_micropayments;

use crate::types::DappModuleSpec;

pub const MODULES: &[DappModuleSpec] = &[
    gasless_relayer::SPEC,
    fiat_onramp::SPEC,
    fiat_offramp::SPEC,
    invoices_billing::SPEC,
    discounts_coupons::SPEC,
    upi_payments::SPEC,
    upi_payments_ext::SPEC,
    payments_router::SPEC,
    payouts::SPEC,
    aa_session_keys::SPEC,
    auction_engine::SPEC,
    donations_splits::SPEC,
    escrow_reviews::SPEC,
    marketplace::SPEC,
    subscriptions::SPEC,
    tipping_micropayments::SPEC,
];
