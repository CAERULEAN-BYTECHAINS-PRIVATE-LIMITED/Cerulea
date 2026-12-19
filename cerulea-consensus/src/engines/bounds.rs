//! The gate every network-reachable message passes.
//!
//! A network-reachable path is any place where a Cerulea node turns bytes a
//! stranger sent into a value. A stranger chooses those bytes. The shared
//! primitives crate names the highest number of bytes each path carries and the
//! price a message of a given size costs. This module applies that table on the
//! node side.
//!
//! # The order of the two checks
//!
//! The size check runs first and reads the byte count alone. Refusing an
//! oversized message therefore costs one comparison. The price follows the size
//! and the caller pays it before the work starts. Nothing decodes until both
//! answers are in.
//!
//! # Why the price follows the size
//!
//! Earlier releases priced several paths at a fixed figure whatever the message
//! carried. One message could then carry thousands of items at the price of
//! one. A price that rises with the byte count removes that gap.

use crate::engines::EngineError;

pub use cerulea_primitives::bounds::{
    admit as admit_bytes, price, Admitted, BoundFault, MessagePath,
};

/// Check one message against the bound of its path.
///
/// The call takes the byte count alone, so a caller runs it before any
/// decoding. The call reports the price the caller pays where the message fits
/// inside the bound.
pub fn admit(path: MessagePath, bytes: usize) -> Result<Admitted, EngineError> {
    admit_bytes(path, bytes).map_err(|fault| EngineError::MessageAboveBound {
        detail: fault.plain_language(),
    })
}

/// Check one message and read it back, in that order.
///
/// The size check runs before the decoding, so an oversized message never
/// reaches the decoder.
pub fn admit_and_decode<T: codec::Decode>(
    path: MessagePath,
    bytes: &[u8],
) -> Result<(T, Admitted), EngineError> {
    let admitted = admit(path, bytes.len())?;
    let value = T::decode(&mut &bytes[..]).map_err(|reason| EngineError::MessageUnreadable {
        path: path.label(),
        detail: format!("{}", reason),
    })?;
    Ok((value, admitted))
}

#[cfg(test)]
#[path = "bounds_tests.rs"]
mod tests;
