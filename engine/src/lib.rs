//! Core card engine and game rules for opentabletop.gg.

pub mod core;
pub mod games;

#[cfg(feature = "wasm")]
pub mod wasm;
