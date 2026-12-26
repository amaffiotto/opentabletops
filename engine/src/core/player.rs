//! Generic player identity types shared across games.

use serde::{Deserialize, Serialize};

/// Unique string identifier for a player in a room.
pub type PlayerId = String;

/// Static player metadata supplied when creating a game.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlayerInfo {
    pub id: PlayerId,
    pub name: String,
    #[serde(default)]
    pub avatar: String,
}
