//! Actions, settings, phases, and hand outcomes for multiplayer Blackjack.

use serde::{Deserialize, Serialize};

/// Current lifecycle phase of a Blackjack round.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BlackjackPhase {
    Betting,
    Insurance,
    PlayerTurn,
    RoundOver,
}

/// Resolution outcome for a single player hand at the end of a round.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum HandOutcome {
    Blackjack,
    Win,
    Push,
    Lose,
    Bust,
}

/// Host-configurable per-session Blackjack rules (never persisted across sessions).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct BlackjackSettings {
    pub starting_balance: u32,
    pub winning_target: Option<u32>,
}

impl Default for BlackjackSettings {
    fn default() -> Self {
        Self {
            starting_balance: 1000,
            winning_target: None,
        }
    }
}

/// Actions a seated player can submit to the multiplayer Blackjack engine.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum BlackjackAction {
    PlaceBet { bet: u32 },
    Hit,
    Stand,
    DoubleDown,
    Split,
    TakeInsurance,
    DeclineInsurance,
    StartNewMatch,
}
