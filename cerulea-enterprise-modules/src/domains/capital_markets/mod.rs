pub mod securities_lifecycle;
pub mod fund_admin;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    securities_lifecycle::SPEC,
    fund_admin::SPEC,
];
