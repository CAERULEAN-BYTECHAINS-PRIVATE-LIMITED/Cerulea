use crate::types::ModuleError;

/// Calculates EIP-2981 royalty payout in basis points (0..=10_000).
pub fn calculate_royalty(sale_price: u128, royalty_bps: u16) -> Result<u128, ModuleError> {
    if royalty_bps > 10_000 {
        return Err(ModuleError::InvalidInput("Royalty bps must be 0..=10000".into()));
    }
    Ok(sale_price.saturating_mul(u128::from(royalty_bps)) / 10_000)
}
