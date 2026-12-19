//! Per-transaction resource bounds.
//!
//! Each transaction carries hard limits on three resources. Computation,
//! memory and storage. A transaction that crosses a limit aborts on its own.
//! The rest of the domain carries on and the block still lands.
//!
//! Bounding the work per transaction is what keeps one action from stalling a
//! whole domain. A person building a deployment never sets these numbers. The
//! deployment profile carries them and the Amendment Engine governs a change.
//!
//! # What each resource measures
//!
//! 1. **Computation.** Units of work. Every state access charges a fixed unit
//!    cost plus a cost for each byte it moves. A transaction body charges its
//!    own arithmetic and its own loops through [`ResourceMeter::charge_work`].
//! 2. **Memory.** The bytes the transaction holds at once. The value bytes of
//!    each read count. A body that builds its own structures charges them and
//!    releases them when it drops them.
//! 3. **Storage.** The bytes the transaction writes. A key and its value both
//!    count. A removal charges the key alone.

use crate::engines::EngineError;

/// The unit cost of one read, before the byte cost.
pub const READ_UNIT_COST: u64 = 1_000;

/// The unit cost of one write, before the byte cost.
pub const WRITE_UNIT_COST: u64 = 2_000;

/// The unit cost of one removal.
pub const REMOVAL_UNIT_COST: u64 = 2_000;

/// The unit cost of each byte a read moves.
pub const READ_BYTE_COST: u64 = 1;

/// The unit cost of each byte a write moves.
pub const WRITE_BYTE_COST: u64 = 2;

/// The limits one transaction runs under.
///
/// The deployment profile carries these values. The table here is the profile a
/// deployment starts from.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ResourceLimits {
    /// The highest number of computation units one transaction spends.
    pub computation: u64,
    /// The highest number of bytes one transaction holds at once.
    pub memory: u64,
    /// The highest number of bytes one transaction writes.
    pub storage: u64,
}

impl Default for ResourceLimits {
    fn default() -> Self {
        ResourceLimits::standard()
    }
}

impl ResourceLimits {
    /// The limits a deployment starts from.
    ///
    /// One hundred million computation units. Sixty four mebibytes of memory.
    /// One mebibyte of storage.
    pub const fn standard() -> Self {
        ResourceLimits {
            computation: 100_000_000,
            memory: 64 * 1024 * 1024,
            storage: 1024 * 1024,
        }
    }

    /// Build limits holding the three stated values.
    pub const fn new(computation: u64, memory: u64, storage: u64) -> Self {
        ResourceLimits {
            computation,
            memory,
            storage,
        }
    }
}

/// The resources one transaction spent.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct ResourceUse {
    /// The computation units spent.
    pub computation: u64,
    /// The highest number of bytes held at one moment.
    pub peak_memory: u64,
    /// The bytes held at this moment.
    pub held_memory: u64,
    /// The bytes written.
    pub storage: u64,
}

/// The meter one transaction runs under.
///
/// The meter charges each resource and reports the crossing that aborts the
/// transaction.
#[derive(Clone, Copy, Debug)]
pub struct ResourceMeter {
    limits: ResourceLimits,
    used: ResourceUse,
}

impl Default for ResourceMeter {
    fn default() -> Self {
        ResourceMeter::new(ResourceLimits::standard())
    }
}

impl ResourceMeter {
    /// Start a meter under the given limits.
    pub const fn new(limits: ResourceLimits) -> Self {
        ResourceMeter {
            limits,
            used: ResourceUse {
                computation: 0,
                peak_memory: 0,
                held_memory: 0,
                storage: 0,
            },
        }
    }

    /// The limits this meter holds.
    pub const fn limits(&self) -> ResourceLimits {
        self.limits
    }

    /// The resources spent so far.
    pub const fn used(&self) -> ResourceUse {
        self.used
    }

    /// Charge computation units.
    ///
    /// A transaction body calls this for the work it does between state
    /// accesses.
    pub fn charge_work(&mut self, units: u64) -> Result<(), EngineError> {
        let overflow = self.used.computation.checked_add(units).is_none();
        self.used.computation = self.used.computation.saturating_add(units);
        if overflow || self.used.computation > self.limits.computation {
            return Err(EngineError::ComputationLimitCrossed {
                used: self.used.computation,
                limit: self.limits.computation,
            });
        }
        Ok(())
    }

    /// Take memory for bytes the transaction now holds.
    pub fn take_memory(&mut self, bytes: u64) -> Result<(), EngineError> {
        let overflow = self.used.held_memory.checked_add(bytes).is_none();
        self.used.held_memory = self.used.held_memory.saturating_add(bytes);
        if self.used.held_memory > self.used.peak_memory {
            self.used.peak_memory = self.used.held_memory;
        }
        if overflow || self.used.peak_memory > self.limits.memory {
            return Err(EngineError::MemoryLimitCrossed {
                used: self.used.peak_memory,
                limit: self.limits.memory,
            });
        }
        Ok(())
    }

    /// Give back memory for bytes the transaction dropped.
    pub fn give_memory(&mut self, bytes: u64) {
        self.used.held_memory = self.used.held_memory.saturating_sub(bytes);
    }

    /// Charge storage bytes.
    pub fn charge_storage(&mut self, bytes: u64) -> Result<(), EngineError> {
        let overflow = self.used.storage.checked_add(bytes).is_none();
        self.used.storage = self.used.storage.saturating_add(bytes);
        if overflow || self.used.storage > self.limits.storage {
            return Err(EngineError::StorageLimitCrossed {
                used: self.used.storage,
                limit: self.limits.storage,
            });
        }
        Ok(())
    }

    /// Charge one read of the given value length.
    pub fn charge_read(&mut self, value_bytes: u64) -> Result<(), EngineError> {
        let work = value_bytes
            .checked_mul(READ_BYTE_COST)
            .and_then(|cost| READ_UNIT_COST.checked_add(cost))
            .ok_or(EngineError::ComputationLimitCrossed {
                used: u64::MAX,
                limit: self.limits.computation,
            })?;
        self.charge_work(work)?;
        self.take_memory(value_bytes)
    }

    /// Charge one write of the given key and value lengths.
    pub fn charge_write(&mut self, key_bytes: u64, value_bytes: u64) -> Result<(), EngineError> {
        let moved = key_bytes
            .checked_add(value_bytes)
            .ok_or(EngineError::StorageLimitCrossed {
                used: u64::MAX,
                limit: self.limits.storage,
            })?;
        let work = moved
            .checked_mul(WRITE_BYTE_COST)
            .and_then(|cost| WRITE_UNIT_COST.checked_add(cost))
            .ok_or(EngineError::ComputationLimitCrossed {
                used: u64::MAX,
                limit: self.limits.computation,
            })?;
        self.charge_work(work)?;
        self.charge_storage(moved)
    }

    /// Charge one removal of the given key length.
    pub fn charge_removal(&mut self, key_bytes: u64) -> Result<(), EngineError> {
        let work = key_bytes
            .checked_mul(WRITE_BYTE_COST)
            .and_then(|cost| REMOVAL_UNIT_COST.checked_add(cost))
            .ok_or(EngineError::ComputationLimitCrossed {
                used: u64::MAX,
                limit: self.limits.computation,
            })?;
        self.charge_work(work)?;
        self.charge_storage(key_bytes)
    }
}

#[cfg(test)]
#[path = "meter_tests.rs"]
mod tests;
