//! Apply the security declarations in the same transaction as Blueprint installation.

use alloc::{collections::BTreeSet, string::String, vec::Vec};
use cerulea_blueprint::{permissions::Capability, Blueprint};
use codec::Encode;
use core::marker::PhantomData;
use frame_support::{weights::Weight, BoundedVec};
use pallet_cerulea_identity::WeightInfo as _;
use pallet_cerulea_permission::{CapabilityKey, GrantPayload};
use pallet_cerulea_permission::WeightInfo as _;
use pallet_cerulea_schema::primitives::{BoundedName, DeploymentId};
use sp_runtime::{DispatchError, DispatchResult};

/// Install the identity and permission parts of a Blueprint atomically.
pub trait BlueprintSetup<AccountId> {
    /// Weight of the additional identity and permission writes.
    fn weight(encoded: &[u8]) -> Weight;
    /// Apply exactly the declarations in the validated Blueprint.
    fn install(deployment: &DeploymentId, installer: &AccountId, blueprint: &Blueprint) -> DispatchResult;
}

/// The runtime implementation of Blueprint security setup.
pub struct OnChainSetup<T>(PhantomData<T>);

fn bounded_name(value: &str) -> Result<BoundedName, DispatchError> {
    BoundedVec::try_from(value.as_bytes().to_vec())
        .map_err(|_| DispatchError::Other("Blueprint name exceeds the runtime bound"))
}

impl<T> BlueprintSetup<T::AccountId> for OnChainSetup<T>
where
    T: frame_system::Config + pallet_cerulea_identity::Config + pallet_cerulea_permission::Config,
{
    fn weight(encoded: &[u8]) -> Weight {
        let Ok(blueprint) = Blueprint::decode_bounded(encoded) else {
            return Weight::zero();
        };
        let units = u64::try_from(blueprint.identities.units.len()).unwrap_or(u64::MAX);
        let roles = u64::try_from(blueprint.identities.roles.len()).unwrap_or(u64::MAX);
        let grants = u64::try_from(blueprint.permissions.entries.len()).unwrap_or(u64::MAX);
        <T as pallet_cerulea_identity::Config>::WeightInfo::create_unit()
            .saturating_mul(units)
            .saturating_add(<T as pallet_cerulea_identity::Config>::WeightInfo::define_role().saturating_mul(roles))
            .saturating_add(<T as pallet_cerulea_permission::Config>::WeightInfo::grant().saturating_mul(grants))
    }

    fn install(deployment: &DeploymentId, installer: &T::AccountId, blueprint: &Blueprint) -> DispatchResult {
        let mut created = BTreeSet::<String>::new();
        let mut pending: Vec<_> = blueprint.identities.units.iter().collect();
        while !pending.is_empty() {
            let position = pending.iter().position(|unit| {
                unit.parent.as_ref().map_or(true, |parent| created.contains(parent.as_str()))
            }).ok_or(DispatchError::Other("Blueprint unit parent is missing or cyclic"))?;
            let unit = pending.remove(position);
            pallet_cerulea_identity::Pallet::<T>::create_unit(
                frame_system::RawOrigin::Signed(installer.clone()).into(),
                *deployment,
                bounded_name(unit.id.as_str())?,
                unit.parent.as_ref().map(|parent| bounded_name(parent.as_str())).transpose()?,
                BoundedVec::try_from(unit.title.as_bytes().to_vec())
                    .map_err(|_| DispatchError::Other("Blueprint unit title exceeds the runtime bound"))?,
                BoundedVec::try_from(unit.summary.as_bytes().to_vec())
                    .map_err(|_| DispatchError::Other("Blueprint unit summary exceeds the runtime bound"))?,
            )?;
            created.insert(unit.id.as_str().into());
        }

        for role in &blueprint.identities.roles {
            let requires = role.requires.iter()
                .map(|credential| bounded_name(credential.as_str()))
                .collect::<Result<Vec<_>, _>>()?;
            pallet_cerulea_identity::Pallet::<T>::define_role(
                frame_system::RawOrigin::Signed(installer.clone()).into(),
                *deployment,
                bounded_name(role.id.as_str())?,
                role.unit.as_ref().map(|unit| bounded_name(unit.as_str())).transpose()?,
                BoundedVec::try_from(requires)
                    .map_err(|_| DispatchError::Other("Blueprint role has too many credential requirements"))?,
                BoundedVec::try_from(role.title.as_bytes().to_vec())
                    .map_err(|_| DispatchError::Other("Blueprint role title exceeds the runtime bound"))?,
            )?;
        }

        for entry in &blueprint.permissions.entries {
            let capability = match &entry.capability {
                Capability::Read => CapabilityKey::Read,
                Capability::Insert => CapabilityKey::Insert,
                Capability::Update => CapabilityKey::Update,
                Capability::Delete => CapabilityKey::Delete,
                Capability::Invoke(action) => CapabilityKey::Invoke(bounded_name(action.as_str())?),
            };
            let payload = GrantPayload {
                fields: entry.fields.clone(),
                rows: match &entry.rows {
                    cerulea_blueprint::permissions::RowQualification::EveryRow => None,
                    cerulea_blueprint::permissions::RowQualification::Where(expr) => Some(expr.clone()),
                },
                purposes: entry.purposes.clone(),
            };
            pallet_cerulea_permission::Pallet::<T>::grant(
                frame_system::RawOrigin::Signed(installer.clone()).into(),
                *deployment,
                bounded_name(entry.role.as_str())?,
                bounded_name(entry.collection.as_str())?,
                capability,
                BoundedVec::try_from(payload.encode())
                    .map_err(|_| DispatchError::Other("Blueprint grant exceeds the runtime bound"))?,
            )?;
        }
        Ok(())
    }
}
