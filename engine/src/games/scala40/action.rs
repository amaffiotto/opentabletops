//! Player actions and turn phases for Scala 40.

use serde::{Deserialize, Serialize};

/// Configurable match rules selected in the waiting room before starting.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
pub struct MatchSettings {
    #[serde(default)]
    pub scoring_enabled: bool,
    #[serde(default)]
    pub point_limit: Option<u32>,
}

/// Current phase of the active player's turn.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TurnPhase {
    Draw,
    Play,
    GameOver,
}

/// Player intent sent to the authoritative Scala 40 game engine.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum GameAction {
    DrawFromDeck,
    DrawFromDiscard,
    OpenMelds {
        groups: Vec<Vec<u16>>,
    },
    PlayMeld {
        card_ids: Vec<u16>,
    },
    AttachCard {
        meld_id: u32,
        card_id: u16,
    },
    ReplaceJoker {
        meld_id: u32,
        joker_id: u16,
        replacement_id: u16,
    },
    Discard {
        card_id: u16,
    },
    Forfeit,
    StartNewRound,
}
