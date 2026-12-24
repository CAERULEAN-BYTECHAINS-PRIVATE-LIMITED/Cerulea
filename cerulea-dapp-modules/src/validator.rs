use std::collections::BTreeMap;

use crate::types::{DappModuleSpec, ModuleError};

pub const ZERO_ADDRESS: &str = "0x0000000000000000000000000000000000000000";

/// Validates that required fields are non-empty and values satisfy basic constraints.
pub fn validate_module_params(
    spec: &DappModuleSpec,
    params: &BTreeMap<String, String>,
    required_keys: &[&str],
) -> Result<(), Vec<String>> {
    let mut issues = Vec::new();
    for key in required_keys {
        match params.get(*key) {
            Some(v) if !v.trim().is_empty() => {}
            _ => issues.push(format!(
                "Module '{}' requires non-empty parameter '{}'.",
                spec.id, key
            )),
        }
    }
    if issues.is_empty() {
        Ok(())
    } else {
        Err(issues)
    }
}

/// Validates a positive unsigned integer amount.
pub fn require_positive_u128(amount: u128, label: &str) -> Result<(), ModuleError> {
    if amount == 0 {
        return Err(ModuleError::InvalidInput(format!(
            "{label} must be greater than zero."
        )));
    }
    Ok(())
}

/// Validates a non-empty string identifier.
pub fn require_non_empty(value: &str, label: &str) -> Result<(), ModuleError> {
    if value.trim().is_empty() {
        return Err(ModuleError::InvalidInput(format!(
            "{label} must not be empty."
        )));
    }
    Ok(())
}

/// Validates an address is non-empty and not the zero address.
pub fn validate_address_non_zero(address: &str, label: &str) -> Result<(), ModuleError> {
    require_non_empty(address, label)?;
    if address.trim().eq_ignore_ascii_case(ZERO_ADDRESS) {
        return Err(ModuleError::InvalidInput(format!(
            "{label} cannot be the zero address."
        )));
    }
    Ok(())
}

/// Validates a basis-point percentage in `0..=10_000`.
pub fn validate_bps(bps: u16, label: &str) -> Result<(), ModuleError> {
    if bps > 10_000 {
        return Err(ModuleError::InvalidInput(format!(
            "{label} must be between 0 and 10000 basis points."
        )));
    }
    Ok(())
}

/// Validates an HTTPS URL prefix.
pub fn validate_https_url(url: &str, label: &str) -> Result<(), ModuleError> {
    let trimmed = url.trim();
    if !trimmed.starts_with("https://") || trimmed.len() <= 8 {
        return Err(ModuleError::InvalidInput(format!(
            "{label} must be a valid https:// URL."
        )));
    }
    Ok(())
}

/// Validates basic email structure (`local@domain.tld`).
pub fn validate_email_format(email: &str) -> Result<(), ModuleError> {
    let trimmed = email.trim();
    let Some((local, domain)) = trimmed.split_once('@') else {
        return Err(ModuleError::InvalidInput("Email must contain '@'.".into()));
    };
    if local.is_empty() || domain.is_empty() || !domain.contains('.') {
        return Err(ModuleError::InvalidInput("Invalid email address format.".into()));
    }
    Ok(())
}
