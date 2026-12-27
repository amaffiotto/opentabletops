//! Pure Rust multiplayer Blackjack game module (no DOM, WebRTC, or AWS dependencies).

pub mod action;
pub mod error;
pub mod game;

pub use action::{BlackjackAction, BlackjackPhase, BlackjackSettings, HandOutcome};
pub use error::BlackjackError;
pub use game::{
    score_hand, BlackjackGame, BlackjackHandView, BlackjackSeatView, BlackjackView, HandScore,
};
