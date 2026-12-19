//! Peer diversity against the eclipse attack.
//!
//! An eclipse attack isolates a node behind attacker-controlled peers. Every
//! block, every vote and every transaction the node sees then comes from one
//! party. The node keeps following its own rules and still reaches a false view
//! of the network, so authoring from that node harms the chain.
//!
//! Address diversity raises the cost of that isolation. An attacker holding one
//! network range fills a peer set from that range alone. Counting the distinct
//! address prefixes of the peer set turns that into a number the node checks.
//!
//! # What the peer set enforces
//!
//! 1. **A minimum peer count.** A node with too few peers sees too little of
//!    the network.
//! 2. **A minimum count of distinct address prefixes.** Peers from one range
//!    count once. An attacker therefore needs addresses across several ranges.
//! 3. **The validator allow-list on a private chain.** A private chain names
//!    the validators that peer with each other. The registry carries the list.
//!    A peer outside the list never joins the set.
//!
//! A node that fails the first or the second condition is eclipsed. The node
//! halts authoring and raises an alert. Reading stays open throughout. Import
//! stays open throughout. The node resumes authoring as soon as the peer set
//! recovers.
//!
//! # The prefix width
//!
//! An address of the fourth version counts by its leading three bytes. An
//! address of the sixth version counts by its leading six bytes. Those widths
//! are the smallest blocks a single party usually controls, so two peers
//! sharing a prefix usually share an operator.

use std::collections::{BTreeMap, BTreeSet};

use crate::engines::EngineError;

/// The smallest number of peers a node authors with.
pub const DEFAULT_MIN_PEERS: usize = 4;

/// The smallest number of distinct address prefixes a node authors with.
pub const DEFAULT_MIN_PREFIXES: usize = 3;

/// The leading bytes that name the range of an address of the fourth version.
pub const IPV4_PREFIX_BYTES: usize = 3;

/// The leading bytes that name the range of an address of the sixth version.
pub const IPV6_PREFIX_BYTES: usize = 6;

/// One peer address.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum PeerAddress {
    /// An address of the fourth version.
    V4([u8; 4]),
    /// An address of the sixth version.
    V6([u8; 16]),
}

impl PeerAddress {
    /// The range this address belongs to.
    ///
    /// Two peers sharing a prefix count once toward diversity.
    pub fn prefix(&self) -> AddressPrefix {
        let mut bytes = [0u8; IPV6_PREFIX_BYTES];
        match self {
            PeerAddress::V4(raw) => {
                bytes[..IPV4_PREFIX_BYTES].copy_from_slice(&raw[..IPV4_PREFIX_BYTES]);
                AddressPrefix { family: 4, bytes }
            }
            PeerAddress::V6(raw) => {
                bytes.copy_from_slice(&raw[..IPV6_PREFIX_BYTES]);
                AddressPrefix { family: 6, bytes }
            }
        }
    }

    /// Read one address out of a text form.
    ///
    /// The call reads the four part form of the fourth version and the colon
    /// form of the sixth version. A text form the reader fails to read yields
    /// nothing, and the caller then refuses that peer.
    pub fn parse(text: &str) -> Option<PeerAddress> {
        if let Ok(address) = text.parse::<std::net::Ipv4Addr>() {
            return Some(PeerAddress::V4(address.octets()));
        }
        if let Ok(address) = text.parse::<std::net::Ipv6Addr>() {
            return Some(PeerAddress::V6(address.octets()));
        }
        None
    }
}

/// The range one peer address belongs to.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct AddressPrefix {
    /// The address version, four or six.
    pub family: u8,
    /// The leading bytes that name the range.
    pub bytes: [u8; IPV6_PREFIX_BYTES],
}

/// One peer the node holds.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PeerRecord {
    /// The identifier the propagation layer gives this peer.
    pub peer_id: String,
    /// The address this peer reaches the node from.
    pub address: PeerAddress,
    /// The validator seal key this peer presents, where it holds a seat.
    pub validator: Option<[u8; 32]>,
}

impl PeerRecord {
    /// Build one peer record.
    pub fn new(peer_id: &str, address: PeerAddress, validator: Option<[u8; 32]>) -> Self {
        PeerRecord {
            peer_id: peer_id.to_string(),
            address,
            validator,
        }
    }
}

/// The diversity a deployment requires of its peer set.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct DiversityPolicy {
    /// The smallest number of peers a node authors with.
    pub min_peers: usize,
    /// The smallest number of distinct address prefixes a node authors with.
    pub min_prefixes: usize,
    /// Whether this deployment is a private chain.
    ///
    /// A private chain admits the validators its registry names and nobody
    /// else.
    pub private_chain: bool,
}

impl Default for DiversityPolicy {
    fn default() -> Self {
        DiversityPolicy::public_chain()
    }
}

impl DiversityPolicy {
    /// The policy a public-access deployment starts from.
    pub const fn public_chain() -> Self {
        DiversityPolicy {
            min_peers: DEFAULT_MIN_PEERS,
            min_prefixes: DEFAULT_MIN_PREFIXES,
            private_chain: false,
        }
    }

    /// The policy a private deployment starts from.
    pub const fn private_chain() -> Self {
        DiversityPolicy {
            min_peers: DEFAULT_MIN_PEERS,
            min_prefixes: DEFAULT_MIN_PREFIXES,
            private_chain: true,
        }
    }

    /// Build a policy holding the stated figures.
    pub const fn new(min_peers: usize, min_prefixes: usize, private_chain: bool) -> Self {
        DiversityPolicy {
            min_peers,
            min_prefixes,
            private_chain,
        }
    }
}

/// Why a node counts as eclipsed.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum EclipseReason {
    /// The peer set holds too few peers.
    TooFewPeers {
        /// The peers the node holds.
        held: usize,
        /// The peers the policy requires.
        needed: usize,
    },
    /// The peer set spans too few address ranges.
    TooFewPrefixes {
        /// The distinct ranges the node holds.
        held: usize,
        /// The distinct ranges the policy requires.
        needed: usize,
    },
}

impl EclipseReason {
    /// One plain sentence stating the problem and the fix.
    pub fn alert(&self) -> String {
        match self {
            EclipseReason::TooFewPeers { held, needed } => format!(
                "This node holds {} peers and authoring needs {}. Block production stopped. \
                 Reading stays open. Fix: add reachable peer addresses and check that the \
                 listening port accepts connections.",
                held, needed
            ),
            EclipseReason::TooFewPrefixes { held, needed } => format!(
                "This node reaches {} distinct address ranges and authoring needs {}. Block \
                 production stopped. Reading stays open. Fix: add peers in other address ranges \
                 so one operator holds fewer of them.",
                held, needed
            ),
        }
    }
}

/// What the peer set says about the health of this node.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct DiversityAssessment {
    /// The peers the node holds.
    pub peers: usize,
    /// The distinct address ranges the node reaches.
    pub prefixes: usize,
    /// The peers holding a validator seat.
    pub validator_peers: usize,
    /// Why the node counts as eclipsed, where it does.
    pub eclipse: Option<EclipseReason>,
}

impl DiversityAssessment {
    /// Report whether this node may author a block.
    ///
    /// An eclipsed node halts authoring. Reading and import stay open.
    pub fn authoring_allowed(&self) -> bool {
        self.eclipse.is_none()
    }

    /// The alert this node raises, where it counts as eclipsed.
    pub fn alert(&self) -> Option<String> {
        self.eclipse.map(|reason| reason.alert())
    }
}

/// The peer set one node holds.
#[derive(Clone, Debug)]
pub struct PeerSet {
    records: BTreeMap<String, PeerRecord>,
    policy: DiversityPolicy,
    allow_list: BTreeSet<[u8; 32]>,
    reserved_peers: Option<BTreeSet<String>>,
    refusals: u64,
}

impl Default for PeerSet {
    fn default() -> Self {
        PeerSet::new(DiversityPolicy::public_chain())
    }
}

impl PeerSet {
    /// Build an empty peer set under one policy.
    pub fn new(policy: DiversityPolicy) -> Self {
        PeerSet {
            records: BTreeMap::new(),
            policy,
            allow_list: BTreeSet::new(),
            reserved_peers: None,
            refusals: 0,
        }
    }

    /// Use authenticated network peer IDs from the private deployment's reserved list.
    pub fn with_reserved_peers(peers: impl IntoIterator<Item = String>) -> Self {
        let mut set = Self::new(DiversityPolicy::private_chain());
        set.reserved_peers = Some(peers.into_iter().collect());
        set
    }

    /// The policy this set applies.
    pub fn policy(&self) -> DiversityPolicy {
        self.policy
    }

    /// Replace the validator allow-list the registry publishes.
    ///
    /// A private chain admits the validators this list names and nobody else.
    pub fn set_allow_list(&mut self, keys: impl IntoIterator<Item = [u8; 32]>) {
        self.allow_list = keys.into_iter().collect();
    }

    /// The validator seal keys the allow-list names.
    pub fn allow_list(&self) -> Vec<[u8; 32]> {
        self.allow_list.iter().copied().collect()
    }

    /// The peers this node holds.
    pub fn records(&self) -> Vec<&PeerRecord> {
        self.records.values().collect()
    }

    /// The number of peers this node holds.
    pub fn len(&self) -> usize {
        self.records.len()
    }

    /// Report whether this node holds no peer.
    pub fn is_empty(&self) -> bool {
        self.records.is_empty()
    }

    /// The number of peers this set refused.
    pub fn refusals(&self) -> u64 {
        self.refusals
    }

    /// Admit one peer into the set.
    ///
    /// A private network checks the reserved peer IDs when specified,
    /// or the registry's validator seal keys when using the validator list.
    pub fn admit(&mut self, record: PeerRecord) -> Result<(), EngineError> {
        if self.policy.private_chain {
            let allowed = match &self.reserved_peers {
                Some(peers) => peers.contains(&record.peer_id),
                None => record
                    .validator
                    .is_some_and(|key| self.allow_list.contains(&key)),
            };
            if !allowed {
                self.refusals = self.refusals.saturating_add(1);
                return Err(EngineError::PeerOutsideAllowList {
                    peer: record.peer_id.clone(),
                });
            }
        }
        self.records.insert(record.peer_id.clone(), record);
        Ok(())
    }

    /// Drop one peer from the set.
    pub fn drop_peer(&mut self, peer_id: &str) -> bool {
        self.records.remove(peer_id).is_some()
    }

    /// The distinct address ranges this node reaches.
    pub fn prefixes(&self) -> BTreeSet<AddressPrefix> {
        self.records
            .values()
            .map(|record| record.address.prefix())
            .collect()
    }

    /// The number of distinct address ranges this node reaches.
    pub fn distinct_prefixes(&self) -> usize {
        self.prefixes().len()
    }

    /// The peers holding a validator seat.
    pub fn validator_peers(&self) -> usize {
        self.records
            .values()
            .filter(|record| record.validator.is_some())
            .count()
    }

    /// What this peer set says about the health of the node.
    pub fn assess(&self) -> DiversityAssessment {
        let peers = self.len();
        let prefixes = self.distinct_prefixes();
        let eclipse = if peers < self.policy.min_peers {
            Some(EclipseReason::TooFewPeers {
                held: peers,
                needed: self.policy.min_peers,
            })
        } else if prefixes < self.policy.min_prefixes {
            Some(EclipseReason::TooFewPrefixes {
                held: prefixes,
                needed: self.policy.min_prefixes,
            })
        } else {
            None
        };
        DiversityAssessment {
            peers,
            prefixes,
            validator_peers: self.validator_peers(),
            eclipse,
        }
    }

    /// Report whether this node may author a block.
    pub fn authoring_allowed(&self) -> bool {
        self.assess().authoring_allowed()
    }
}

#[cfg(test)]
#[path = "peers_tests.rs"]
mod tests;
