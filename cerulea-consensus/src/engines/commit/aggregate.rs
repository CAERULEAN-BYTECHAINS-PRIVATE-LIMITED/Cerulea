//! Signature aggregation and the signer bitmap.
//!
//! The author combines the signatures it collected into one envelope and places
//! the envelope in the block. The envelope carries a bitmap naming the signers
//! by position in the validator set, and the signatures in that same position
//! order. No public key travels with the envelope. Every node recovers the
//! signer keys from the validator set it already holds.
//!
//! # Why an envelope rather than one fixed-size signature
//!
//! A scheme that folds many signatures into one value of fixed size needs
//! pairing friendly curves. The dependency set carries that curve behind an
//! experimental flag that stays off. Cerulea therefore ships a compact envelope
//! over the signature scheme the specification names.
//!
//! The security of the envelope rests on the same assumption as one signature.
//! Each signature verifies on its own against the public key recovered by
//! position. A forged envelope needs a forged signature, so the envelope
//! inherits unforgeability from the underlying scheme and adds no new
//! assumption. The envelope also drops every public key from the wire, which
//! holds the size to sixty four bytes per signer plus one bit per set member.
//!
//! The envelope carries a scheme number. A later release adds a folded
//! signature under a second scheme number and both forms decode.

use codec::{Decode, Encode};
use scale_info::TypeInfo;
use sp_core::ed25519;
use sp_runtime::generic::{Digest, DigestItem};

use super::collect::{
    vote_payload, BlsPublicKey, BlsSignatureCollector, SignatureCollector, BLS_SIGNATURE_BYTES,
    BLS_VOTE_DST,
};
use crate::engines::{EngineError, Slot, TrustScore};
use crate::CERULEA_COMMIT_ENGINE_ID;

/// The scheme number of the compact envelope over the named signature scheme.
pub const SCHEME_ENVELOPE_V1: u8 = 1;

/// The scheme number of the fixed-size BLS12-381 aggregate signature.
pub const SCHEME_BLS_V2: u8 = 2;

/// A bitmap naming the signers by position in the validator set.
///
/// Position zero sits in the lowest bit of the first byte. Position eight sits
/// in the lowest bit of the second byte.
#[derive(Clone, Debug, PartialEq, Eq, Encode, Decode, TypeInfo, Default)]
pub struct SignerBitmap {
    /// The number of positions the bitmap covers.
    members: u32,
    /// The bits, packed eight to a byte.
    bits: Vec<u8>,
}

impl SignerBitmap {
    /// Build an empty bitmap covering the given number of positions.
    pub fn new(members: usize) -> Self {
        SignerBitmap {
            members: members as u32,
            bits: vec![0u8; members.div_ceil(8)],
        }
    }

    /// The number of positions the bitmap covers.
    pub fn len(&self) -> usize {
        self.members as usize
    }

    /// Report whether the bitmap covers zero positions.
    pub fn is_empty(&self) -> bool {
        self.members == 0
    }

    /// Mark one position as a signer.
    ///
    /// A position outside the bitmap reports a problem.
    pub fn set(&mut self, position: usize) -> Result<(), EngineError> {
        if position >= self.len() {
            return Err(EngineError::BitmapPositionOutside {
                position,
                members: self.len(),
            });
        }
        let byte = self
            .bits
            .get_mut(position / 8)
            .ok_or(EngineError::AggregateBitmapMalformed)?;
        *byte |= 1u8 << (position % 8);
        Ok(())
    }

    /// Report whether one position signed.
    pub fn holds(&self, position: usize) -> bool {
        if position >= self.len() {
            return false;
        }
        self.bits
            .get(position / 8)
            .is_some_and(|byte| byte & (1u8 << (position % 8)) != 0)
    }

    /// The signer positions, in ascending order.
    pub fn positions(&self) -> Vec<usize> {
        (0..self.len()).filter(|index| self.holds(*index)).collect()
    }

    /// The number of signers the bitmap names.
    pub fn count(&self) -> usize {
        self.bits
            .iter()
            .map(|byte| byte.count_ones() as usize)
            .sum()
    }

    /// Report whether the bitmap holds a bit past the covered positions.
    ///
    /// A bitmap arriving from the network passes this check before use.
    pub fn well_formed(&self) -> bool {
        if self.bits.len() != self.len().div_ceil(8) {
            return false;
        }
        let spare = self.bits.len() * 8 - self.len();
        if spare == 0 {
            return true;
        }
        match self.bits.last() {
            Some(last) => (last >> (8 - spare)) == 0,
            None => true,
        }
    }
}

/// The aggregate of every signature the author collected.
#[derive(Clone, Debug, PartialEq, Eq, Encode, Decode, TypeInfo)]
pub struct AggregateSignature {
    /// The scheme the envelope carries.
    pub scheme: u8,
    /// The slot the block serves.
    pub slot: Slot,
    /// The hash of the block the signers accepted.
    pub block_hash: [u8; 32],
    /// The signers, named by position in the validator set.
    pub signers: SignerBitmap,
    /// The signatures, in signer position order (used by `SCHEME_ENVELOPE_V1`).
    pub signatures: Vec<ed25519::Signature>,
    /// The single fixed-size 96-byte BLS12-381 aggregate signature (used by `SCHEME_BLS_V2`).
    pub bls_aggregate: Option<[u8; BLS_SIGNATURE_BYTES]>,
}

impl AggregateSignature {
    /// Combine the signatures one collector gathered under `SCHEME_ENVELOPE_V1`.
    pub fn assemble(collector: &SignatureCollector) -> Result<Self, EngineError> {
        let mut signers = SignerBitmap::new(collector.member_count());
        let mut signatures = Vec::with_capacity(collector.signer_count());
        for (position, vote) in collector
            .signer_positions()
            .into_iter()
            .zip(collector.votes())
        {
            signers.set(position)?;
            signatures.push(vote.signature);
        }
        Ok(AggregateSignature {
            scheme: SCHEME_ENVELOPE_V1,
            slot: collector.slot(),
            block_hash: collector.block_hash(),
            signers,
            signatures,
            bls_aggregate: None,
        })
    }

    /// Combine all BLS12-381 votes gathered by `collector` into a single
    /// fixed-size 96-byte aggregate signature under `SCHEME_BLS_V2`.
    pub fn assemble_bls(collector: &BlsSignatureCollector) -> Result<Self, EngineError> {
        let mut signers = SignerBitmap::new(collector.member_count());
        let mut parsed_sigs = Vec::with_capacity(collector.signer_count());
        for (position, vote) in collector
            .signer_positions()
            .into_iter()
            .zip(collector.votes())
        {
            signers.set(position)?;
            let sig = blst::min_pk::Signature::from_bytes(&vote.signature).map_err(|_| {
                EngineError::AggregateSignatureRejected { position }
            })?;
            parsed_sigs.push(sig);
        }
        if parsed_sigs.is_empty() {
            return Err(EngineError::AggregateCountMismatch {
                named: 0,
                carried: 0,
            });
        }
        let sig_refs: Vec<&blst::min_pk::Signature> = parsed_sigs.iter().collect();
        let agg = blst::min_pk::AggregateSignature::aggregate(&sig_refs, true).map_err(|_| {
            EngineError::AggregateSignatureRejected { position: 0 }
        })?;
        Ok(AggregateSignature {
            scheme: SCHEME_BLS_V2,
            slot: collector.slot(),
            block_hash: collector.block_hash(),
            signers,
            signatures: Vec::new(),
            bls_aggregate: Some(agg.to_signature().to_bytes()),
        })
    }

    /// The number of signers the aggregate carries.
    pub fn signer_count(&self) -> usize {
        if self.scheme == SCHEME_BLS_V2 {
            self.signers.count()
        } else {
            self.signatures.len()
        }
    }

    /// The bytes the envelope occupies on the wire.
    pub fn encoded_len(&self) -> usize {
        self.encode().len()
    }

    /// The fixed-size wire footprint of a SCHEME_BLS_V2 aggregate payload
    /// (96-byte BLS12-381 signature plus packed signer bitmap bytes).
    pub fn bls_wire_footprint(&self) -> Option<usize> {
        if self.scheme == SCHEME_BLS_V2 && self.bls_aggregate.is_some() {
            Some(BLS_SIGNATURE_BYTES + self.signers.bits.len())
        } else {
            None
        }
    }

    /// Check the envelope against the validator set.
    ///
    /// The set arrives in the same order the collector held. Each signature
    /// verifies against the key recovered by position.
    pub fn verify(&self, members: &[ed25519::Public]) -> Result<(), EngineError> {
        if self.scheme != SCHEME_ENVELOPE_V1 {
            return Err(EngineError::AggregateSchemeUnknown {
                scheme: self.scheme,
            });
        }
        if self.signers.len() != members.len() || !self.signers.well_formed() {
            return Err(EngineError::AggregateBitmapMalformed);
        }
        let positions = self.signers.positions();
        if positions.len() != self.signatures.len() {
            return Err(EngineError::AggregateCountMismatch {
                named: positions.len(),
                carried: self.signatures.len(),
            });
        }
        let payload = vote_payload(self.slot, &self.block_hash);
        for (position, signature) in positions.iter().zip(self.signatures.iter()) {
            let key = &members[*position];
            if !sp_io::crypto::ed25519_verify(signature, &payload, key) {
                return Err(EngineError::AggregateSignatureRejected {
                    position: *position,
                });
            }
        }
        Ok(())
    }

    /// Verify a `SCHEME_BLS_V2` fixed-size BLS12-381 aggregate signature against
    /// the ordered validator BLS public keys.
    pub fn verify_bls(&self, members: &[BlsPublicKey]) -> Result<(), EngineError> {
        if self.scheme != SCHEME_BLS_V2 {
            return Err(EngineError::AggregateSchemeUnknown {
                scheme: self.scheme,
            });
        }
        if self.signers.len() != members.len() || !self.signers.well_formed() {
            return Err(EngineError::AggregateBitmapMalformed);
        }
        if !self.signatures.is_empty() {
            return Err(EngineError::AggregateCountMismatch {
                named: self.signers.count(),
                carried: self.signatures.len(),
            });
        }
        let raw_sig = self
            .bls_aggregate
            .as_ref()
            .ok_or(EngineError::AggregateSignatureRejected { position: 0 })?;
        let positions = self.signers.positions();
        if positions.is_empty() {
            return Err(EngineError::AggregateCountMismatch {
                named: 0,
                carried: 1,
            });
        }
        let agg_sig = blst::min_pk::Signature::from_bytes(raw_sig)
            .map_err(|_| EngineError::AggregateSignatureRejected { position: 0 })?;
        let mut pks = Vec::with_capacity(positions.len());
        for &position in &positions {
            let pk = blst::min_pk::PublicKey::from_bytes(&members[position][..])
                .map_err(|_| EngineError::AggregateSignatureRejected { position })?;
            pks.push(pk);
        }
        let pk_refs: Vec<&blst::min_pk::PublicKey> = pks.iter().collect();
        let agg_pk = blst::min_pk::AggregatePublicKey::aggregate(&pk_refs, true)
            .map_err(|_| EngineError::AggregateSignatureRejected { position: 0 })?;
        let payload = vote_payload(self.slot, &self.block_hash);
        if agg_sig.verify(
            true,
            &payload,
            BLS_VOTE_DST,
            &[],
            &agg_pk.to_public_key(),
            true,
        ) == blst::BLST_ERROR::BLST_SUCCESS
        {
            Ok(())
        } else {
            Err(EngineError::AggregateSignatureRejected {
                position: positions[0],
            })
        }
    }

    /// The Trust Score weight the signers carry.
    ///
    /// The weights arrive in the same order the collector held.
    pub fn signed_weight(&self, weights: &[TrustScore]) -> u128 {
        self.signers
            .positions()
            .into_iter()
            .filter_map(|position| weights.get(position))
            .map(|weight| weight.weight())
            .sum()
    }

    /// The digest item the block header carries.
    pub fn digest_item(&self) -> DigestItem {
        DigestItem::Consensus(CERULEA_COMMIT_ENGINE_ID, self.encode())
    }

    /// Read the envelope out of a block header digest.
    pub fn from_digest(digest: &Digest) -> Option<AggregateSignature> {
        digest.logs().iter().find_map(|item| match item {
            DigestItem::Consensus(engine, payload) if *engine == CERULEA_COMMIT_ENGINE_ID => {
                AggregateSignature::decode(&mut &payload[..]).ok()
            }
            _ => None,
        })
    }
}

#[cfg(test)]
#[path = "aggregate_tests.rs"]
mod tests;
