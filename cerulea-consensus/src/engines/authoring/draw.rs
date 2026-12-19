//! The verifiable random draw for slot committees.
//!
//! Each slot every eligible validator evaluates a verifiable random function
//! over the slot seed and its own key. A verifiable random function produces a
//! random value together with a proof. Anyone checks the proof with the public
//! key alone. The private key never leaves the node.
//!
//! Three properties follow. The output looks random to every observer, so a
//! targeted attack on the next author has nothing to aim at. The output is
//! fixed by the seed and the key, so every node computes the same committee
//! from the same block. The proof travels with the claim, so a validator that
//! states an output it never produced fails the check.
//!
//! The draw uses the sr25519 verifiable random function carried by the
//! dependency set. The transcript mixes the slot number and the slot seed under
//! a Cerulea label, so a draw from one deployment carries no meaning in
//! another.

use codec::{Decode, Encode};
use sp_core::crypto::{VrfPublic, VrfSecret};
use sp_core::sr25519::vrf::{VrfPreOutput, VrfSignData, VrfSignature, VrfTranscript};
use sp_core::sr25519::{Pair, Public};
use sp_core::Pair as PairTrait;
use sp_keystore::KeystorePtr;

use crate::engines::{EngineError, Slot, SlotSeed};
use crate::CERULEA_DRAW_KEY_TYPE;

/// The label of the Cerulea draw transcript.
///
/// The shared primitives crate owns the label. The node and the pallet set read
/// the same value, so a draw made on one side checks on the other.
pub const DRAW_LABEL: &[u8] = cerulea_primitives::DRAW_LABEL;

/// The context the draw output bytes are taken under.
pub const DRAW_OUTPUT_CONTEXT: &[u8] = cerulea_primitives::DRAW_OUTPUT_CONTEXT;

/// The domain of the slot number inside the transcript.
pub const SLOT_DOMAIN: &[u8] = b"slot";

/// The domain of the slot seed inside the transcript.
pub const SEED_DOMAIN: &[u8] = b"seed";

/// The separator mixed into every derived slot seed.
pub const SEED_DERIVATION_DOMAIN: &[u8] = cerulea_primitives::SEED_DERIVATION_DOMAIN;

/// Derive the seed of one slot from the parent block hash.
///
/// Every node holds the parent hash and the slot number, so every node derives
/// the same seed without coordination. A new parent gives a new seed, so the
/// committee of the next slot stays unpredictable. The shared primitives crate
/// carries the derivation, so the runtime reaches the same seed.
pub fn derive_slot_seed(parent_hash: &[u8], slot: Slot) -> SlotSeed {
    SlotSeed(cerulea_primitives::derive_slot_seed(parent_hash, slot.0))
}

/// Produce the epoch draw of one validator holding its key in the keystore.
///
/// Each active validator publishes one draw per epoch. The draw covers the
/// epoch number alone, so a validator publishes in good time before the epoch
/// opens. The chain checks the proof once at publication and stores the output.
/// The committee of each slot then mixes that output with the slot seed.
pub fn epoch_draw_from_keystore(
    keystore: &KeystorePtr,
    validator: &Public,
    epoch: u32,
) -> Result<VrfSignature, EngineError> {
    let data = cerulea_primitives::epoch_draw_sign_data(epoch);
    keystore
        .sr25519_vrf_sign(CERULEA_DRAW_KEY_TYPE, validator, &data)
        .map_err(|reason| EngineError::KeystoreRefused {
            detail: format!("{:?}", reason),
        })?
        .ok_or(EngineError::DrawKeyAbsent)
}

/// Produce the epoch draw of one validator holding its key pair.
pub fn epoch_draw(pair: &Pair, epoch: u32) -> VrfSignature {
    pair.vrf_sign(&cerulea_primitives::epoch_draw_sign_data(epoch))
}

/// Check one published epoch draw and read its output.
///
/// The check reads the validator draw key alone. A proof that fails the check
/// reports a problem. The fix is to publish a draw made with the registered
/// draw key.
pub fn verify_epoch_draw(
    validator: &Public,
    epoch: u32,
    signature: &VrfSignature,
) -> Result<[u8; 32], EngineError> {
    cerulea_primitives::verify_epoch_draw(validator, epoch, signature)
        .ok_or(EngineError::DrawProofRejected { slot: epoch as u64 })
}

/// The input of one slot draw.
///
/// Every node builds the same input for one slot from chain state.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Encode, Decode)]
pub struct DrawInput {
    /// The slot the draw serves.
    pub slot: Slot,
    /// The seed of that slot.
    pub seed: SlotSeed,
}

impl DrawInput {
    /// Build the input of one slot draw.
    pub fn new(slot: Slot, seed: SlotSeed) -> Self {
        DrawInput { slot, seed }
    }

    /// The transcript the draw signs.
    pub fn transcript(&self) -> VrfTranscript {
        let slot_bytes = self.slot.0.to_be_bytes();
        VrfTranscript::new(
            DRAW_LABEL,
            &[
                (SLOT_DOMAIN, &slot_bytes[..]),
                (SEED_DOMAIN, &self.seed.0[..]),
            ],
        )
    }

    /// The signing data the draw signs.
    pub fn sign_data(&self) -> VrfSignData {
        VrfSignData::new(self.transcript())
    }
}

/// The proof that one validator produced one draw output.
///
/// The proof travels with the block and with the committee claim. Every node
/// checks the proof against the validator public key.
#[derive(Clone, Debug, PartialEq, Eq, Encode, Decode)]
pub struct DrawProof(pub VrfSignature);

/// One draw result.
#[derive(Clone, Debug, PartialEq, Eq, Encode, Decode)]
pub struct DrawResult {
    /// The validator that produced the draw.
    pub validator: Public,
    /// The thirty two output bytes of the draw.
    pub output: [u8; 32],
    /// The proof anyone checks with the validator public key.
    pub proof: DrawProof,
}

impl DrawResult {
    /// The draw output read as a number.
    ///
    /// The first sixteen bytes read as one big endian number. A lower number
    /// wins a lower committee rank.
    pub fn value(&self) -> u128 {
        draw_value(&self.output)
    }
}

/// Read a draw output as a number.
///
/// The shared primitives crate carries the reading, so the runtime reaches the
/// same number.
pub fn draw_value(output: &[u8; 32]) -> u128 {
    cerulea_primitives::draw_value(output)
}

/// Produce the draw of one validator holding its key pair.
///
/// Block production on a node holding its key in memory calls this. A node
/// holding its key in the keystore calls [`draw_from_keystore`].
pub fn draw(pair: &Pair, input: &DrawInput) -> DrawResult {
    let data = input.sign_data();
    let signature = pair.vrf_sign(&data);
    let output = pair.make_bytes::<32>(DRAW_OUTPUT_CONTEXT, &input.transcript());
    DrawResult {
        validator: pair.public(),
        output,
        proof: DrawProof(signature),
    }
}

/// Produce the draw of one validator holding its key in the node keystore.
///
/// The private key stays inside the keystore. The call reports a problem where
/// the keystore holds no key for this validator.
pub fn draw_from_keystore(
    keystore: &KeystorePtr,
    validator: &Public,
    input: &DrawInput,
) -> Result<DrawResult, EngineError> {
    let data = input.sign_data();
    let signature = keystore
        .sr25519_vrf_sign(CERULEA_DRAW_KEY_TYPE, validator, &data)
        .map_err(|reason| EngineError::KeystoreRefused {
            detail: format!("{:?}", reason),
        })?
        .ok_or(EngineError::DrawKeyAbsent)?;
    let output = output_bytes(validator, input, &signature.pre_output)?;
    Ok(DrawResult {
        validator: *validator,
        output,
        proof: DrawProof(signature),
    })
}

/// Check one draw and read its output.
///
/// The check needs the validator public key alone. A proof that fails the check
/// reports a problem and the claimed output is discarded.
pub fn verify_draw(
    validator: &Public,
    input: &DrawInput,
    proof: &DrawProof,
) -> Result<[u8; 32], EngineError> {
    let data = input.sign_data();
    if !validator.vrf_verify(&data, &proof.0) {
        return Err(EngineError::DrawProofRejected { slot: input.slot.0 });
    }
    output_bytes(validator, input, &proof.0.pre_output)
}

/// Check one draw result against its own claimed output.
pub fn verify_result(input: &DrawInput, result: &DrawResult) -> Result<(), EngineError> {
    let output = verify_draw(&result.validator, input, &result.proof)?;
    if output != result.output {
        return Err(EngineError::DrawOutputMismatch { slot: input.slot.0 });
    }
    Ok(())
}

fn output_bytes(
    validator: &Public,
    input: &DrawInput,
    pre_output: &VrfPreOutput,
) -> Result<[u8; 32], EngineError> {
    validator
        .make_bytes::<32>(DRAW_OUTPUT_CONTEXT, &input.transcript(), pre_output)
        .map_err(|reason| EngineError::DrawOutputUnreadable {
            detail: format!("{:?}", reason),
        })
}

#[cfg(test)]
#[path = "draw_tests.rs"]
mod tests;
