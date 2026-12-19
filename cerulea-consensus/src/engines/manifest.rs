//! The Access Manifest.
//!
//! Every Cerulea transaction declares the state it reads and the state it
//! writes before execution begins. That declaration is the Access Manifest.
//! Cerulea derives the declaration from the Blueprint automatically. The person
//! who builds the deployment writes none of it.
//!
//! General Blockchains discover contract storage access by running the
//! contract. Blocks there execute in one serial pass and become irreversible as
//! one indivisible unit. Cerulea knows the access set ahead of execution. That
//! knowledge is what supports parallel execution and per-domain commitment.
//!
//! A manifest is a contract rather than a hint. Execution that reaches state
//! outside the manifest aborts that transaction.

use codec::{Decode, Encode};
use frame_support::traits::ConstU32;
use frame_support::BoundedVec;
use scale_info::TypeInfo;

use super::{CollectionId, EngineError, KeyRange, TransactionClass};

/// The highest number of collection accesses one side of a manifest carries.
///
/// An action that reaches past this limit splits into smaller actions.
pub const MAX_ACCESS: u32 = 64;

/// The highest number of bytes one key range carries.
pub const MAX_KEY_BYTES: usize = 128;

/// The bound the manifest lists carry.
pub type MaxAccess = ConstU32<MAX_ACCESS>;

/// Wildcard collection identifier used for non-Blueprint extrinsics that may touch
/// arbitrary runtime storage (`CHN-001`). Conflicts with every collection.
pub const WILDCARD_COLLECTION: CollectionId = CollectionId([0xff; 16]);

/// One collection and the span of keys a transaction touches inside it.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Encode, Decode, TypeInfo, Default)]
pub struct CollectionAccess {
    /// The collection the access names.
    pub collection: CollectionId,
    /// The span of keys the access touches.
    pub keys: KeyRange,
}

impl CollectionAccess {
    /// Declare an access over one collection and one key span.
    pub fn new(collection: CollectionId, keys: KeyRange) -> Self {
        CollectionAccess { collection, keys }
    }

    /// Declare an access over one key of one collection.
    pub fn exact(collection: CollectionId, key: &[u8]) -> Self {
        CollectionAccess {
            collection,
            keys: KeyRange::Exact(key.to_vec()),
        }
    }

    /// Declare an access over every key beneath a prefix.
    pub fn prefix(collection: CollectionId, prefix: &[u8]) -> Self {
        CollectionAccess {
            collection,
            keys: KeyRange::Prefix(prefix.to_vec()),
        }
    }

    /// Declare an access over a whole collection.
    pub fn full(collection: CollectionId) -> Self {
        CollectionAccess {
            collection,
            keys: KeyRange::Full,
        }
    }

    /// Report whether this access holds the given key of the given collection.
    pub fn covers(&self, collection: &CollectionId, key: &[u8]) -> bool {
        &self.collection == collection && self.keys.covers(key)
    }

    /// Report whether this access and another access share at least one key.
    pub fn overlaps(&self, other: &CollectionAccess) -> bool {
        (self.collection == WILDCARD_COLLECTION
            || other.collection == WILDCARD_COLLECTION
            || self.collection == other.collection)
            && self.keys.overlaps(&other.keys)
    }

    /// Check the key span against the byte limit.
    pub fn validate(&self) -> Result<(), EngineError> {
        let length = self.keys.byte_len();
        if length > MAX_KEY_BYTES {
            return Err(EngineError::KeyRangeTooLong {
                length,
                limit: MAX_KEY_BYTES,
            });
        }
        Ok(())
    }
}

/// The state one transaction declares before execution begins.
///
/// The manifest carries the collections read, the collections written, the key
/// spans touched inside each collection, and the transaction class. The
/// Execution Engine reads the write side to group transactions into conflict
/// domains. The manifest guard reads both sides during execution. The Assurance
/// Engine reads the class to pick the threshold.
#[derive(Clone, Debug, PartialEq, Eq, Encode, Decode, TypeInfo, Default)]
pub struct AccessManifest {
    /// The collections and key spans the transaction reads.
    pub reads: BoundedVec<CollectionAccess, MaxAccess>,
    /// The collections and key spans the transaction writes.
    pub writes: BoundedVec<CollectionAccess, MaxAccess>,
    /// The class the Blueprint action carries.
    pub class: TransactionClass,
}

impl AccessManifest {
    /// Start an empty manifest for one transaction class.
    pub fn new(class: TransactionClass) -> Self {
        AccessManifest {
            reads: BoundedVec::default(),
            writes: BoundedVec::default(),
            class,
        }
    }

    /// Build a manifest from two lists of accesses.
    ///
    /// The build fails where either list runs past the access limit or a key
    /// span runs past the byte limit.
    pub fn build(
        class: TransactionClass,
        reads: Vec<CollectionAccess>,
        writes: Vec<CollectionAccess>,
    ) -> Result<Self, EngineError> {
        let mut manifest = AccessManifest::new(class);
        for access in reads {
            manifest.declare_read(access)?;
        }
        for access in writes {
            manifest.declare_write(access)?;
        }
        Ok(manifest)
    }

    /// Add one read declaration.
    pub fn declare_read(&mut self, access: CollectionAccess) -> Result<(), EngineError> {
        access.validate()?;
        let count = self.reads.len();
        self.reads
            .try_push(access)
            .map_err(|_| EngineError::ManifestTooLarge {
                count: count.saturating_add(1),
                limit: MAX_ACCESS as usize,
            })
    }

    /// Add one write declaration.
    pub fn declare_write(&mut self, access: CollectionAccess) -> Result<(), EngineError> {
        access.validate()?;
        let count = self.writes.len();
        self.writes
            .try_push(access)
            .map_err(|_| EngineError::ManifestTooLarge {
                count: count.saturating_add(1),
                limit: MAX_ACCESS as usize,
            })
    }

    /// Report whether the manifest permits a read of the given key.
    ///
    /// A declared write permits a read of the same key. Execution reads a
    /// record before it replaces the record, so the write declaration carries
    /// the read with it.
    pub fn permits_read(&self, collection: &CollectionId, key: &[u8]) -> bool {
        self.reads
            .iter()
            .any(|access| access.covers(collection, key))
            || self.permits_write(collection, key)
    }

    /// Report whether the manifest permits a write of the given key.
    pub fn permits_write(&self, collection: &CollectionId, key: &[u8]) -> bool {
        self.writes
            .iter()
            .any(|access| access.covers(collection, key))
    }

    /// Report whether the written state of two manifests overlaps.
    ///
    /// The conflict domain partitioner joins two transactions into one domain
    /// where this check holds.
    pub fn writes_intersect(&self, other: &AccessManifest) -> bool {
        self.writes
            .iter()
            .any(|mine| other.writes.iter().any(|theirs| mine.overlaps(theirs)))
    }

    /// Report whether the written state of one manifest meets the read state of
    /// another manifest.
    ///
    /// A read that follows a write in the same block sees the written value.
    /// Two such transactions share one domain so the order stays settled.
    pub fn touches(&self, other: &AccessManifest) -> bool {
        if self.writes_intersect(other) {
            return true;
        }
        let write_meets_read = |writer: &AccessManifest, reader: &AccessManifest| {
            writer
                .writes
                .iter()
                .any(|write| reader.reads.iter().any(|read| write.overlaps(read)))
        };
        write_meets_read(self, other) || write_meets_read(other, self)
    }

    /// The collections this manifest writes.
    pub fn written_collections(&self) -> Vec<CollectionId> {
        let mut collections: Vec<CollectionId> =
            self.writes.iter().map(|access| access.collection).collect();
        collections.sort_unstable();
        collections.dedup();
        collections
    }

    /// The number of accesses the manifest declares across both sides.
    pub fn len(&self) -> usize {
        self.reads.len().saturating_add(self.writes.len())
    }

    /// Report whether the manifest declares zero accesses.
    pub fn is_empty(&self) -> bool {
        self.reads.is_empty() && self.writes.is_empty()
    }

    /// Check every declaration against the limits.
    pub fn validate(&self) -> Result<(), EngineError> {
        for access in self.reads.iter().chain(self.writes.iter()) {
            access.validate()?;
        }
        Ok(())
    }
}

/// A pending transaction that declares its state access ahead of execution.
///
/// The Execution Engine reads this declaration to group transactions into
/// conflict domains and to settle the order inside each domain.
pub trait DeclaresAccess {
    /// The hash of the transaction.
    ///
    /// The ordering step compares this value last, so two transactions that
    /// match on class and arrival still take a settled order.
    fn transaction_hash(&self) -> [u8; 32];

    /// The position the transaction took in the arrival queue.
    fn arrival_sequence(&self) -> u64;

    /// The Access Manifest the admission step derived.
    fn manifest(&self) -> &AccessManifest;

    /// The class the Blueprint action carries.
    fn class(&self) -> TransactionClass {
        self.manifest().class
    }
}

/// One pending transaction held for execution.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PendingTransaction {
    /// The hash of the transaction.
    pub hash: [u8; 32],
    /// The position the transaction took in the arrival queue.
    pub arrival: u64,
    /// The declaration the admission step derived.
    pub manifest: AccessManifest,
    /// The encoded transaction body the Execution Engine runs.
    pub body: Vec<u8>,
}

impl PendingTransaction {
    /// Hold one transaction for execution.
    pub fn new(hash: [u8; 32], arrival: u64, manifest: AccessManifest, body: Vec<u8>) -> Self {
        PendingTransaction {
            hash,
            arrival,
            manifest,
            body,
        }
    }
}

impl DeclaresAccess for PendingTransaction {
    fn transaction_hash(&self) -> [u8; 32] {
        self.hash
    }

    fn arrival_sequence(&self) -> u64 {
        self.arrival
    }

    fn manifest(&self) -> &AccessManifest {
        &self.manifest
    }
}

#[cfg(test)]
#[path = "manifest_tests.rs"]
mod tests;
