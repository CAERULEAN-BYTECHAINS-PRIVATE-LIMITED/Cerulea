use super::*;
use crate::engines::commit::collect::cast_vote;
use crate::CERULEA_KEY_TYPE;
use sp_keystore::testing::MemoryKeystore;
use sp_keystore::{Keystore, KeystorePtr};
use std::sync::Arc;

const SLOT: Slot = Slot(90);
const BLOCK: [u8; 32] = [21u8; 32];
const OPENS: u64 = 1_000;
const WINDOW: u64 = 900;

struct Network {
    keystores: Vec<KeystorePtr>,
    keys: Vec<ed25519::Public>,
    weights: Vec<TrustScore>,
    collector: SignatureCollector,
}

fn build(count: usize) -> Network {
    let mut keystores = Vec::new();
    let mut keys = Vec::new();
    for index in 0..count {
        let memory = MemoryKeystore::new();
        let key = memory
            .ed25519_generate_new(
                CERULEA_KEY_TYPE,
                Some(&format!("//Cerulea//aggregate//{}", index)),
            )
            .expect("the keystore generates a key");
        keystores.push(Arc::new(memory) as KeystorePtr);
        keys.push(key);
    }
    let set: Vec<(ed25519::Public, TrustScore)> = keys
        .iter()
        .map(|key| (*key, TrustScore::from_percent(50)))
        .collect();
    let collector = SignatureCollector::open(SLOT, BLOCK, &set, OPENS, WINDOW)
        .expect("the collector opens");
    // The collector sorts the set. The keystore list follows that order.
    let members = collector.members().to_vec();
    let mut ordered_stores = Vec::with_capacity(count);
    for member in &members {
        let position = keys
            .iter()
            .position(|key| key == member)
            .expect("the member sits in the set");
        ordered_stores.push(keystores[position].clone());
    }
    let weights = vec![TrustScore::from_percent(50); count];
    Network {
        keystores: ordered_stores,
        keys: members,
        weights,
        collector,
    }
}

fn sign_all(network: &mut Network, positions: &[usize]) {
    for position in positions {
        let vote = cast_vote(
            &network.keystores[*position],
            &network.keys[*position],
            SLOT,
            BLOCK,
        )
        .expect("the validator signs");
        network
            .collector
            .accept(vote, OPENS + 1)
            .expect("the vote lands");
    }
}

#[test]
fn the_envelope_carries_one_bit_per_member_and_one_signature_per_signer() {
    let mut network = build(9);
    sign_all(&mut network, &[0, 2, 5]);
    let envelope =
        AggregateSignature::assemble(&network.collector).expect("the envelope assembles");
    assert_eq!(envelope.signers.len(), 9);
    assert_eq!(envelope.signers.count(), 3);
    assert_eq!(envelope.signer_count(), 3);
    assert_eq!(envelope.signers.positions(), vec![0, 2, 5]);
    envelope
        .verify(&network.keys)
        .expect("the envelope checks out");
}

#[test]
fn the_envelope_verifies_against_the_validator_set_alone() {
    let mut network = build(6);
    sign_all(&mut network, &[0, 1, 2, 3, 4, 5]);
    let envelope =
        AggregateSignature::assemble(&network.collector).expect("the envelope assembles");
    assert!(envelope.verify(&network.keys).is_ok());
    assert_eq!(envelope.signed_weight(&network.weights), 6 * 500_000u128);
}

#[test]
fn a_changed_signature_is_rejected() {
    let mut network = build(5);
    sign_all(&mut network, &[0, 1, 2]);
    let mut envelope =
        AggregateSignature::assemble(&network.collector).expect("the envelope assembles");
    envelope.signatures[1] = ed25519::Signature::from_raw([4u8; 64]);
    let error = envelope
        .verify(&network.keys)
        .expect_err("a changed signature fails");
    assert!(matches!(
        error,
        EngineError::AggregateSignatureRejected { position: 1 }
    ));
    assert!(error.to_string().contains("Fix:"));
}

#[test]
fn a_bitmap_naming_more_signers_than_the_envelope_carries_is_rejected() {
    let mut network = build(5);
    sign_all(&mut network, &[0, 1]);
    let mut envelope =
        AggregateSignature::assemble(&network.collector).expect("the envelope assembles");
    envelope.signers.set(4).expect("the position sits inside");
    let error = envelope
        .verify(&network.keys)
        .expect_err("a count mismatch fails");
    assert_eq!(
        error,
        EngineError::AggregateCountMismatch {
            named: 3,
            carried: 2
        }
    );
}

#[test]
fn a_bitmap_sized_for_another_set_is_rejected() {
    let mut network = build(5);
    sign_all(&mut network, &[0]);
    let envelope =
        AggregateSignature::assemble(&network.collector).expect("the envelope assembles");
    let error = envelope
        .verify(&network.keys[..4])
        .expect_err("a bitmap sized for another set fails");
    assert_eq!(error, EngineError::AggregateBitmapMalformed);
}

#[test]
fn a_bitmap_holding_a_bit_past_the_set_is_rejected() {
    let mut network = build(5);
    sign_all(&mut network, &[0]);
    let mut envelope =
        AggregateSignature::assemble(&network.collector).expect("the envelope assembles");
    // Position five sits past the five member set and the check catches it.
    envelope.signers.bits[0] |= 1u8 << 5;
    assert!(!envelope.signers.well_formed());
    assert_eq!(
        envelope.verify(&network.keys).expect_err("the check fails"),
        EngineError::AggregateBitmapMalformed
    );
}

#[test]
fn an_unknown_scheme_is_rejected() {
    let mut network = build(3);
    sign_all(&mut network, &[0]);
    let mut envelope =
        AggregateSignature::assemble(&network.collector).expect("the envelope assembles");
    envelope.scheme = 9;
    assert_eq!(
        envelope.verify(&network.keys).expect_err("the check fails"),
        EngineError::AggregateSchemeUnknown { scheme: 9 }
    );
}

#[test]
fn the_envelope_round_trips_through_the_block_header_digest() {
    let mut network = build(7);
    sign_all(&mut network, &[1, 3, 6]);
    let envelope =
        AggregateSignature::assemble(&network.collector).expect("the envelope assembles");
    let mut digest = Digest::default();
    digest.push(envelope.digest_item());
    let read = AggregateSignature::from_digest(&digest).expect("the header carries it");
    assert_eq!(read, envelope);
    read.verify(&network.keys).expect("the envelope checks out");
    assert!(Digest::default().logs().is_empty());
    assert!(AggregateSignature::from_digest(&Digest::default()).is_none());
}

#[test]
fn the_envelope_carries_no_public_key() {
    let mut network = build(8);
    sign_all(&mut network, &[0, 1, 2, 3, 4, 5, 6, 7]);
    let envelope =
        AggregateSignature::assemble(&network.collector).expect("the envelope assembles");
    let bytes = envelope.encode();
    for key in &network.keys {
        assert!(
            !bytes.windows(32).any(|window| window == key.0),
            "the wire form carries no public key"
        );
    }
    // Sixty four bytes per signer plus one byte of bitmap for eight members.
    assert!(envelope.encoded_len() < 64 * 8 + 128);
}

#[test]
fn a_bitmap_reads_back_every_position_it_holds() {
    let mut bitmap = SignerBitmap::new(20);
    assert_eq!(bitmap.len(), 20);
    assert!(!bitmap.is_empty());
    assert_eq!(bitmap.count(), 0);
    for position in [0usize, 7, 8, 19] {
        bitmap.set(position).expect("the position sits inside");
    }
    assert_eq!(bitmap.positions(), vec![0, 7, 8, 19]);
    assert_eq!(bitmap.count(), 4);
    assert!(bitmap.holds(19));
    assert!(!bitmap.holds(18));
    assert!(!bitmap.holds(20));
    assert!(bitmap.well_formed());
    assert!(SignerBitmap::new(0).is_empty());
}

#[test]
fn a_truncated_bitmap_cannot_panic_on_access() {
    let mut bitmap = SignerBitmap {
        members: 8,
        bits: vec![],
    };
    assert!(!bitmap.holds(0));
    assert!(matches!(
        bitmap.set(0),
        Err(EngineError::AggregateBitmapMalformed)
    ));
    assert!(!bitmap.well_formed());
}

#[test]
fn a_position_outside_the_bitmap_names_the_fix() {
    let mut bitmap = SignerBitmap::new(4);
    let error = bitmap.set(4).expect_err("the position sits outside");
    assert_eq!(
        error,
        EngineError::BitmapPositionOutside {
            position: 4,
            members: 4
        }
    );
    assert!(error.to_string().contains("Fix:"));
}

#[test]
fn a_bitmap_round_trips_through_scale() {
    let mut bitmap = SignerBitmap::new(11);
    bitmap.set(3).expect("the position sits inside");
    bitmap.set(10).expect("the position sits inside");
    let bytes = bitmap.encode();
    let back = SignerBitmap::decode(&mut &bytes[..]).expect("the encoding decodes");
    assert_eq!(back, bitmap);
    assert_eq!(back.positions(), vec![3, 10]);
}

fn build_bls_network(count: usize, percent: u8) -> (Vec<crate::engines::commit::collect::BlsSecretKey>, Vec<BlsPublicKey>, BlsSignatureCollector) {
    use crate::engines::commit::collect::BlsSecretKey;
    let mut secrets = Vec::with_capacity(count);
    let mut set = Vec::with_capacity(count);
    for index in 0..count {
        let mut seed = [0u8; 32];
        seed[..8].copy_from_slice(&(index as u64 + 1).to_le_bytes());
        seed[8..16].copy_from_slice(b"ceru-bls");
        let (sk, pk) = BlsSecretKey::from_seed(&seed).expect("BLS keygen succeeds");
        secrets.push(sk);
        set.push((pk, TrustScore::from_percent(percent)));
    }
    let collector = BlsSignatureCollector::open(SLOT, BLOCK, &set, OPENS, WINDOW)
        .expect("BLS collector opens");
    let members = collector.members().to_vec();
    // Reorder secrets to match the collector's canonical sorted member order.
    let ordered_secrets = members
        .iter()
        .map(|pk| {
            secrets
                .iter()
                .find(|sk| &sk.public_key() == pk)
                .expect("secret exists for member")
                .clone()
        })
        .collect();
    (ordered_secrets, members, collector)
}

#[test]
fn bls_aggregate_signature_has_constant_96_byte_payload_regardless_of_signers() {
    use crate::engines::commit::collect::cast_bls_vote;
    for count in [1usize, 4, 32] {
        let (secrets, members, mut collector) = build_bls_network(count, 50);
        for sk in &secrets {
            let vote = cast_bls_vote(sk, SLOT, BLOCK);
            collector
                .accept(vote, OPENS + 10)
                .expect("BLS vote admitted");
        }
        let agg = AggregateSignature::assemble_bls(&collector)
            .expect("BLS aggregate assembles");
        assert_eq!(agg.scheme, SCHEME_BLS_V2);
        assert!(agg.signatures.is_empty());
        assert!(agg.bls_aggregate.is_some());
        assert_eq!(agg.bls_aggregate.unwrap().len(), BLS_SIGNATURE_BYTES);
        assert_eq!(agg.signer_count(), count);
        agg.verify_bls(&members).expect("BLS aggregate verifies");
        // Fixed 96-byte signature + header + bitmap (~ceil(count/8))
        assert!(
            agg.encoded_len() <= 160 + count.div_ceil(8),
            "encoded len {} exceeded O(1) signature bound for {} signers",
            agg.encoded_len(),
            count
        );
    }
}

#[test]
fn bls_aggregate_rejects_tampered_sig_wrong_slot_and_non_member_bitmap() {
    use crate::engines::commit::collect::cast_bls_vote;
    let (secrets, members, mut collector) = build_bls_network(5, 50);
    for sk in &secrets[..3] {
        collector
            .accept(cast_bls_vote(sk, SLOT, BLOCK), OPENS + 5)
            .expect("vote admitted");
    }
    let mut agg = AggregateSignature::assemble_bls(&collector).expect("assembles");
    assert!(agg.verify_bls(&members).is_ok());

    // Digest & SCALE round-trip
    let digest = Digest {
        logs: vec![agg.digest_item()],
    };
    let decoded = AggregateSignature::from_digest(&digest).expect("decodes from digest");
    assert_eq!(decoded, agg);
    assert!(decoded.verify_bls(&members).is_ok());

    // Tamper signature byte -> rejected
    let mut tampered = agg.clone();
    tampered.bls_aggregate.as_mut().unwrap()[0] ^= 0xFF;
    assert!(matches!(
        tampered.verify_bls(&members),
        Err(EngineError::AggregateSignatureRejected { .. })
    ));

    // Wrong slot -> rejected
    let mut wrong_slot = agg.clone();
    wrong_slot.slot = Slot(SLOT.0 + 1);
    assert!(matches!(
        wrong_slot.verify_bls(&members),
        Err(EngineError::AggregateSignatureRejected { .. })
    ));

    // Bitmap claiming a non-member (wrong length) -> AggregateBitmapMalformed
    agg.signers = SignerBitmap::new(members.len() + 1);
    assert_eq!(
        agg.verify_bls(&members),
        Err(EngineError::AggregateBitmapMalformed)
    );
}
