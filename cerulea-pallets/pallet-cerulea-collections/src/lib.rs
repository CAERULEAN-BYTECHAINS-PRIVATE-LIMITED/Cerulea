//! The Cerulea collections module.
//!
//! A collection declares how the Blockchain holds its records. Four
//! privacy classes cover the range.
//!
//! 1. **Open.** The record sits on the Blockchain in plain form. Every
//!    caller the permission module admits reads it.
//! 2. **Hash only.** The Blockchain holds a commitment while the payload
//!    lives elsewhere. A holder proves a payload by presenting it against
//!    the commitment.
//! 3. **Encrypted.** The Blockchain holds the record sealed under the
//!    content key of the collection. The content key reaches a role holder
//!    wrapped under the role key.
//! 4. **External.** The Blockchain holds a commitment and the payload
//!    lives in a declared external store.
//!
//! A class change rewrites every record of the collection into the new
//! form and rotates the key. The change runs in pages, so a collection of
//! any size moves inside the block weight the runtime allows. The class
//! takes effect when the last page lands.

#![cfg_attr(not(feature = "std"), no_std)]

extern crate alloc;

pub mod keys;
pub mod weights;

/// Authority allowed to change privacy classes and distribute collection keys.
pub trait PrivacyManager<AccountId> {
    fn may_manage(deployment: &pallet_cerulea_schema::primitives::DeploymentId, account: &AccountId) -> bool;
}

impl<AccountId> PrivacyManager<AccountId> for () {
    fn may_manage(_deployment: &pallet_cerulea_schema::primitives::DeploymentId, _account: &AccountId) -> bool { true }
}

/// Checks client-sealed field setup against the installed Blueprint declaration.
pub trait FieldEncryptionPolicy {
    fn permits(deployment: &DeploymentId, collection: &CollectionId, field: &BoundedName, holders: &[BoundedName]) -> bool;
    fn permits_holder(deployment: &DeploymentId, collection: &CollectionId, field: &BoundedName, holder: &BoundedName) -> bool;
    fn declared(_deployment: &DeploymentId, _collection: &CollectionId, _field: &BoundedName) -> bool { false }
    fn collection_declared(_deployment: &DeploymentId, _collection: &CollectionId) -> bool { false }
}

impl FieldEncryptionPolicy for () {
    fn permits(_deployment: &DeploymentId, _collection: &CollectionId, _field: &BoundedName, _holders: &[BoundedName]) -> bool { false }
    fn permits_holder(_deployment: &DeploymentId, _collection: &CollectionId, _field: &BoundedName, _holder: &BoundedName) -> bool { false }
}

#[cfg(feature = "runtime-benchmarks")]
mod benchmarking;

#[cfg(test)]
mod mock;
#[cfg(test)]
mod privacy_tests;
#[cfg(test)]
mod tests;

pub use pallet::*;
pub use weights::WeightInfo;

/// Version byte, twelve-byte nonce and sixteen-byte AES-GCM authentication tag.
pub const SECURE_FIELD_MIN_BYTES: usize = 29;

use alloc::{vec, vec::Vec};
use cerulea_blueprint::{collections::PrivacyClass, types::{CollectionId, FieldName, TypeDef}};
use codec::{Decode, DecodeWithMemTracking, Encode, MaxEncodedLen};
use frame_support::pallet_prelude::*;
use frame_system::pallet_prelude::*;
use pallet_cerulea_schema::{
    primitives::{name_of, BoundedName, CollectionKey, DeploymentId, RecordKey},
    registry::SchemaRegistry,
};
use pallet_cerulea_state::RecordStore;

/// A ciphertext written alongside a typed record in the same action transaction.
#[derive(Clone, Debug, PartialEq, Eq, Encode, Decode, DecodeWithMemTracking, TypeInfo)]
pub struct SealedFieldWrite {
    pub collection: CollectionId,
    pub field: FieldName,
    pub key: RecordKey,
    pub epoch: u32,
    pub sealed: Vec<u8>,
}

/// The action interpreter's access to opaque private-field values.
pub trait SecureFieldStore {
    fn exists(deployment: &DeploymentId, collection: &CollectionId, field: &FieldName, key: &RecordKey) -> bool;
    fn rotation_pending(deployment: &DeploymentId, collection: &CollectionId, field: &FieldName) -> bool;
    fn store(deployment: &DeploymentId, write: &SealedFieldWrite) -> DispatchResult;
    fn remove(deployment: &DeploymentId, collection: &CollectionId, field: &FieldName, key: &RecordKey) -> DispatchResult;
    /// Report whether `field` on `collection` is configured as encrypted (via Blueprint policy or `set_field_class`).
    fn is_field_encrypted(_deployment: &DeploymentId, _collection: &CollectionId, _field: &FieldName) -> bool {
        false
    }
}

impl SecureFieldStore for () {
    fn exists(_deployment: &DeploymentId, _collection: &CollectionId, _field: &FieldName, _key: &RecordKey) -> bool { false }
    fn rotation_pending(_deployment: &DeploymentId, _collection: &CollectionId, _field: &FieldName) -> bool { false }
    fn store(_deployment: &DeploymentId, _write: &SealedFieldWrite) -> DispatchResult {
        Err(sp_runtime::DispatchError::Other("No secure field store configured"))
    }
    fn remove(_deployment: &DeploymentId, _collection: &CollectionId, _field: &FieldName, _key: &RecordKey) -> DispatchResult { Ok(()) }
}

/// The privacy class of one collection, as the Blockchain stores it.
#[derive(
    Clone,
    Copy,
    Debug,
    PartialEq,
    Eq,
    PartialOrd,
    Ord,
    Encode,
    Decode,
    DecodeWithMemTracking,
    TypeInfo,
    MaxEncodedLen,
)]
pub enum PrivacyLevel {
    /// The record sits on the Blockchain in plain form.
    Open,
    /// The Blockchain holds a commitment and the payload lives elsewhere.
    HashOnly,
    /// The Blockchain holds the record sealed under the content key.
    Encrypted,
    /// The Blockchain holds a commitment and the payload lives in a
    /// declared external store.
    External,
}

impl PrivacyLevel {
    /// A short label for the interface layer.
    pub fn label(&self) -> &'static str {
        match self {
            PrivacyLevel::Open => "open",
            PrivacyLevel::HashOnly => "hash only",
            PrivacyLevel::Encrypted => "encrypted",
            PrivacyLevel::External => "external",
        }
    }

    /// Report whether the class keeps the record readable on the
    /// Blockchain.
    pub fn is_plain(&self) -> bool {
        matches!(self, PrivacyLevel::Open)
    }

    /// Report whether the class seals the record under a content key.
    pub fn is_sealed(&self) -> bool {
        matches!(self, PrivacyLevel::Encrypted)
    }

    /// Report whether the class holds a commitment while the payload lives
    /// elsewhere.
    pub fn is_commitment(&self) -> bool {
        matches!(self, PrivacyLevel::HashOnly | PrivacyLevel::External)
    }

    /// The class one Blueprint declaration names.
    pub fn of(declared: &PrivacyClass) -> PrivacyLevel {
        match declared {
            PrivacyClass::Open => PrivacyLevel::Open,
            PrivacyClass::HashOnly => PrivacyLevel::HashOnly,
            PrivacyClass::Encrypted { .. } => PrivacyLevel::Encrypted,
            PrivacyClass::External { .. } => PrivacyLevel::External,
        }
    }
}

/// A class change part way through its pages.
#[derive(
    Clone, Debug, PartialEq, Eq, Encode, Decode, DecodeWithMemTracking, TypeInfo, MaxEncodedLen,
)]
pub struct PendingChange {
    /// The class the collection takes when the last page lands.
    pub target: PrivacyLevel,
    /// The class the collection held when the change started.
    pub from: PrivacyLevel,
    /// The key epoch the change moves to.
    pub epoch: u32,
    /// The last record key the change rewrote.
    pub cursor: Option<RecordKey>,
    /// The number of records the change has rewritten.
    pub rewritten: u32,
}

/// The read a dependant module performs over the privacy classes.
pub trait PrivacyRegistry {
    /// The class one collection carries.
    fn class(deployment: &DeploymentId, collection: &CollectionId) -> PrivacyLevel;

    /// The key epoch one collection sits at.
    fn key_epoch(deployment: &DeploymentId, collection: &CollectionId) -> u32;

    /// The roles that hold the content key of one collection.
    fn key_holders(deployment: &DeploymentId, collection: &CollectionId) -> Vec<BoundedName>;

    /// The commitment one record carries, where the class holds one.
    fn commitment(
        deployment: &DeploymentId,
        collection: &CollectionId,
        key: &RecordKey,
    ) -> Option<[u8; 32]>;

    /// Report whether one payload matches the stored commitment.
    fn verify_commitment(
        deployment: &DeploymentId,
        collection: &CollectionId,
        key: &RecordKey,
        payload: &[u8],
    ) -> bool;

    /// Report whether a class change is part way through its pages.
    fn change_pending(deployment: &DeploymentId, collection: &CollectionId) -> bool;

    /// The privacy class one field carries, falling back to the collection class (`BLP-030`).
    fn field_class(
        deployment: &DeploymentId,
        collection: &CollectionId,
        _field: &BoundedName,
    ) -> PrivacyLevel {
        Self::class(deployment, collection)
    }

    /// The key epoch one field sits at (`BLP-030`).
    fn field_key_epoch(
        deployment: &DeploymentId,
        collection: &CollectionId,
        _field: &BoundedName,
    ) -> u32 {
        Self::key_epoch(deployment, collection)
    }

    /// The roles that hold the content key of one field (`BLP-030`).
    fn field_key_holders(
        deployment: &DeploymentId,
        collection: &CollectionId,
        _field: &BoundedName,
    ) -> Vec<BoundedName> {
        Self::key_holders(deployment, collection)
    }

    /// The commitment one field carries under a commitment class (`BLP-030`).
    fn field_commitment(
        _deployment: &DeploymentId,
        _collection: &CollectionId,
        _field: &BoundedName,
        _key: &RecordKey,
    ) -> Option<[u8; 32]> {
        None
    }

    /// Report whether one field payload matches its stored commitment (`BLP-030`).
    fn verify_field_commitment(
        _deployment: &DeploymentId,
        _collection: &CollectionId,
        _field: &BoundedName,
        _key: &RecordKey,
        _payload: &[u8],
    ) -> bool {
        false
    }
}

#[frame_support::pallet]
pub mod pallet {
    use super::*;

    /// The settings the runtime supplies to the collections module.
    #[pallet::config]
    pub trait Config: frame_system::Config {
        /// The event type of the runtime.
        type RuntimeEvent: From<Event<Self>> + IsType<<Self as frame_system::Config>::RuntimeEvent>;

        /// The weight figures of the calls.
        type WeightInfo: WeightInfo;

        /// The registry that holds the collection definitions.
        type Schema: SchemaRegistry;

        /// The store that holds the records.
        type Records: RecordStore<AccountId = Self::AccountId>;

        /// The deployment authority for privacy and key changes.
        type Manager: PrivacyManager<Self::AccountId>;

        /// The installed Blueprint policy for fields encrypted by their clients.
        type FieldPolicy: FieldEncryptionPolicy;

        /// The largest number of records one class change page rewrites.
        #[pallet::constant]
        type MaxRecordsPerPage: Get<u32>;

        /// The largest number of roles that hold the content key of one
        /// collection.
        #[pallet::constant]
        type MaxKeyHolders: Get<u32>;

        /// The largest wrapped content key, in bytes.
        #[pallet::constant]
        type MaxWrappedKeyBytes: Get<u32>;

        /// The largest payload one commitment check carries, in bytes.
        #[pallet::constant]
        type MaxPayloadBytes: Get<u32>;

        /// The number of key epochs the Blockchain keeps behind the live
        /// one.
        ///
        /// A rotation leaves the earlier wrapped keys in place for this
        /// many epochs, so a holder that reads an export taken before the
        /// rotation still opens it. An older epoch leaves the Blockchain.
        #[pallet::constant]
        type KeyHistoryDepth: Get<u32>;
    }

    #[pallet::pallet]
    pub struct Pallet<T>(_);

    /// The privacy class every collection carries.
    #[pallet::storage]
    pub type Classes<T: Config> =
        StorageMap<_, Blake2_128Concat, CollectionKey, PrivacyLevel, OptionQuery>;

    /// The class change part way through its pages, per collection.
    #[pallet::storage]
    pub type Changes<T: Config> =
        StorageMap<_, Blake2_128Concat, CollectionKey, PendingChange, OptionQuery>;

    /// The key epoch every collection sits at.
    #[pallet::storage]
    pub type KeyEpochs<T: Config> = StorageMap<_, Blake2_128Concat, CollectionKey, u32, ValueQuery>;

    /// The hash of the content key of every key epoch.
    #[pallet::storage]
    pub type ContentKeyHashes<T: Config> = StorageDoubleMap<
        _,
        Blake2_128Concat,
        CollectionKey,
        Twox64Concat,
        u32,
        [u8; 32],
        OptionQuery,
    >;

    /// The roles that hold the content key of every collection.
    #[pallet::storage]
    pub type KeyHolders<T: Config> = StorageMap<
        _,
        Blake2_128Concat,
        CollectionKey,
        BoundedVec<BoundedName, T::MaxKeyHolders>,
        ValueQuery,
    >;

    /// The wrapped content key of every role at every key epoch.
    #[pallet::storage]
    pub type WrappedKeys<T: Config> = StorageNMap<
        _,
        (
            NMapKey<Blake2_128Concat, CollectionKey>,
            NMapKey<Blake2_128Concat, BoundedName>,
            NMapKey<Twox64Concat, u32>,
        ),
        BoundedVec<u8, T::MaxWrappedKeyBytes>,
        OptionQuery,
    >;

    /// The hash of the role key each role registered, per key epoch.
    #[pallet::storage]
    pub type RoleKeyHashes<T: Config> = StorageNMap<
        _,
        (
            NMapKey<Blake2_128Concat, CollectionKey>,
            NMapKey<Blake2_128Concat, BoundedName>,
            NMapKey<Twox64Concat, u32>,
        ),
        [u8; 32],
        OptionQuery,
    >;

    /// The commitment every record of a commitment class carries.
    #[pallet::storage]
    pub type Commitments<T: Config> = StorageDoubleMap<
        _,
        Blake2_128Concat,
        CollectionKey,
        Blake2_128Concat,
        RecordKey,
        [u8; 32],
        OptionQuery,
    >;

    /// Per-field privacy class overrides (`BLP-030`).
    #[pallet::storage]
    pub type FieldClasses<T: Config> = StorageDoubleMap<
        _,
        Blake2_128Concat,
        CollectionKey,
        Blake2_128Concat,
        BoundedName,
        PrivacyLevel,
        OptionQuery,
    >;

    /// The key epoch every field sits at (`BLP-030`).
    #[pallet::storage]
    pub type FieldKeyEpochs<T: Config> = StorageDoubleMap<
        _,
        Blake2_128Concat,
        CollectionKey,
        Blake2_128Concat,
        BoundedName,
        u32,
        ValueQuery,
    >;

    /// The hash of the content key of every field at every key epoch (`BLP-030`).
    #[pallet::storage]
    pub type FieldContentKeyHashes<T: Config> = StorageNMap<
        _,
        (
            NMapKey<Blake2_128Concat, CollectionKey>,
            NMapKey<Blake2_128Concat, BoundedName>,
            NMapKey<Twox64Concat, u32>,
        ),
        [u8; 32],
        OptionQuery,
    >;

    /// The roles that hold the content key of each field (`BLP-030`).
    #[pallet::storage]
    pub type FieldKeyHolders<T: Config> = StorageDoubleMap<
        _,
        Blake2_128Concat,
        CollectionKey,
        Blake2_128Concat,
        BoundedName,
        BoundedVec<BoundedName, T::MaxKeyHolders>,
        ValueQuery,
    >;

    /// The wrapped content key of every role for a field at every key epoch (`BLP-030`).
    #[pallet::storage]
    pub type FieldWrappedKeys<T: Config> = StorageNMap<
        _,
        (
            NMapKey<Blake2_128Concat, CollectionKey>,
            NMapKey<Blake2_128Concat, BoundedName>,
            NMapKey<Blake2_128Concat, BoundedName>,
            NMapKey<Twox64Concat, u32>,
        ),
        BoundedVec<u8, T::MaxWrappedKeyBytes>,
        OptionQuery,
    >;

    /// The hash of the role key registered for a field at each key epoch (`BLP-030`).
    #[pallet::storage]
    pub type FieldRoleKeyHashes<T: Config> = StorageNMap<
        _,
        (
            NMapKey<Blake2_128Concat, CollectionKey>,
            NMapKey<Blake2_128Concat, BoundedName>,
            NMapKey<Blake2_128Concat, BoundedName>,
            NMapKey<Twox64Concat, u32>,
        ),
        [u8; 32],
        OptionQuery,
    >;

    /// Per-field commitments for `HashOnly` or `External` fields (`BLP-030`).
    #[pallet::storage]
    pub type FieldCommitments<T: Config> = StorageNMap<
        _,
        (
            NMapKey<Blake2_128Concat, CollectionKey>,
            NMapKey<Blake2_128Concat, BoundedName>,
            NMapKey<Blake2_128Concat, RecordKey>,
        ),
        [u8; 32],
        OptionQuery,
    >;

    /// Marks fields whose sealed values and key envelopes were supplied off chain.
    #[pallet::storage]
    pub type SecureFieldClasses<T: Config> = StorageDoubleMap<
        _, Blake2_128Concat, CollectionKey, Blake2_128Concat, BoundedName, bool, ValueQuery,
    >;

    /// An opaque sealed field value; the transaction carries ciphertext only.
    #[pallet::storage]
    pub type SealedFieldValues<T: Config> = StorageNMap<
        _, (
            NMapKey<Blake2_128Concat, CollectionKey>,
            NMapKey<Blake2_128Concat, BoundedName>,
            NMapKey<Blake2_128Concat, RecordKey>,
        ),
        (u32, BoundedVec<u8, T::MaxPayloadBytes>),
        OptionQuery,
    >;

    /// The inactive buffer used to stage a complete client-reencrypted epoch.
    #[pallet::storage]
    pub type AlternateSealedFieldValues<T: Config> = StorageNMap<
        _, (
            NMapKey<Blake2_128Concat, CollectionKey>,
            NMapKey<Blake2_128Concat, BoundedName>,
            NMapKey<Blake2_128Concat, RecordKey>,
        ),
        (u32, BoundedVec<u8, T::MaxPayloadBytes>), OptionQuery,
    >;

    /// Which sealed-value buffer is current for each field.
    #[pallet::storage]
    pub type ActiveSealedBuffer<T: Config> = StorageDoubleMap<
        _, Blake2_128Concat, CollectionKey, Blake2_128Concat, BoundedName, bool, ValueQuery,
    >;

    /// Pending secure rotation metadata. Individual values remain in the inactive buffer.
    #[pallet::storage]
    pub type SecureRotationEpoch<T: Config> = StorageDoubleMap<
        _, Blake2_128Concat, CollectionKey, Blake2_128Concat, BoundedName, u32, OptionQuery,
    >;
    #[pallet::storage]
    pub type SecureRotationCommitment<T: Config> = StorageDoubleMap<
        _, Blake2_128Concat, CollectionKey, Blake2_128Concat, BoundedName, [u8; 32], OptionQuery,
    >;
    #[pallet::storage]
    pub type SecureRotationHolders<T: Config> = StorageDoubleMap<
        _, Blake2_128Concat, CollectionKey, Blake2_128Concat, BoundedName,
        BoundedVec<BoundedName, T::MaxKeyHolders>, OptionQuery,
    >;
    #[pallet::storage]
    pub type SecureRotationExpected<T: Config> = StorageDoubleMap<
        _, Blake2_128Concat, CollectionKey, Blake2_128Concat, BoundedName, u32, ValueQuery,
    >;
    #[pallet::storage]
    pub type SecureRotationStaged<T: Config> = StorageDoubleMap<
        _, Blake2_128Concat, CollectionKey, Blake2_128Concat, BoundedName, u32, ValueQuery,
    >;
    #[pallet::storage]
    pub type SecureRotationGeneration<T: Config> = StorageDoubleMap<
        _, Blake2_128Concat, CollectionKey, Blake2_128Concat, BoundedName, u32, ValueQuery,
    >;
    #[pallet::storage]
    pub type SecureRotationStagedGeneration<T: Config> = StorageNMap<
        _, (
            NMapKey<Blake2_128Concat, CollectionKey>,
            NMapKey<Blake2_128Concat, BoundedName>,
            NMapKey<Blake2_128Concat, RecordKey>,
        ), u32, ValueQuery,
    >;

    #[pallet::event]
    #[pallet::generate_deposit(pub(super) fn deposit_event)]
    pub enum Event<T: Config> {
        /// A class change started and rewrote its first page.
        ClassChangeStarted {
            /// The deployment.
            deployment: DeploymentId,
            /// The collection.
            collection: BoundedName,
            /// The class the collection held.
            from: PrivacyLevel,
            /// The class the collection takes.
            to: PrivacyLevel,
        },
        /// A class change rewrote a further page.
        ClassChangeAdvanced {
            /// The deployment.
            deployment: DeploymentId,
            /// The collection.
            collection: BoundedName,
            /// The number of records the change has rewritten.
            rewritten: u32,
        },
        /// A class change rewrote its last page and took effect.
        ClassChanged {
            /// The deployment.
            deployment: DeploymentId,
            /// The collection.
            collection: BoundedName,
            /// The class the collection now carries.
            class: PrivacyLevel,
            /// The key epoch the collection now sits at.
            epoch: u32,
            /// The number of records the change rewrote.
            rewritten: u32,
        },
        /// A role gained the content key of one collection.
        KeyDistributed {
            /// The deployment.
            deployment: DeploymentId,
            /// The collection.
            collection: BoundedName,
            /// The role.
            role: BoundedName,
            /// The key epoch.
            epoch: u32,
        },
        /// A role lost the content key of one collection.
        AccessRevoked {
            /// The deployment.
            deployment: DeploymentId,
            /// The collection.
            collection: BoundedName,
            /// The role.
            role: BoundedName,
            /// The key epoch.
            epoch: u32,
        },
        /// A collection moved to a fresh content key.
        KeyRotated {
            /// The deployment.
            deployment: DeploymentId,
            /// The collection.
            collection: BoundedName,
            /// The key epoch the collection held.
            from_epoch: u32,
            /// The key epoch the collection moves to.
            to_epoch: u32,
        },
        /// A key epoch left the Blockchain.
        EpochRetired {
            /// The deployment.
            deployment: DeploymentId,
            /// The collection.
            collection: BoundedName,
            /// The key epoch that left.
            epoch: u32,
        },
        /// A payload matched the commitment the Blockchain holds.
        CommitmentVerified {
            /// The deployment.
            deployment: DeploymentId,
            /// The collection.
            collection: BoundedName,
            /// The record key.
            key: RecordKey,
        },
        /// A per-field privacy class was set or updated (`BLP-030`).
        FieldClassChanged {
            /// The deployment.
            deployment: DeploymentId,
            /// The collection.
            collection: BoundedName,
            /// The field name.
            field: BoundedName,
            /// The previous field class.
            from: PrivacyLevel,
            /// The new field class.
            to: PrivacyLevel,
            /// The key epoch for the field.
            epoch: u32,
        },
        /// A role gained the content key of one field (`BLP-030`).
        FieldKeyDistributed {
            /// The deployment.
            deployment: DeploymentId,
            /// The collection.
            collection: BoundedName,
            /// The field name.
            field: BoundedName,
            /// The role.
            role: BoundedName,
            /// The key epoch.
            epoch: u32,
        },
        /// A role lost the content key of one field (`BLP-030`).
        FieldAccessRevoked {
            /// The deployment.
            deployment: DeploymentId,
            /// The collection.
            collection: BoundedName,
            /// The field name.
            field: BoundedName,
            /// The role.
            role: BoundedName,
            /// The key epoch.
            epoch: u32,
        },
        /// A field moved to a fresh content key (`BLP-030`).
        FieldKeyRotated {
            /// The deployment.
            deployment: DeploymentId,
            /// The collection.
            collection: BoundedName,
            /// The field name.
            field: BoundedName,
            /// The previous key epoch.
            from_epoch: u32,
            /// The new key epoch.
            to_epoch: u32,
        },
        /// A field payload matched the commitment the Blockchain holds (`BLP-030`).
        FieldCommitmentVerified {
            /// The deployment.
            deployment: DeploymentId,
            /// The collection.
            collection: BoundedName,
            /// The field name.
            field: BoundedName,
            /// The record key.
            key: RecordKey,
        },
        /// A field was configured for client-sealed values without publishing a key.
        SecureFieldConfigured { deployment: DeploymentId, collection: BoundedName, field: BoundedName, epoch: u32 },
        /// The chain accepted one opaque sealed field value.
        SealedFieldStored { deployment: DeploymentId, collection: BoundedName, field: BoundedName, key: RecordKey, epoch: u32 },
        /// A deleted typed record no longer has a private-field ciphertext.
        SealedFieldRemoved { deployment: DeploymentId, collection: BoundedName, field: BoundedName, key: RecordKey },
        /// A full field re-encryption began without publishing either key.
        SecureRotationStarted { deployment: DeploymentId, collection: BoundedName, field: BoundedName, epoch: u32, records: u32 },
        /// One record's ciphertext was staged under the next key epoch.
        SecureRotationValueStaged { deployment: DeploymentId, collection: BoundedName, field: BoundedName, key: RecordKey, epoch: u32 },
        /// The current epoch was restored after abandoning a staged rotation.
        SecureRotationAborted { deployment: DeploymentId, collection: BoundedName, field: BoundedName, epoch: u32 },
    }

    #[pallet::error]
    pub enum Error<T> {
        /// This account cannot change the deployment's privacy or key policy.
        NotManager,
        /// The name runs past 128 bytes. Shorten the collection name or
        /// the role name.
        NameTooLong,
        /// The registry lacks that collection. Register the collection
        /// before setting its class.
        CollectionUnknown,
        /// A class change is already part way through its pages. Advance
        /// the change to its last page before starting another.
        ChangePending,
        /// No class change is part way through its pages. Start the change
        /// before advancing it.
        ChangeAbsent,
        /// The call supplies no content key for a sealed class. Supply the
        /// content key of the collection.
        ContentKeyMissing,
        /// The supplied content key disagrees with the key the Blockchain
        /// holds the hash of. Supply the content key of that key epoch.
        ContentKeyMismatch,
        /// The supplied role key disagrees with the key the role
        /// registered. Supply the role key of that key epoch.
        RoleKeyMismatch,
        /// The record failed to open under the supplied key. Supply the
        /// content key of the key epoch the record was sealed at.
        SealUnreadable,
        /// A commitment class holds no payload on the Blockchain, so the
        /// records cannot return to plain form. Load the payloads again
        /// through an import.
        PayloadAbsent,
        /// The collection names more key holder roles than the runtime
        /// admits. Remove a role, or raise the limit in the runtime.
        HolderLimitReached,
        /// The wrapped key runs past the wrapped key limit. Raise the
        /// limit in the runtime.
        WrappedKeyTooLarge,
        /// The Blockchain holds no commitment under that record key.
        /// Set the collection to a commitment class first.
        CommitmentAbsent,
        /// The payload disagrees with the commitment the Blockchain holds.
        /// Present the payload the commitment was taken over.
        CommitmentMismatch,
        /// The Blockchain holds no record under that key. Insert the
        /// record before sealing it.
        RecordAbsent,
        /// The role holds no wrapped content key at that key epoch. Ask
        /// the steward to distribute the key to the role.
        RoleWithoutKey,
        /// The collection holds its records in plain form, so a key
        /// rotation reaches nothing. Set the class to encrypted first.
        ClassNotSealed,
        /// The rotation names the same key twice. Supply a content key the
        /// collection has yet to hold.
        KeyUnchanged,
        /// The field name is empty. Supply the Blueprint field name.
        FieldNameEmpty,
        /// The field does not exist in the declared record type.
        FieldUnknown,
        /// A secure field cannot be changed through a legacy key-bearing call.
        SecureFieldRequired,
        /// A value was submitted under an old or future field key epoch.
        WrongFieldEpoch,
        /// The submitted encrypted payload is too short to carry an authentication tag.
        SealedPayloadTooShort,
        /// The ciphertext exceeds the chain's per-field payload bound.
        SealedPayloadTooLarge,
        /// Secure field setup requires an empty collection; existing plain records need migration.
        ExistingRecords,
        /// A secure field has already been configured.
        SecureFieldAlreadyConfigured,
        /// The key holder was not declared for this field.
        RoleNotHolder,
        /// The installed Blueprint does not declare this field and its exact key-holder set.
        FieldPolicyMismatch,
        /// A secure rotation is already pending or no rotation exists for this call.
        SecureRotationState,
        /// Not every record has ciphertext staged under the next key.
        SecureRotationIncomplete,
        /// A key envelope is missing for a next-epoch holder.
        SecureRotationEnvelopeMissing,
    }

    #[pallet::call]
    impl<T: Config> Pallet<T> {
        /// Start a privacy class change and rewrite its first page.
        ///
        /// A change to a sealed class supplies the new content key. A
        /// change away from a sealed class supplies the present content
        /// key. A change between two sealed epochs supplies both, which
        /// rotates the key and re-seals every record.
        #[pallet::call_index(0)]
        #[pallet::weight(T::WeightInfo::set_class())]
        pub fn set_class(
            origin: OriginFor<T>,
            deployment: DeploymentId,
            collection: BoundedName,
            class: PrivacyLevel,
            holders: BoundedVec<BoundedName, T::MaxKeyHolders>,
            present_key: Option<[u8; 32]>,
            next_key: Option<[u8; 32]>,
        ) -> DispatchResult {
            Self::ensure_manager(origin, &deployment)?;
            let id = Self::collection_id(&collection)?;
            let slot = CollectionKey::new(deployment, collection.clone());
            ensure!(
                T::Schema::collection(&deployment, &id).is_some(),
                Error::<T>::CollectionUnknown
            );
            ensure!(
                Changes::<T>::get(&slot).is_none(),
                Error::<T>::ChangePending
            );
            ensure!(!T::FieldPolicy::collection_declared(&deployment, &id),
                Error::<T>::FieldPolicyMismatch);
            ensure!(SecureFieldClasses::<T>::iter_prefix(&slot).next().is_none(),
                Error::<T>::FieldPolicyMismatch);

            let from = Self::level(&deployment, &id);
            ensure!(
                !(from.is_commitment() && class.is_plain()),
                Error::<T>::PayloadAbsent
            );
            if class.is_sealed() {
                ensure!(next_key.is_some(), Error::<T>::ContentKeyMissing);
            }
            if from.is_sealed() {
                ensure!(present_key.is_some(), Error::<T>::ContentKeyMissing);
                Self::check_content_key(&slot, KeyEpochs::<T>::get(&slot), present_key)?;
            }

            let epoch = KeyEpochs::<T>::get(&slot).saturating_add(1);
            KeyHolders::<T>::insert(&slot, holders);
            if let Some(held) = next_key {
                ContentKeyHashes::<T>::insert(&slot, epoch, keys::key_commitment(&held));
            }
            Changes::<T>::insert(
                &slot,
                PendingChange {
                    target: class,
                    from,
                    epoch,
                    cursor: None,
                    rewritten: 0,
                },
            );
            Self::deposit_event(Event::ClassChangeStarted {
                deployment,
                collection: collection.clone(),
                from,
                to: class,
            });
            Self::run_page(&deployment, &id, &slot, present_key, next_key)
        }

        /// Rewrite the next page of a class change.
        ///
        /// The class takes effect when the last page lands.
        #[pallet::call_index(1)]
        #[pallet::weight(T::WeightInfo::advance_class_change())]
        pub fn advance_class_change(
            origin: OriginFor<T>,
            deployment: DeploymentId,
            collection: BoundedName,
            present_key: Option<[u8; 32]>,
            next_key: Option<[u8; 32]>,
        ) -> DispatchResult {
            Self::ensure_manager(origin, &deployment)?;
            let id = Self::collection_id(&collection)?;
            ensure!(!T::FieldPolicy::collection_declared(&deployment, &id), Error::<T>::FieldPolicyMismatch);
            let slot = CollectionKey::new(deployment, collection);
            ensure!(Changes::<T>::get(&slot).is_some(), Error::<T>::ChangeAbsent);
            Self::run_page(&deployment, &id, &slot, present_key, next_key)
        }

        /// Give one role the content key of one collection.
        ///
        /// The call supplies the role key and the content key. The
        /// Blockchain keeps the wrapped content key and the hash of each
        /// supplied key, and keeps neither key in plain form.
        #[pallet::call_index(2)]
        #[pallet::weight(T::WeightInfo::distribute_key())]
        pub fn distribute_key(
            origin: OriginFor<T>,
            deployment: DeploymentId,
            collection: BoundedName,
            role: BoundedName,
            role_key: [u8; 32],
            content_key: [u8; 32],
        ) -> DispatchResult {
            Self::ensure_manager(origin, &deployment)?;
            let id = Self::collection_id(&collection)?;
            ensure!(!T::FieldPolicy::collection_declared(&deployment, &id), Error::<T>::FieldPolicyMismatch);
            let slot = CollectionKey::new(deployment, collection.clone());
            let epoch = KeyEpochs::<T>::get(&slot);
            Self::check_content_key(&slot, epoch, Some(content_key))?;
            if let Some(held) = RoleKeyHashes::<T>::get((slot.clone(), role.clone(), epoch)) {
                ensure!(
                    held == keys::key_commitment(&role_key),
                    Error::<T>::RoleKeyMismatch
                );
            }

            let wrapped = keys::wrap(&role_key, &slot, epoch, role.as_slice(), &content_key);
            let bounded: BoundedVec<u8, T::MaxWrappedKeyBytes> =
                BoundedVec::try_from(wrapped).map_err(|_| Error::<T>::WrappedKeyTooLarge)?;
            WrappedKeys::<T>::insert((slot.clone(), role.clone(), epoch), bounded);
            RoleKeyHashes::<T>::insert(
                (slot.clone(), role.clone(), epoch),
                keys::key_commitment(&role_key),
            );
            KeyHolders::<T>::try_mutate(&slot, |held| -> DispatchResult {
                if !held.contains(&role) {
                    held.try_push(role.clone())
                        .map_err(|_| Error::<T>::HolderLimitReached)?;
                }
                Ok(())
            })?;

            Self::deposit_event(Event::KeyDistributed {
                deployment,
                collection,
                role,
                epoch,
            });
            Ok(())
        }

        /// Take the content key of one collection away from one role.
        ///
        /// The wrapped key leaves the Blockchain at once. A rotation gives
        /// the remaining roles a fresh content key, so the revoked role
        /// reads nothing written after the rotation.
        #[pallet::call_index(3)]
        #[pallet::weight(T::WeightInfo::revoke_access())]
        pub fn revoke_access(
            origin: OriginFor<T>,
            deployment: DeploymentId,
            collection: BoundedName,
            role: BoundedName,
        ) -> DispatchResult {
            Self::ensure_manager(origin, &deployment)?;
            let slot = CollectionKey::new(deployment, collection.clone());
            let epoch = KeyEpochs::<T>::get(&slot);
            ensure!(
                WrappedKeys::<T>::contains_key((slot.clone(), role.clone(), epoch)),
                Error::<T>::RoleWithoutKey
            );
            WrappedKeys::<T>::remove((slot.clone(), role.clone(), epoch));
            RoleKeyHashes::<T>::remove((slot.clone(), role.clone(), epoch));
            KeyHolders::<T>::mutate(&slot, |held| {
                held.retain(|present| present != &role);
            });
            Self::deposit_event(Event::AccessRevoked {
                deployment,
                collection,
                role,
                epoch,
            });
            Ok(())
        }

        /// Rotate the content key of one sealed collection.
        ///
        /// The call raises the key epoch, wraps the new content key for
        /// every role the call names, and re-seals every record under the
        /// new key. The rotation runs in pages like a class change, and
        /// the new epoch takes effect when the last page lands.
        ///
        /// A role the call leaves out keeps its wrapped key at the earlier
        /// epoch alone. That role therefore reads nothing the Blockchain
        /// holds after the rotation, which is how a revocation takes
        /// effect against a holder that already saw the earlier key.
        #[pallet::call_index(5)]
        #[pallet::weight(T::WeightInfo::rotate_key())]
        pub fn rotate_key(
            origin: OriginFor<T>,
            deployment: DeploymentId,
            collection: BoundedName,
            present_key: [u8; 32],
            next_key: [u8; 32],
            holders: BoundedVec<(BoundedName, [u8; 32]), T::MaxKeyHolders>,
        ) -> DispatchResult {
            Self::ensure_manager(origin, &deployment)?;
            let id = Self::collection_id(&collection)?;
            ensure!(!T::FieldPolicy::collection_declared(&deployment, &id), Error::<T>::FieldPolicyMismatch);
            let slot = CollectionKey::new(deployment, collection.clone());
            ensure!(
                T::Schema::collection(&deployment, &id).is_some(),
                Error::<T>::CollectionUnknown
            );
            ensure!(
                Changes::<T>::get(&slot).is_none(),
                Error::<T>::ChangePending
            );
            ensure!(
                Self::level(&deployment, &id).is_sealed(),
                Error::<T>::ClassNotSealed
            );
            ensure!(present_key != next_key, Error::<T>::KeyUnchanged);

            let present_epoch = KeyEpochs::<T>::get(&slot);
            Self::check_content_key(&slot, present_epoch, Some(present_key))?;
            let epoch = present_epoch.saturating_add(1);
            ContentKeyHashes::<T>::insert(&slot, epoch, keys::key_commitment(&next_key));

            let mut names: BoundedVec<BoundedName, T::MaxKeyHolders> = BoundedVec::default();
            for (role, role_key) in holders.iter() {
                let wrapped = keys::wrap(role_key, &slot, epoch, role.as_slice(), &next_key);
                let bounded: BoundedVec<u8, T::MaxWrappedKeyBytes> =
                    BoundedVec::try_from(wrapped).map_err(|_| Error::<T>::WrappedKeyTooLarge)?;
                WrappedKeys::<T>::insert((slot.clone(), role.clone(), epoch), bounded);
                RoleKeyHashes::<T>::insert(
                    (slot.clone(), role.clone(), epoch),
                    keys::key_commitment(role_key),
                );
                if !names.contains(role) {
                    names
                        .try_push(role.clone())
                        .map_err(|_| Error::<T>::HolderLimitReached)?;
                }
                Self::deposit_event(Event::KeyDistributed {
                    deployment,
                    collection: collection.clone(),
                    role: role.clone(),
                    epoch,
                });
            }
            KeyHolders::<T>::insert(&slot, names);

            Self::retire_epoch(&slot, epoch);
            Changes::<T>::insert(
                &slot,
                PendingChange {
                    target: PrivacyLevel::Encrypted,
                    from: PrivacyLevel::Encrypted,
                    epoch,
                    cursor: None,
                    rewritten: 0,
                },
            );
            Self::deposit_event(Event::KeyRotated {
                deployment,
                collection: collection.clone(),
                from_epoch: present_epoch,
                to_epoch: epoch,
            });
            Self::run_page(&deployment, &id, &slot, Some(present_key), Some(next_key))
        }

        /// Check one payload against the commitment the Blockchain holds.
        ///
        /// A matching payload writes the check into the Blockchain record,
        /// so an auditor reads when a payload was last presented.
        #[pallet::call_index(4)]
        #[pallet::weight(T::WeightInfo::verify_commitment())]
        pub fn verify_commitment(
            origin: OriginFor<T>,
            deployment: DeploymentId,
            collection: BoundedName,
            key: RecordKey,
            payload: BoundedVec<u8, T::MaxPayloadBytes>,
        ) -> DispatchResult {
            let _ = ensure_signed(origin)?;
            let slot = CollectionKey::new(deployment, collection.clone());
            let held = Commitments::<T>::get(&slot, &key).ok_or(Error::<T>::CommitmentAbsent)?;
            ensure!(
                held == keys::commitment(payload.as_slice()),
                Error::<T>::CommitmentMismatch
            );
            Self::deposit_event(Event::CommitmentVerified {
                deployment,
                collection,
                key,
            });
            Ok(())
        }

        /// Set or update the privacy class for a single field (`BLP-030`).
        ///
        /// A sealed field class supplies the initial content key for that field.
        #[pallet::call_index(6)]
        #[pallet::weight(T::WeightInfo::set_field_class())]
        pub fn set_field_class(
            origin: OriginFor<T>,
            deployment: DeploymentId,
            collection: BoundedName,
            field: BoundedName,
            class: PrivacyLevel,
            holders: BoundedVec<BoundedName, T::MaxKeyHolders>,
            next_key: Option<[u8; 32]>,
        ) -> DispatchResult {
            Self::ensure_manager(origin, &deployment)?;
            ensure!(!field.is_empty(), Error::<T>::FieldNameEmpty);
            let id = Self::collection_id(&collection)?;
            let slot = CollectionKey::new(deployment, collection.clone());
            ensure!(!SecureFieldClasses::<T>::get(&slot, &field), Error::<T>::SecureFieldRequired);
            ensure!(!T::FieldPolicy::declared(&deployment, &id, &field), Error::<T>::SecureFieldRequired);
            ensure!(
                T::Schema::collection(&deployment, &id).is_some(),
                Error::<T>::CollectionUnknown
            );
            let from = Self::field_level(&deployment, &id, &field);
            if class.is_sealed() {
                ensure!(next_key.is_some(), Error::<T>::ContentKeyMissing);
            }
            let epoch = FieldKeyEpochs::<T>::get(&slot, &field).saturating_add(1);
            FieldKeyHolders::<T>::insert(&slot, &field, holders);
            if let Some(held) = next_key {
                FieldContentKeyHashes::<T>::insert(
                    (slot.clone(), field.clone(), epoch),
                    keys::key_commitment(&held),
                );
            }
            FieldClasses::<T>::insert(&slot, &field, class);
            FieldKeyEpochs::<T>::insert(&slot, &field, epoch);
            Self::deposit_event(Event::FieldClassChanged {
                deployment,
                collection,
                field,
                from,
                to: class,
                epoch,
            });
            Ok(())
        }

        /// Give one role the content key of a single field (`BLP-030`).
        #[pallet::call_index(7)]
        #[pallet::weight(T::WeightInfo::distribute_field_key())]
        pub fn distribute_field_key(
            origin: OriginFor<T>,
            deployment: DeploymentId,
            collection: BoundedName,
            field: BoundedName,
            role: BoundedName,
            role_key: [u8; 32],
            content_key: [u8; 32],
        ) -> DispatchResult {
            Self::ensure_manager(origin, &deployment)?;
            ensure!(!field.is_empty(), Error::<T>::FieldNameEmpty);
            let slot = CollectionKey::new(deployment, collection.clone());
            ensure!(!SecureFieldClasses::<T>::get(&slot, &field), Error::<T>::SecureFieldRequired);
            let id = Self::collection_id(&collection)?;
            ensure!(!T::FieldPolicy::declared(&deployment, &id, &field), Error::<T>::SecureFieldRequired);
            let epoch = FieldKeyEpochs::<T>::get(&slot, &field);
            Self::check_field_content_key(&slot, &field, epoch, Some(content_key))?;
            if let Some(held) = FieldRoleKeyHashes::<T>::get((
                slot.clone(),
                field.clone(),
                role.clone(),
                epoch,
            )) {
                ensure!(
                    held == keys::key_commitment(&role_key),
                    Error::<T>::RoleKeyMismatch
                );
            }

            let wrapped = keys::wrap_field(
                &role_key,
                &slot,
                field.as_slice(),
                epoch,
                role.as_slice(),
                &content_key,
            );
            let bounded: BoundedVec<u8, T::MaxWrappedKeyBytes> =
                BoundedVec::try_from(wrapped).map_err(|_| Error::<T>::WrappedKeyTooLarge)?;
            FieldWrappedKeys::<T>::insert(
                (slot.clone(), field.clone(), role.clone(), epoch),
                bounded,
            );
            FieldRoleKeyHashes::<T>::insert(
                (slot.clone(), field.clone(), role.clone(), epoch),
                keys::key_commitment(&role_key),
            );
            FieldKeyHolders::<T>::try_mutate(&slot, &field, |held| -> DispatchResult {
                if !held.contains(&role) {
                    held.try_push(role.clone())
                        .map_err(|_| Error::<T>::HolderLimitReached)?;
                }
                Ok(())
            })?;

            Self::deposit_event(Event::FieldKeyDistributed {
                deployment,
                collection,
                field,
                role,
                epoch,
            });
            Ok(())
        }

        /// Take the content key of one field away from one role (`BLP-030`).
        #[pallet::call_index(8)]
        #[pallet::weight(T::WeightInfo::revoke_field_access())]
        pub fn revoke_field_access(
            origin: OriginFor<T>,
            deployment: DeploymentId,
            collection: BoundedName,
            field: BoundedName,
            role: BoundedName,
        ) -> DispatchResult {
            Self::ensure_manager(origin, &deployment)?;
            ensure!(!field.is_empty(), Error::<T>::FieldNameEmpty);
            let slot = CollectionKey::new(deployment, collection.clone());
            let id = Self::collection_id(&collection)?;
            ensure!(!T::FieldPolicy::declared(&deployment, &id, &field), Error::<T>::SecureFieldRequired);
            let epoch = FieldKeyEpochs::<T>::get(&slot, &field);
            ensure!(
                FieldWrappedKeys::<T>::contains_key((
                    slot.clone(),
                    field.clone(),
                    role.clone(),
                    epoch,
                )),
                Error::<T>::RoleWithoutKey
            );
            FieldWrappedKeys::<T>::remove((slot.clone(), field.clone(), role.clone(), epoch));
            FieldRoleKeyHashes::<T>::remove((slot.clone(), field.clone(), role.clone(), epoch));
            FieldKeyHolders::<T>::mutate(&slot, &field, |held| {
                held.retain(|present| present != &role);
            });
            Self::deposit_event(Event::FieldAccessRevoked {
                deployment,
                collection,
                field,
                role,
                epoch,
            });
            Ok(())
        }

        /// Rotate the content key of one sealed field (`BLP-030`).
        #[pallet::call_index(9)]
        #[pallet::weight(T::WeightInfo::rotate_field_key())]
        pub fn rotate_field_key(
            origin: OriginFor<T>,
            deployment: DeploymentId,
            collection: BoundedName,
            field: BoundedName,
            present_key: [u8; 32],
            next_key: [u8; 32],
            holders: BoundedVec<(BoundedName, [u8; 32]), T::MaxKeyHolders>,
        ) -> DispatchResult {
            Self::ensure_manager(origin, &deployment)?;
            ensure!(!field.is_empty(), Error::<T>::FieldNameEmpty);
            let id = Self::collection_id(&collection)?;
            let slot = CollectionKey::new(deployment, collection.clone());
            ensure!(!SecureFieldClasses::<T>::get(&slot, &field), Error::<T>::SecureFieldRequired);
            ensure!(!T::FieldPolicy::declared(&deployment, &id, &field), Error::<T>::SecureFieldRequired);
            ensure!(
                T::Schema::collection(&deployment, &id).is_some(),
                Error::<T>::CollectionUnknown
            );
            ensure!(
                Self::field_level(&deployment, &id, &field).is_sealed(),
                Error::<T>::ClassNotSealed
            );
            ensure!(present_key != next_key, Error::<T>::KeyUnchanged);

            let present_epoch = FieldKeyEpochs::<T>::get(&slot, &field);
            Self::check_field_content_key(&slot, &field, present_epoch, Some(present_key))?;
            let epoch = present_epoch.saturating_add(1);
            FieldContentKeyHashes::<T>::insert(
                (slot.clone(), field.clone(), epoch),
                keys::key_commitment(&next_key),
            );

            let mut names: BoundedVec<BoundedName, T::MaxKeyHolders> = BoundedVec::default();
            for (role, role_key) in holders.iter() {
                let wrapped = keys::wrap_field(
                    role_key,
                    &slot,
                    field.as_slice(),
                    epoch,
                    role.as_slice(),
                    &next_key,
                );
                let bounded: BoundedVec<u8, T::MaxWrappedKeyBytes> =
                    BoundedVec::try_from(wrapped).map_err(|_| Error::<T>::WrappedKeyTooLarge)?;
                FieldWrappedKeys::<T>::insert(
                    (slot.clone(), field.clone(), role.clone(), epoch),
                    bounded,
                );
                FieldRoleKeyHashes::<T>::insert(
                    (slot.clone(), field.clone(), role.clone(), epoch),
                    keys::key_commitment(role_key),
                );
                if !names.contains(role) {
                    names
                        .try_push(role.clone())
                        .map_err(|_| Error::<T>::HolderLimitReached)?;
                }
                Self::deposit_event(Event::FieldKeyDistributed {
                    deployment,
                    collection: collection.clone(),
                    field: field.clone(),
                    role: role.clone(),
                    epoch,
                });
            }
            FieldKeyHolders::<T>::insert(&slot, &field, names);
            FieldKeyEpochs::<T>::insert(&slot, &field, epoch);
            Self::retire_field_epoch(&slot, &field, epoch);
            Self::deposit_event(Event::FieldKeyRotated {
                deployment,
                collection,
                field,
                from_epoch: present_epoch,
                to_epoch: epoch,
            });
            Ok(())
        }

        /// Verify one field payload against its stored commitment (`BLP-030`).
        #[pallet::call_index(10)]
        #[pallet::weight(T::WeightInfo::verify_field_commitment())]
        pub fn verify_field_commitment(
            origin: OriginFor<T>,
            deployment: DeploymentId,
            collection: BoundedName,
            field: BoundedName,
            key: RecordKey,
            payload: BoundedVec<u8, T::MaxPayloadBytes>,
        ) -> DispatchResult {
            let _ = ensure_signed(origin)?;
            ensure!(!field.is_empty(), Error::<T>::FieldNameEmpty);
            let slot = CollectionKey::new(deployment, collection.clone());
            let held = FieldCommitments::<T>::get((slot, field.clone(), key.clone()))
                .ok_or(Error::<T>::CommitmentAbsent)?;
            ensure!(
                held == keys::commitment(payload.as_slice()),
                Error::<T>::CommitmentMismatch
            );
            Self::deposit_event(Event::FieldCommitmentVerified {
                deployment,
                collection,
                field,
                key,
            });
            Ok(())
        }

        /// Configure a field for values encrypted before transaction submission.
        /// Only the key commitment enters the block; no secret key is an argument.
        #[pallet::call_index(11)]
        #[pallet::weight(T::WeightInfo::configure_secure_field())]
        pub fn configure_secure_field(
            origin: OriginFor<T>,
            deployment: DeploymentId,
            collection: BoundedName,
            field: BoundedName,
            holders: BoundedVec<BoundedName, T::MaxKeyHolders>,
            content_key_commitment: [u8; 32],
        ) -> DispatchResult {
            Self::ensure_manager(origin, &deployment)?;
            ensure!(!field.is_empty(), Error::<T>::FieldNameEmpty);
            let id = Self::collection_id(&collection)?;
            let declared = T::Schema::collection(&deployment, &id)
                .ok_or(Error::<T>::CollectionUnknown)?;
            let declared_level = PrivacyLevel::of(&declared.privacy);
            ensure!(matches!(declared_level, PrivacyLevel::Open | PrivacyLevel::Encrypted), Error::<T>::FieldPolicyMismatch);
            ensure!(Self::level(&deployment, &id) == declared_level, Error::<T>::FieldPolicyMismatch);
            ensure!(T::FieldPolicy::permits(&deployment, &id, &field, holders.as_slice()), Error::<T>::FieldPolicyMismatch);
            let record = T::Schema::type_def(&deployment, &declared.record_type)
                .ok_or(Error::<T>::FieldUnknown)?;
            let TypeDef::Record(record) = record else {
                return Err(Error::<T>::FieldUnknown.into());
            };
            ensure!(record.fields.iter().any(|entry| entry.name.as_str().as_bytes() == field.as_slice()), Error::<T>::FieldUnknown);
            ensure!(T::Records::count(&deployment, &id) == 0, Error::<T>::ExistingRecords);
            let slot = CollectionKey::new(deployment, collection.clone());
            ensure!(Changes::<T>::get(&slot).is_none(), Error::<T>::ChangePending);
            ensure!(!SecureFieldClasses::<T>::get(&slot, &field), Error::<T>::SecureFieldAlreadyConfigured);
            ensure!(!FieldClasses::<T>::contains_key(&slot, &field), Error::<T>::SecureFieldAlreadyConfigured);
            let epoch = 1;
            FieldClasses::<T>::insert(&slot, &field, PrivacyLevel::Encrypted);
            FieldKeyEpochs::<T>::insert(&slot, &field, epoch);
            FieldKeyHolders::<T>::insert(&slot, &field, holders);
            FieldContentKeyHashes::<T>::insert((slot.clone(), field.clone(), epoch), content_key_commitment);
            SecureFieldClasses::<T>::insert(&slot, &field, true);
            Self::deposit_event(Event::SecureFieldConfigured { deployment, collection, field, epoch });
            Ok(())
        }

        /// Publish a content-key envelope prepared on the client for a declared holder.
        #[pallet::call_index(12)]
        #[pallet::weight(T::WeightInfo::publish_secure_field_key())]
        pub fn publish_secure_field_key(
            origin: OriginFor<T>,
            deployment: DeploymentId,
            collection: BoundedName,
            field: BoundedName,
            role: BoundedName,
            epoch: u32,
            role_key_commitment: [u8; 32],
            wrapped_key: BoundedVec<u8, T::MaxWrappedKeyBytes>,
        ) -> DispatchResult {
            Self::ensure_manager(origin, &deployment)?;
            let slot = CollectionKey::new(deployment, collection.clone());
            ensure!(SecureFieldClasses::<T>::get(&slot, &field), Error::<T>::SecureFieldRequired);
            let holders = if let Some(pending) = SecureRotationEpoch::<T>::get(&slot, &field) {
                ensure!(pending == epoch, Error::<T>::WrongFieldEpoch);
                SecureRotationHolders::<T>::get(&slot, &field).ok_or(Error::<T>::SecureRotationState)?
            } else {
                ensure!(FieldKeyEpochs::<T>::get(&slot, &field) == epoch, Error::<T>::WrongFieldEpoch);
                FieldKeyHolders::<T>::get(&slot, &field)
            };
            ensure!(holders.contains(&role), Error::<T>::RoleNotHolder);
            // A 32-byte AES content key wrapped with AES-KW has a fixed 40-byte envelope.
            ensure!(wrapped_key.len() == 40, Error::<T>::SealedPayloadTooShort);
            FieldWrappedKeys::<T>::insert((slot.clone(), field.clone(), role.clone(), epoch), wrapped_key);
            FieldRoleKeyHashes::<T>::insert((slot, field.clone(), role.clone(), epoch), role_key_commitment);
            Self::deposit_event(Event::FieldKeyDistributed { deployment, collection, field, role, epoch });
            Ok(())
        }

        /// Freeze a private field and begin staging a complete re-encrypted epoch.
        #[pallet::call_index(14)]
        #[pallet::weight(T::WeightInfo::begin_secure_rotation())]
        pub fn begin_secure_rotation(
            origin: OriginFor<T>,
            deployment: DeploymentId,
            collection: BoundedName,
            field: BoundedName,
            next_key_commitment: [u8; 32],
            next_holders: BoundedVec<BoundedName, T::MaxKeyHolders>,
        ) -> DispatchResult {
            Self::ensure_manager(origin, &deployment)?;
            let id = Self::collection_id(&collection)?;
            let slot = CollectionKey::new(deployment, collection.clone());
            ensure!(SecureFieldClasses::<T>::get(&slot, &field), Error::<T>::SecureFieldRequired);
            ensure!(!SecureRotationEpoch::<T>::contains_key(&slot, &field), Error::<T>::SecureRotationState);
            ensure!(!next_holders.is_empty(), Error::<T>::RoleNotHolder);
            for (index, holder) in next_holders.iter().enumerate() {
                ensure!(!next_holders[..index].contains(holder), Error::<T>::RoleNotHolder);
                ensure!(T::FieldPolicy::permits_holder(&deployment, &id, &field, holder), Error::<T>::RoleNotHolder);
            }
            let live = FieldKeyEpochs::<T>::get(&slot, &field);
            let next = live.checked_add(1).ok_or(Error::<T>::SecureRotationState)?;
            ensure!(FieldContentKeyHashes::<T>::get((slot.clone(), field.clone(), live)) != Some(next_key_commitment), Error::<T>::KeyUnchanged);
            let generation = SecureRotationGeneration::<T>::get(&slot, &field)
                .checked_add(1).ok_or(Error::<T>::SecureRotationState)?;
            let expected = T::Records::count(&deployment, &id);
            SecureRotationGeneration::<T>::insert(&slot, &field, generation);
            SecureRotationEpoch::<T>::insert(&slot, &field, next);
            SecureRotationCommitment::<T>::insert(&slot, &field, next_key_commitment);
            SecureRotationHolders::<T>::insert(&slot, &field, next_holders);
            SecureRotationExpected::<T>::insert(&slot, &field, expected);
            SecureRotationStaged::<T>::insert(&slot, &field, 0);
            Self::deposit_event(Event::SecureRotationStarted { deployment, collection, field, epoch: next, records: expected });
            Ok(())
        }

        /// Stage a client-created ciphertext for one record in the inactive buffer.
        #[pallet::call_index(15)]
        #[pallet::weight(T::WeightInfo::stage_secure_rotation_value())]
        pub fn stage_secure_rotation_value(
            origin: OriginFor<T>,
            deployment: DeploymentId,
            collection: BoundedName,
            field: BoundedName,
            key: RecordKey,
            sealed: BoundedVec<u8, T::MaxPayloadBytes>,
        ) -> DispatchResult {
            Self::ensure_manager(origin, &deployment)?;
            let id = Self::collection_id(&collection)?;
            ensure!(T::Records::read(&deployment, &id, &key).is_some(), Error::<T>::RecordAbsent);
            ensure!(sealed.len() >= SECURE_FIELD_MIN_BYTES && sealed[0] == 1, Error::<T>::SealedPayloadTooShort);
            let slot = CollectionKey::new(deployment, collection.clone());
            let epoch = SecureRotationEpoch::<T>::get(&slot, &field).ok_or(Error::<T>::SecureRotationState)?;
            let generation = SecureRotationGeneration::<T>::get(&slot, &field);
            if SecureRotationStagedGeneration::<T>::get((slot.clone(), field.clone(), key.clone())) != generation {
                SecureRotationStaged::<T>::mutate(&slot, &field, |count| *count = count.saturating_add(1));
                SecureRotationStagedGeneration::<T>::insert((slot.clone(), field.clone(), key.clone()), generation);
            }
            if ActiveSealedBuffer::<T>::get(&slot, &field) {
                SealedFieldValues::<T>::insert((slot, field.clone(), key.clone()), (epoch, sealed));
            } else {
                AlternateSealedFieldValues::<T>::insert((slot, field.clone(), key.clone()), (epoch, sealed));
            }
            Self::deposit_event(Event::SecureRotationValueStaged { deployment, collection, field, key, epoch });
            Ok(())
        }

        /// Switch the live epoch after every record and every holder envelope is ready.
        #[pallet::call_index(16)]
        #[pallet::weight(T::WeightInfo::finish_secure_rotation())]
        pub fn finish_secure_rotation(
            origin: OriginFor<T>,
            deployment: DeploymentId,
            collection: BoundedName,
            field: BoundedName,
        ) -> DispatchResult {
            Self::ensure_manager(origin, &deployment)?;
            let id = Self::collection_id(&collection)?;
            let slot = CollectionKey::new(deployment, collection.clone());
            let epoch = SecureRotationEpoch::<T>::get(&slot, &field).ok_or(Error::<T>::SecureRotationState)?;
            let expected = SecureRotationExpected::<T>::get(&slot, &field);
            ensure!(SecureRotationStaged::<T>::get(&slot, &field) == expected
                && T::Records::count(&deployment, &id) == expected, Error::<T>::SecureRotationIncomplete);
            let holders = SecureRotationHolders::<T>::get(&slot, &field).ok_or(Error::<T>::SecureRotationState)?;
            for role in holders.iter() {
                ensure!(FieldWrappedKeys::<T>::contains_key((slot.clone(), field.clone(), role.clone(), epoch)),
                    Error::<T>::SecureRotationEnvelopeMissing);
            }
            let commitment = SecureRotationCommitment::<T>::get(&slot, &field).ok_or(Error::<T>::SecureRotationState)?;
            let present_epoch = FieldKeyEpochs::<T>::get(&slot, &field);
            let previous_holders = FieldKeyHolders::<T>::get(&slot, &field);
            for role in previous_holders.iter().filter(|role| !holders.contains(role)) {
                FieldWrappedKeys::<T>::remove((slot.clone(), field.clone(), role.clone(), present_epoch));
                FieldRoleKeyHashes::<T>::remove((slot.clone(), field.clone(), role.clone(), present_epoch));
            }
            FieldContentKeyHashes::<T>::insert((slot.clone(), field.clone(), epoch), commitment);
            FieldKeyHolders::<T>::insert(&slot, &field, holders);
            FieldKeyEpochs::<T>::insert(&slot, &field, epoch);
            ActiveSealedBuffer::<T>::mutate(&slot, &field, |active| *active = !*active);
            SecureRotationEpoch::<T>::remove(&slot, &field);
            SecureRotationCommitment::<T>::remove(&slot, &field);
            SecureRotationHolders::<T>::remove(&slot, &field);
            SecureRotationExpected::<T>::remove(&slot, &field);
            SecureRotationStaged::<T>::remove(&slot, &field);
            Self::retire_field_epoch(&slot, &field, epoch);
            Self::deposit_event(Event::FieldKeyRotated { deployment, collection, field,
                from_epoch: present_epoch, to_epoch: epoch });
            Ok(())
        }

        /// Abandon a staged epoch without touching live ciphertext or its envelopes.
        #[pallet::call_index(17)]
        #[pallet::weight(T::WeightInfo::abort_secure_rotation())]
        pub fn abort_secure_rotation(
            origin: OriginFor<T>,
            deployment: DeploymentId,
            collection: BoundedName,
            field: BoundedName,
        ) -> DispatchResult {
            Self::ensure_manager(origin, &deployment)?;
            let slot = CollectionKey::new(deployment, collection.clone());
            let epoch = SecureRotationEpoch::<T>::get(&slot, &field).ok_or(Error::<T>::SecureRotationState)?;
            if let Some(holders) = SecureRotationHolders::<T>::get(&slot, &field) {
                for role in holders.iter() {
                    FieldWrappedKeys::<T>::remove((slot.clone(), field.clone(), role.clone(), epoch));
                    FieldRoleKeyHashes::<T>::remove((slot.clone(), field.clone(), role.clone(), epoch));
                }
            }
            SecureRotationEpoch::<T>::remove(&slot, &field);
            SecureRotationCommitment::<T>::remove(&slot, &field);
            SecureRotationHolders::<T>::remove(&slot, &field);
            SecureRotationExpected::<T>::remove(&slot, &field);
            SecureRotationStaged::<T>::remove(&slot, &field);
            Self::deposit_event(Event::SecureRotationAborted { deployment, collection, field, epoch });
            Ok(())
        }
    }
}

impl<T: Config> Pallet<T> {
    fn ensure_manager(origin: OriginFor<T>, deployment: &DeploymentId) -> DispatchResult {
        let account = ensure_signed(origin)?;
        ensure!(T::Manager::may_manage(deployment, &account), Error::<T>::NotManager);
        Ok(())
    }

    fn collection_id(name: &BoundedName) -> Result<CollectionId, DispatchError> {
        let text = alloc::string::String::from_utf8(name.to_vec())
            .map_err(|_| Error::<T>::CollectionUnknown)?;
        Ok(CollectionId::new(&text))
    }

    /// The class one collection carries.
    ///
    /// A collection that has taken no class change carries the class its
    /// Blueprint declares.
    pub fn level(deployment: &DeploymentId, collection: &CollectionId) -> PrivacyLevel {
        let name = match name_of(collection.as_str()) {
            Ok(held) => held,
            Err(_) => return PrivacyLevel::Open,
        };
        let slot = CollectionKey::new(*deployment, name);
        match Classes::<T>::get(&slot) {
            Some(held) => held,
            None => T::Schema::collection(deployment, collection)
                .map(|held| PrivacyLevel::of(&held.privacy))
                .unwrap_or(PrivacyLevel::Open),
        }
    }

    /// The privacy class one field carries, falling back to the collection class (`BLP-030`).
    pub fn field_level(
        deployment: &DeploymentId,
        collection: &CollectionId,
        field: &BoundedName,
    ) -> PrivacyLevel {
        let name = match name_of(collection.as_str()) {
            Ok(held) => held,
            Err(_) => return PrivacyLevel::Open,
        };
        let slot = CollectionKey::new(*deployment, name);
        match FieldClasses::<T>::get(&slot, field) {
            Some(held) => held,
            None => Self::level(deployment, collection),
        }
    }

    fn check_field_content_key(
        slot: &CollectionKey,
        field: &BoundedName,
        epoch: u32,
        supplied: Option<[u8; 32]>,
    ) -> DispatchResult {
        let held = match FieldContentKeyHashes::<T>::get((slot.clone(), field.clone(), epoch)) {
            Some(found) => found,
            None => return Ok(()),
        };
        let supplied = supplied.ok_or(Error::<T>::ContentKeyMissing)?;
        ensure!(
            held == keys::key_commitment(&supplied),
            Error::<T>::ContentKeyMismatch
        );
        Ok(())
    }

    fn retire_field_epoch(slot: &CollectionKey, field: &BoundedName, live: u32) {
        let depth = T::KeyHistoryDepth::get();
        if live <= depth {
            return;
        }
        let stale = live.saturating_sub(depth).saturating_sub(1);
        if stale == 0 {
            return;
        }
        let holders: Vec<BoundedName> = FieldKeyHolders::<T>::get(slot, field).into_inner();
        for role in holders.iter() {
            FieldWrappedKeys::<T>::remove((slot.clone(), field.clone(), role.clone(), stale));
            FieldRoleKeyHashes::<T>::remove((slot.clone(), field.clone(), role.clone(), stale));
        }
        FieldContentKeyHashes::<T>::remove((slot.clone(), field.clone(), stale));
    }

    /// Seal or commit a single field value according to its effective privacy class (`BLP-030`).
    pub fn seal_field_value(
        deployment: &DeploymentId,
        collection: &CollectionId,
        field: &BoundedName,
        key: &RecordKey,
        plain: &[u8],
        content_key: Option<[u8; 32]>,
    ) -> Result<Vec<u8>, DispatchError> {
        ensure!(!field.is_empty(), Error::<T>::FieldNameEmpty);
        let name = name_of(collection.as_str()).map_err(|_| Error::<T>::NameTooLong)?;
        let slot = CollectionKey::new(*deployment, name);
        ensure!(!SecureFieldClasses::<T>::get(&slot, field), Error::<T>::SecureFieldRequired);
        let class = Self::field_level(deployment, collection, field);
        match class {
            PrivacyLevel::Open => {
                FieldCommitments::<T>::remove((slot, field.clone(), key.clone()));
                Ok(plain.to_vec())
            }
            PrivacyLevel::HashOnly | PrivacyLevel::External => {
                let commit = keys::commitment(plain);
                FieldCommitments::<T>::insert((slot, field.clone(), key.clone()), commit);
                Ok(commit.to_vec())
            }
            PrivacyLevel::Encrypted => {
                let epoch = FieldKeyEpochs::<T>::get(&slot, field);
                Self::check_field_content_key(&slot, field, epoch, content_key)?;
                let content = content_key.ok_or(Error::<T>::ContentKeyMissing)?;
                let nonce = keys::field_nonce_for(&slot, field.as_slice(), epoch, key);
                FieldCommitments::<T>::remove((slot, field.clone(), key.clone()));
                Ok(keys::seal(&content, &nonce, plain))
            }
        }
    }

    /// Open one sealed field value using a role key (`BLP-030`).
    ///
    /// A caller without the role's wrapped field key fails with `RoleWithoutKey` or `RoleKeyMismatch`.
    pub fn open_field_value(
        deployment: &DeploymentId,
        collection: &CollectionId,
        field: &BoundedName,
        key: &RecordKey,
        role: &BoundedName,
        role_key: &[u8; 32],
        stored: &[u8],
    ) -> Result<Vec<u8>, DispatchError> {
        ensure!(!field.is_empty(), Error::<T>::FieldNameEmpty);
        let name = name_of(collection.as_str()).map_err(|_| Error::<T>::NameTooLong)?;
        let slot = CollectionKey::new(*deployment, name);
        ensure!(!SecureFieldClasses::<T>::get(&slot, field), Error::<T>::SecureFieldRequired);
        if !Self::field_level(deployment, collection, field).is_sealed() {
            return Ok(stored.to_vec());
        }
        let epoch = FieldKeyEpochs::<T>::get(&slot, field);
        let wrapped =
            FieldWrappedKeys::<T>::get((slot.clone(), field.clone(), role.clone(), epoch))
                .ok_or(Error::<T>::RoleWithoutKey)?;
        let content = keys::unwrap_field(
            role_key,
            &slot,
            field.as_slice(),
            epoch,
            role.as_slice(),
            wrapped.as_slice(),
        )
        .ok_or(Error::<T>::RoleKeyMismatch)?;
        let nonce = keys::field_nonce_for(&slot, field.as_slice(), epoch, key);
        keys::open(&content, &nonce, stored).ok_or_else(|| Error::<T>::SealUnreadable.into())
    }

    /// The wrapped content key one role holds for a field at the live key epoch (`BLP-030`).
    pub fn field_wrapped_key(
        deployment: &DeploymentId,
        collection: &CollectionId,
        field: &BoundedName,
        role: &BoundedName,
    ) -> Option<Vec<u8>> {
        let name = name_of(collection.as_str()).ok()?;
        let slot = CollectionKey::new(*deployment, name);
        let epoch = FieldKeyEpochs::<T>::get(&slot, field);
        FieldWrappedKeys::<T>::get((slot, field.clone(), role.clone(), epoch))
            .map(|held| held.into_inner())
    }

    fn check_content_key(
        slot: &CollectionKey,
        epoch: u32,
        supplied: Option<[u8; 32]>,
    ) -> DispatchResult {
        let held = match ContentKeyHashes::<T>::get(slot, epoch) {
            Some(found) => found,
            None => return Ok(()),
        };
        let supplied = supplied.ok_or(Error::<T>::ContentKeyMissing)?;
        ensure!(
            held == keys::key_commitment(&supplied),
            Error::<T>::ContentKeyMismatch
        );
        Ok(())
    }

    fn run_page(
        deployment: &DeploymentId,
        id: &CollectionId,
        slot: &CollectionKey,
        present_key: Option<[u8; 32]>,
        next_key: Option<[u8; 32]>,
    ) -> DispatchResult {
        let mut change = Changes::<T>::get(slot).ok_or(Error::<T>::ChangeAbsent)?;
        if change.from.is_sealed() {
            Self::check_content_key(slot, KeyEpochs::<T>::get(slot), present_key)?;
        }
        if change.target.is_sealed() {
            Self::check_content_key(slot, change.epoch, next_key)?;
        }

        let page = T::Records::keys_after(
            deployment,
            id,
            change.cursor.as_ref(),
            T::MaxRecordsPerPage::get(),
        );
        let present_epoch = KeyEpochs::<T>::get(slot);

        for key in page.iter() {
            let stored =
                T::Records::read_bytes(deployment, id, key).ok_or(Error::<T>::RecordAbsent)?;
            let author = T::Records::meta(deployment, id, key)
                .ok_or(Error::<T>::RecordAbsent)?
                .author;
            let plain = Self::to_plain(slot, &change, present_epoch, key, &stored, present_key)?;
            let produced = Self::to_target(slot, &change, key, &plain, next_key)?;
            if change.target.is_commitment() {
                Commitments::<T>::insert(slot, key, keys::commitment(&plain));
            } else {
                Commitments::<T>::remove(slot, key);
            }
            T::Records::write_bytes(deployment, id, &author, key, produced)?;
            change.cursor = Some(key.clone());
            change.rewritten = change.rewritten.saturating_add(1);
        }

        let finished = page.len() < T::MaxRecordsPerPage::get() as usize;
        if finished {
            Classes::<T>::insert(slot, change.target);
            KeyEpochs::<T>::insert(slot, change.epoch);
            Changes::<T>::remove(slot);
            Self::deposit_event(Event::ClassChanged {
                deployment: *deployment,
                collection: slot.name.clone(),
                class: change.target,
                epoch: change.epoch,
                rewritten: change.rewritten,
            });
        } else {
            let rewritten = change.rewritten;
            Changes::<T>::insert(slot, change);
            Self::deposit_event(Event::ClassChangeAdvanced {
                deployment: *deployment,
                collection: slot.name.clone(),
                rewritten,
            });
        }
        Ok(())
    }

    fn to_plain(
        slot: &CollectionKey,
        change: &PendingChange,
        present_epoch: u32,
        key: &RecordKey,
        stored: &[u8],
        present_key: Option<[u8; 32]>,
    ) -> Result<Vec<u8>, DispatchError> {
        if !change.from.is_sealed() {
            return Ok(stored.to_vec());
        }
        let content = present_key.ok_or(Error::<T>::ContentKeyMissing)?;
        let nonce = keys::nonce_for(slot, present_epoch, key);
        keys::open(&content, &nonce, stored).ok_or_else(|| Error::<T>::SealUnreadable.into())
    }

    fn to_target(
        slot: &CollectionKey,
        change: &PendingChange,
        key: &RecordKey,
        plain: &[u8],
        next_key: Option<[u8; 32]>,
    ) -> Result<Vec<u8>, DispatchError> {
        match change.target {
            PrivacyLevel::Open => Ok(plain.to_vec()),
            PrivacyLevel::HashOnly | PrivacyLevel::External => Ok(keys::commitment(plain).to_vec()),
            PrivacyLevel::Encrypted => {
                let content = next_key.ok_or(Error::<T>::ContentKeyMissing)?;
                let nonce = keys::nonce_for(slot, change.epoch, key);
                Ok(keys::seal(&content, &nonce, plain))
            }
        }
    }

    /// Clear the wrapped keys of every epoch past the history depth.
    ///
    /// A rotation keeps the recent epochs so a holder still opens an
    /// export taken before the rotation. An older epoch leaves the
    /// Blockchain together with its wrapped keys.
    fn retire_epoch(slot: &CollectionKey, live: u32) {
        let depth = T::KeyHistoryDepth::get();
        if live <= depth {
            return;
        }
        let stale = live.saturating_sub(depth).saturating_sub(1);
        if stale == 0 {
            return;
        }
        let holders: Vec<BoundedName> = KeyHolders::<T>::get(slot).into_inner();
        let mut cleared = false;
        for role in holders.iter() {
            if WrappedKeys::<T>::contains_key((slot.clone(), role.clone(), stale)) {
                WrappedKeys::<T>::remove((slot.clone(), role.clone(), stale));
                RoleKeyHashes::<T>::remove((slot.clone(), role.clone(), stale));
                cleared = true;
            }
        }
        ContentKeyHashes::<T>::remove(slot, stale);
        if cleared {
            Self::deposit_event(Event::EpochRetired {
                deployment: slot.deployment,
                collection: slot.name.clone(),
                epoch: stale,
            });
        }
    }

    /// The wrapped content key one role holds at one key epoch.
    pub fn wrapped_key_at(
        deployment: &DeploymentId,
        collection: &CollectionId,
        role: &BoundedName,
        epoch: u32,
    ) -> Option<Vec<u8>> {
        let name = name_of(collection.as_str()).ok()?;
        let slot = CollectionKey::new(*deployment, name);
        WrappedKeys::<T>::get((slot, role.clone(), epoch)).map(|held| held.into_inner())
    }

    /// Open one sealed record with one role key.
    ///
    /// The call unwraps the content key from the wrapped key the role
    /// holds and then opens the record. A caller without the role key
    /// reads the sealed bytes alone.
    pub fn open_record(
        deployment: &DeploymentId,
        collection: &CollectionId,
        key: &RecordKey,
        role: &BoundedName,
        role_key: &[u8; 32],
    ) -> Result<Vec<u8>, DispatchError> {
        let name = name_of(collection.as_str()).map_err(|_| Error::<T>::NameTooLong)?;
        let slot = CollectionKey::new(*deployment, name);
        let epoch = KeyEpochs::<T>::get(&slot);
        let stored =
            T::Records::read_bytes(deployment, collection, key).ok_or(Error::<T>::RecordAbsent)?;
        if !Self::level(deployment, collection).is_sealed() {
            return Ok(stored);
        }
        let wrapped = WrappedKeys::<T>::get((slot.clone(), role.clone(), epoch))
            .ok_or(Error::<T>::RoleWithoutKey)?;
        let content = keys::unwrap(role_key, &slot, epoch, role.as_slice(), wrapped.as_slice())
            .ok_or(Error::<T>::RoleKeyMismatch)?;
        let nonce = keys::nonce_for(&slot, epoch, key);
        keys::open(&content, &nonce, &stored).ok_or_else(|| Error::<T>::SealUnreadable.into())
    }

    /// The wrapped content key one role holds at the live key epoch.
    pub fn wrapped_key(
        deployment: &DeploymentId,
        collection: &CollectionId,
        role: &BoundedName,
    ) -> Option<Vec<u8>> {
        let name = name_of(collection.as_str()).ok()?;
        let slot = CollectionKey::new(*deployment, name);
        let epoch = KeyEpochs::<T>::get(&slot);
        WrappedKeys::<T>::get((slot, role.clone(), epoch)).map(|held| held.into_inner())
    }
}

impl<T: Config> PrivacyRegistry for Pallet<T> {
    fn class(deployment: &DeploymentId, collection: &CollectionId) -> PrivacyLevel {
        Pallet::<T>::level(deployment, collection)
    }

    fn key_epoch(deployment: &DeploymentId, collection: &CollectionId) -> u32 {
        match name_of(collection.as_str()) {
            Ok(name) => KeyEpochs::<T>::get(CollectionKey::new(*deployment, name)),
            Err(_) => 0,
        }
    }

    fn key_holders(deployment: &DeploymentId, collection: &CollectionId) -> Vec<BoundedName> {
        match name_of(collection.as_str()) {
            Ok(name) => KeyHolders::<T>::get(CollectionKey::new(*deployment, name)).into_inner(),
            Err(_) => Vec::new(),
        }
    }

    fn commitment(
        deployment: &DeploymentId,
        collection: &CollectionId,
        key: &RecordKey,
    ) -> Option<[u8; 32]> {
        let name = name_of(collection.as_str()).ok()?;
        Commitments::<T>::get(CollectionKey::new(*deployment, name), key)
    }

    fn verify_commitment(
        deployment: &DeploymentId,
        collection: &CollectionId,
        key: &RecordKey,
        payload: &[u8],
    ) -> bool {
        match <Pallet<T> as PrivacyRegistry>::commitment(deployment, collection, key) {
            Some(held) => held == keys::commitment(payload),
            None => false,
        }
    }

    fn change_pending(deployment: &DeploymentId, collection: &CollectionId) -> bool {
        match name_of(collection.as_str()) {
            Ok(name) => Changes::<T>::contains_key(CollectionKey::new(*deployment, name)),
            Err(_) => false,
        }
    }

    fn field_class(
        deployment: &DeploymentId,
        collection: &CollectionId,
        field: &BoundedName,
    ) -> PrivacyLevel {
        Pallet::<T>::field_level(deployment, collection, field)
    }

    fn field_key_epoch(
        deployment: &DeploymentId,
        collection: &CollectionId,
        field: &BoundedName,
    ) -> u32 {
        match name_of(collection.as_str()) {
            Ok(name) => FieldKeyEpochs::<T>::get(CollectionKey::new(*deployment, name), field),
            Err(_) => 0,
        }
    }

    fn field_key_holders(
        deployment: &DeploymentId,
        collection: &CollectionId,
        field: &BoundedName,
    ) -> Vec<BoundedName> {
        match name_of(collection.as_str()) {
            Ok(name) => {
                FieldKeyHolders::<T>::get(CollectionKey::new(*deployment, name), field).into_inner()
            }
            Err(_) => Vec::new(),
        }
    }

    fn field_commitment(
        deployment: &DeploymentId,
        collection: &CollectionId,
        field: &BoundedName,
        key: &RecordKey,
    ) -> Option<[u8; 32]> {
        let name = name_of(collection.as_str()).ok()?;
        FieldCommitments::<T>::get((CollectionKey::new(*deployment, name), field.clone(), key.clone()))
    }

    fn verify_field_commitment(
        deployment: &DeploymentId,
        collection: &CollectionId,
        field: &BoundedName,
        key: &RecordKey,
        payload: &[u8],
    ) -> bool {
        match <Pallet<T> as PrivacyRegistry>::field_commitment(deployment, collection, field, key) {
            Some(held) => held == keys::commitment(payload),
            None => false,
        }
    }
}

impl<T: Config> SecureFieldStore for Pallet<T> {
    fn exists(deployment: &DeploymentId, collection: &CollectionId, field: &FieldName, key: &RecordKey) -> bool {
        let (Ok(collection), Ok(field)) = (name_of(collection.as_str()), name_of(field.as_str())) else {
            return false;
        };
        let slot = CollectionKey::new(*deployment, collection);
        let epoch = FieldKeyEpochs::<T>::get(&slot, &field);
        let held = if ActiveSealedBuffer::<T>::get(&slot, &field) {
            AlternateSealedFieldValues::<T>::get((slot, field, key.clone()))
        } else {
            SealedFieldValues::<T>::get((slot, field, key.clone()))
        };
        held.is_some_and(|(stored_epoch, _)| stored_epoch == epoch)
    }

    fn rotation_pending(deployment: &DeploymentId, collection: &CollectionId, field: &FieldName) -> bool {
        let (Ok(collection), Ok(field)) = (name_of(collection.as_str()), name_of(field.as_str())) else {
            return false;
        };
        SecureRotationEpoch::<T>::contains_key(CollectionKey::new(*deployment, collection), field)
    }

    fn is_field_encrypted(deployment: &DeploymentId, collection: &CollectionId, field: &FieldName) -> bool {
        let (Ok(collection), Ok(field)) = (name_of(collection.as_str()), name_of(field.as_str())) else {
            return false;
        };
        let slot = CollectionKey::new(*deployment, collection);
        SecureFieldClasses::<T>::get(&slot, &field)
            || FieldClasses::<T>::get(&slot, &field) == Some(PrivacyLevel::Encrypted)
    }

    fn store(deployment: &DeploymentId, write: &SealedFieldWrite) -> DispatchResult {
        ensure!(T::Records::read(deployment, &write.collection, &write.key).is_some(), Error::<T>::RecordAbsent);
        let collection = name_of(write.collection.as_str()).map_err(|_| Error::<T>::NameTooLong)?;
        let field = name_of(write.field.as_str()).map_err(|_| Error::<T>::NameTooLong)?;
        let slot = CollectionKey::new(*deployment, collection.clone());
        ensure!(
            SecureFieldClasses::<T>::get(&slot, &field)
                || FieldClasses::<T>::get(&slot, &field) == Some(PrivacyLevel::Encrypted),
            Error::<T>::SecureFieldRequired
        );
        ensure!(!SecureRotationEpoch::<T>::contains_key(&slot, &field), Error::<T>::SecureRotationState);
        ensure!(FieldKeyEpochs::<T>::get(&slot, &field) == write.epoch, Error::<T>::WrongFieldEpoch);
        for holder in FieldKeyHolders::<T>::get(&slot, &field).iter() {
            ensure!(FieldWrappedKeys::<T>::contains_key((slot.clone(), field.clone(), holder.clone(), write.epoch)),
                Error::<T>::SecureRotationEnvelopeMissing);
        }
        ensure!(write.sealed.len() >= SECURE_FIELD_MIN_BYTES && write.sealed[0] == 1, Error::<T>::SealedPayloadTooShort);
        let sealed: BoundedVec<u8, T::MaxPayloadBytes> = BoundedVec::try_from(write.sealed.clone())
            .map_err(|_| Error::<T>::SealedPayloadTooLarge)?;
        if ActiveSealedBuffer::<T>::get(&slot, &field) {
            AlternateSealedFieldValues::<T>::insert((slot, field.clone(), write.key.clone()), (write.epoch, sealed));
        } else {
            SealedFieldValues::<T>::insert((slot, field.clone(), write.key.clone()), (write.epoch, sealed));
        }
        Pallet::<T>::deposit_event(Event::SealedFieldStored {
            deployment: *deployment, collection, field, key: write.key.clone(), epoch: write.epoch,
        });
        Ok(())
    }

    fn remove(deployment: &DeploymentId, collection: &CollectionId, field: &FieldName, key: &RecordKey) -> DispatchResult {
        let collection = name_of(collection.as_str()).map_err(|_| Error::<T>::NameTooLong)?;
        let field = name_of(field.as_str()).map_err(|_| Error::<T>::NameTooLong)?;
        let slot = CollectionKey::new(*deployment, collection.clone());
        SealedFieldValues::<T>::remove((slot.clone(), field.clone(), key.clone()));
        AlternateSealedFieldValues::<T>::remove((slot.clone(), field.clone(), key.clone()));
        SecureRotationStagedGeneration::<T>::remove((slot, field.clone(), key.clone()));
        Pallet::<T>::deposit_event(Event::SealedFieldRemoved {
            deployment: *deployment, collection, field, key: key.clone(),
        });
        Ok(())
    }
}
