use crate::types::ModuleError;
use crate::validator::require_non_empty;

/// Validates outbound adapter endpoint declarations before runtime dispatch.
pub fn validate_adapter_endpoint(provider_id: &str, endpoint: &str) -> Result<(), ModuleError> {
    require_non_empty(provider_id, "provider_id")?;
    if !endpoint.starts_with("https://") {
        return Err(ModuleError::InvalidInput(
            "Adapter endpoint must use https://".into(),
        ));
    }
    Ok(())
}
