//! Pure Rust implementation of Italian Scala 40 rules.

pub mod action;
pub mod error;
pub mod game;
pub mod meld;
pub mod view;

pub use action::{GameAction, MatchSettings, TurnPhase};
pub use error::Scala40Error;
pub use game::Scala40Game;
pub use meld::{Meld, MeldKind, ValidatedMeld};
pub use view::{PlayerView, PublicPlayerState};
