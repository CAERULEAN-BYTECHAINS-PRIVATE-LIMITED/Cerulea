pub mod handlers;
#[cfg(test)]
mod tests;

pub mod notifications;
pub mod emails;
pub mod chat;
pub mod social_feed;
pub mod feature_flags;
pub mod ab_testing;
pub mod referrals;
pub mod realtime_pubsub;

use crate::types::DappModuleSpec;

pub const MODULES: &[DappModuleSpec] = &[
    notifications::SPEC,
    emails::SPEC,
    chat::SPEC,
    social_feed::SPEC,
    feature_flags::SPEC,
    ab_testing::SPEC,
    referrals::SPEC,
    realtime_pubsub::SPEC,
];
