//! Core card engine and game rules for opentabletops.com.

pub mod core;
pub mod games;

#[cfg(feature = "wasm")]
pub mod wasm;
