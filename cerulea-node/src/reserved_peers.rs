//! Reserved validator peers stay connected.
//!
//! A reserved peer is a validator the operator names at start. The block sync
//! layer bans any peer that disconnects three times while a request to it is
//! in flight, and a banned peer stays out for about a minute while its
//! standing recovers. On a network under delay or loss, honest validators
//! disconnect that way, and the ban then cuts the very links the Commit
//! Engine needs to gather votes.
//!
//! This keeper watches the standing of every reserved peer once a second. A
//! reserved peer the network banned has its standing restored after a wait,
//! and the connection layer dials it again. The wait starts at one second and
//! doubles with every repeated ban, up to one minute, so a peer that keeps
//! failing is retried with backoff rather than at once. A reserved peer that
//! stays in good standing for ten minutes starts again at the shortest wait.

use std::collections::HashMap;
use std::hash::Hash;
use std::time::{Duration, Instant};

/// The standing below which the network bans a peer.
pub const BANNED_THRESHOLD: i32 = sc_network::peer_store::BANNED_THRESHOLD;

/// The first wait before a banned reserved peer is restored.
pub const FIRST_BACKOFF: Duration = Duration::from_secs(1);

/// The longest wait before a banned reserved peer is restored.
pub const MAX_BACKOFF: Duration = Duration::from_secs(60);

/// The time in good standing after which the wait starts again at its
/// shortest.
pub const QUIET_RESET: Duration = Duration::from_secs(600);

/// The reason the standing change carries.
pub const RESTORE_REASON: &str = "Reserved validator peer restored after backoff";

/// The backoff state of one reserved peer.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
struct PeerBackoff {
    /// The restores since the peer last held good standing for long.
    restores: u32,
    /// The moment the current ban was first seen.
    banned_since: Option<Instant>,
    /// The moment of the last restore.
    last_restore: Option<Instant>,
}

/// The wait before the next restore, after a number of restores.
pub fn backoff_after(restores: u32) -> Duration {
    let doubled = FIRST_BACKOFF.saturating_mul(1u32.checked_shl(restores).unwrap_or(u32::MAX));
    doubled.min(MAX_BACKOFF)
}

/// Decides when each banned reserved peer has its standing restored.
#[derive(Debug, Default)]
pub struct ReservedPeerKeeper<P: Hash + Eq + Clone> {
    peers: HashMap<P, PeerBackoff>,
}

impl<P: Hash + Eq + Clone> ReservedPeerKeeper<P> {
    /// A keeper with no history.
    pub fn new() -> Self {
        Self {
            peers: HashMap::new(),
        }
    }

    /// Read the standing of one reserved peer at one moment.
    ///
    /// The answer is the standing change that restores the peer, where its
    /// ban has outlasted its wait, and nothing otherwise. The change brings
    /// the standing back to zero.
    pub fn observe(&mut self, peer: &P, standing: i32, now: Instant) -> Option<i32> {
        let state = self.peers.entry(peer.clone()).or_default();
        if standing >= BANNED_THRESHOLD {
            state.banned_since = None;
            if let Some(last) = state.last_restore {
                if now.saturating_duration_since(last) >= QUIET_RESET {
                    state.restores = 0;
                    state.last_restore = None;
                }
            }
            return None;
        }
        let since = *state.banned_since.get_or_insert(now);
        if now.saturating_duration_since(since) < backoff_after(state.restores) {
            return None;
        }
        state.restores = state.restores.saturating_add(1);
        state.banned_since = None;
        state.last_restore = Some(now);
        Some(standing.saturating_neg().max(0))
    }

    /// The restores one peer has had since it last held good standing for
    /// long.
    pub fn restores(&self, peer: &P) -> u32 {
        self.peers
            .get(peer)
            .map(|state| state.restores)
            .unwrap_or(0)
    }
}

/// Start the keeper for the reserved peers of one network.
pub fn spawn<N>(spawner: &sc_service::SpawnTaskHandle, network: std::sync::Arc<N>)
where
    N: sc_network::service::traits::NetworkPeers + ?Sized + Send + Sync + 'static,
{
    spawner.spawn("reserved-peer-keeper", None, async move {
        let mut keeper: ReservedPeerKeeper<sc_network::PeerId> = ReservedPeerKeeper::new();
        loop {
            tokio::time::sleep(Duration::from_secs(1)).await;
            let Ok(reserved) = network.reserved_peers().await else {
                continue;
            };
            let now = Instant::now();
            for peer in reserved {
                let standing = network.peer_reputation(&peer);
                if let Some(change) = keeper.observe(&peer, standing, now) {
                    log::info!(
                        "Reserved peers: restored the standing of reserved validator peer {} after restore {} (it stood at {}).",
                        peer,
                        keeper.restores(&peer),
                        standing
                    );
                    network.report_peer(
                        peer,
                        sc_network::ReputationChange::new(change, RESTORE_REASON),
                    );
                }
            }
        }
    });
}

#[cfg(test)]
#[path = "reserved_peers_tests.rs"]
mod tests;
