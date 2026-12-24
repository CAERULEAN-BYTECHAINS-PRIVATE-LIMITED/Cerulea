use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "nft-rentals-delegation",
    title: "NFT Rentals and Delegation",
    raw_category: "nft-and-media",
    domain: DappDomain::NftMedia,
    division: None,
    blurb: "Time-limited access without transferring ownership.",
    depends_on: &["erc721"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by nft-rentals-delegation.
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
use crate::validator::require_non_empty;

/// Time-limited NFT rental/delegation registry (ERC-4907 style) without transferring ownership.
#[derive(Debug, Default)]
pub struct NftRentalRegistry {
    users: BTreeMap<String, (String, u64)>,
}

impl NftRentalRegistry {
    pub fn set_user(&mut self, token_id: &str, user: &str, expires_at: u64) -> Result<(), ModuleError> {
        require_non_empty(token_id, "token_id")?;
        require_non_empty(user, "user")?;
        self.users.insert(token_id.to_string(), (user.to_string(), expires_at));
        Ok(())
    }

    pub fn user_of(&self, token_id: &str, now: u64) -> Option<&str> {
        self.users.get(token_id).and_then(|(u, exp)| if now <= *exp { Some(u.as_str()) } else { None })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::NftMedia);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn expires_nft_rental_automatically() {
        let mut r = NftRentalRegistry::default();
        r.set_user("nft_1", "renter", 100).unwrap();
        assert_eq!(r.user_of("nft_1", 50), Some("renter"));
        assert_eq!(r.user_of("nft_1", 101), None);
    }
}
