//! Derivation of the Access Manifest from a Blueprint action.
//!
//! A Blueprint action names the collections it reaches and the key expressions
//! it evaluates. The Execution Engine evaluates those expressions against the
//! transaction parameters at admission time. The result is the Access Manifest
//! the transaction carries into execution.
//!
//! Every node derives the same manifest from the same action and the same
//! parameters. Derivation reads no clock, no random source and no local state.
//!
//! The Blueprint crate carries the action type. That crate implements
//! [`DescribesAccess`] for its action type once the Actions section lands. The
//! consensus crate holds [`ActionDescription`] so the Execution Engine has a
//! settled shape to read in the meantime.

use std::collections::BTreeMap;

use super::manifest::{AccessManifest, CollectionAccess};
use super::{CollectionId, EngineError, KeyRange, TransactionClass};

/// One value bound to a transaction parameter.
///
/// The key encoding of each variant is fixed. Two nodes holding the same value
/// produce the same bytes.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum ParameterValue {
    /// Text, encoded as its bytes.
    Text(String),
    /// Raw bytes, carried through unchanged.
    Bytes(Vec<u8>),
    /// A whole number, encoded in sixteen big endian bytes with the sign bit
    /// flipped. Byte order then matches numeric order.
    Integer(i128),
    /// A truth value, encoded as one byte holding zero or one.
    Truth(bool),
    /// An identity, encoded as its thirty two bytes.
    Identity([u8; 32]),
}

impl ParameterValue {
    /// The key bytes this value contributes.
    pub fn key_bytes(&self) -> Vec<u8> {
        match self {
            ParameterValue::Text(text) => text.as_bytes().to_vec(),
            ParameterValue::Bytes(bytes) => bytes.clone(),
            ParameterValue::Integer(number) => {
                let mut raw = number.to_be_bytes();
                raw[0] ^= 0x80;
                raw.to_vec()
            }
            ParameterValue::Truth(truth) => vec![u8::from(*truth)],
            ParameterValue::Identity(identity) => identity.to_vec(),
        }
    }
}

/// The parameters one transaction carries.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct TransactionParameters {
    values: BTreeMap<String, ParameterValue>,
}

impl TransactionParameters {
    /// Start an empty parameter set.
    pub fn new() -> Self {
        TransactionParameters {
            values: BTreeMap::new(),
        }
    }

    /// Bind one parameter to one value.
    pub fn bind(mut self, name: &str, value: ParameterValue) -> Self {
        self.values.insert(name.to_string(), value);
        self
    }

    /// Bind one parameter to one value in place.
    pub fn set(&mut self, name: &str, value: ParameterValue) {
        self.values.insert(name.to_string(), value);
    }

    /// Read one parameter.
    pub fn get(&self, name: &str) -> Option<&ParameterValue> {
        self.values.get(name)
    }

    /// The number of bound parameters.
    pub fn len(&self) -> usize {
        self.values.len()
    }

    /// Report whether the set binds zero parameters.
    pub fn is_empty(&self) -> bool {
        self.values.is_empty()
    }
}

/// One part of a key expression.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum KeyPart {
    /// Fixed bytes written into the Blueprint action.
    Literal(Vec<u8>),
    /// The value of one named transaction parameter.
    Parameter(String),
}

/// A key expression taken from a Blueprint action.
///
/// The expression evaluates to one key span inside one collection.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum KeyExpression {
    /// One key, built by joining the parts in order.
    Exact(Vec<KeyPart>),
    /// Every key starting with the bytes the parts build.
    Prefix(Vec<KeyPart>),
    /// Every key of the collection.
    Whole,
}

impl KeyExpression {
    /// An expression naming one literal key.
    pub fn literal(key: &[u8]) -> Self {
        KeyExpression::Exact(vec![KeyPart::Literal(key.to_vec())])
    }

    /// An expression naming the value of one parameter.
    pub fn parameter(name: &str) -> Self {
        KeyExpression::Exact(vec![KeyPart::Parameter(name.to_string())])
    }

    /// Evaluate the expression against the transaction parameters.
    pub fn evaluate(
        &self,
        parameters: &TransactionParameters,
        action: &str,
        collection: &str,
    ) -> Result<KeyRange, EngineError> {
        match self {
            KeyExpression::Whole => Ok(KeyRange::Full),
            KeyExpression::Exact(parts) => {
                let bytes = join_parts(parts, parameters, action, collection)?;
                Ok(KeyRange::Exact(bytes))
            }
            KeyExpression::Prefix(parts) => {
                let bytes = join_parts(parts, parameters, action, collection)?;
                Ok(KeyRange::Prefix(bytes))
            }
        }
    }
}

fn join_parts(
    parts: &[KeyPart],
    parameters: &TransactionParameters,
    action: &str,
    collection: &str,
) -> Result<Vec<u8>, EngineError> {
    if parts.is_empty() {
        return Err(EngineError::KeyExpressionEmpty {
            action: action.to_string(),
            collection: collection.to_string(),
        });
    }
    let mut bytes = Vec::new();
    for part in parts {
        match part {
            KeyPart::Literal(literal) => bytes.extend_from_slice(literal),
            KeyPart::Parameter(name) => {
                let value = parameters
                    .get(name)
                    .ok_or_else(|| EngineError::ParameterAbsent {
                        parameter: name.clone(),
                        action: action.to_string(),
                    })?;
                bytes.extend_from_slice(&value.key_bytes());
            }
        }
    }
    Ok(bytes)
}

/// One collection an action reaches, with the key expression it evaluates.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct AccessSpec {
    /// The name of the collection the Blueprint action carries.
    pub collection: String,
    /// The key expression the action evaluates inside that collection.
    pub keys: KeyExpression,
}

impl AccessSpec {
    /// Describe one access.
    pub fn new(collection: &str, keys: KeyExpression) -> Self {
        AccessSpec {
            collection: collection.to_string(),
            keys,
        }
    }
}

/// The state access one Blueprint action declares.
///
/// The Blueprint crate produces this description from its Actions section. The
/// Execution Engine reads the description at admission time.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ActionDescription {
    /// The name the Blueprint gave the action.
    pub name: String,
    /// The class the action carries.
    pub class: TransactionClass,
    /// The collections and key expressions the action reads.
    pub reads: Vec<AccessSpec>,
    /// The collections and key expressions the action writes.
    pub writes: Vec<AccessSpec>,
}

impl ActionDescription {
    /// Describe one action.
    pub fn new(
        name: &str,
        class: TransactionClass,
        reads: Vec<AccessSpec>,
        writes: Vec<AccessSpec>,
    ) -> Self {
        ActionDescription {
            name: name.to_string(),
            class,
            reads,
            writes,
        }
    }
}

/// A Blueprint action that describes its state access.
///
/// The Blueprint crate implements this trait for its action type. The
/// Execution Engine then derives the manifest from any Blueprint action without
/// knowing the Blueprint type set.
pub trait DescribesAccess {
    /// The access description of this action.
    fn action_description(&self) -> ActionDescription;
}

impl DescribesAccess for ActionDescription {
    fn action_description(&self) -> ActionDescription {
        self.clone()
    }
}

/// Derive the Access Manifest of one transaction.
///
/// The derivation evaluates every key expression the action carries against the
/// transaction parameters. The result names the exact state the transaction
/// reaches. Two nodes holding the same action and the same parameters derive
/// the same manifest.
pub fn derive_manifest(
    action: &ActionDescription,
    parameters: &TransactionParameters,
) -> Result<AccessManifest, EngineError> {
    let mut manifest = AccessManifest::new(action.class);
    for spec in &action.reads {
        manifest.declare_read(evaluate_spec(spec, parameters, &action.name)?)?;
    }
    for spec in &action.writes {
        manifest.declare_write(evaluate_spec(spec, parameters, &action.name)?)?;
    }
    Ok(manifest)
}

/// Derive the Access Manifest from any type that describes its access.
pub fn derive_manifest_from<A: DescribesAccess>(
    action: &A,
    parameters: &TransactionParameters,
) -> Result<AccessManifest, EngineError> {
    derive_manifest(&action.action_description(), parameters)
}

fn evaluate_spec(
    spec: &AccessSpec,
    parameters: &TransactionParameters,
    action: &str,
) -> Result<CollectionAccess, EngineError> {
    let keys = spec.keys.evaluate(parameters, action, &spec.collection)?;
    Ok(CollectionAccess::new(
        CollectionId::from_name(&spec.collection),
        keys,
    ))
}

#[cfg(test)]
#[path = "manifest_derive_tests.rs"]
mod tests;
