use crate::types::ModuleError;
use crate::validator::require_positive_u128;

/// Constant-product AMM swap output quote with fee in basis points.
pub fn constant_product_quote(
    reserve_in: u128,
    reserve_out: u128,
    amount_in: u128,
    fee_bps: u16,
) -> Result<u128, ModuleError> {
    require_positive_u128(reserve_in, "reserve_in")?;
    require_positive_u128(reserve_out, "reserve_out")?;
    require_positive_u128(amount_in, "amount_in")?;
    if fee_bps >= 10_000 {
        return Err(ModuleError::InvalidInput("fee_bps must be < 10000".into()));
    }
    let amount_in_with_fee = amount_in.saturating_mul(10_000 - u128::from(fee_bps));
    let numerator = amount_in_with_fee.saturating_mul(reserve_out);
    let denominator = reserve_in
        .saturating_mul(10_000)
        .saturating_add(amount_in_with_fee);
    Ok(numerator / denominator)
}
