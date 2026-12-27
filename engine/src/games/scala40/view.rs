//! Filtered player view types safe to broadcast over P2P networks.

use serde::{Deserialize, Serialize};

use crate::core::{Card, PlayerId};

use super::action::TurnPhase;
use super::meld::Meld;

/// Public per-player metadata visible to everyone at the table.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PublicPlayerState {
    pub id: PlayerId,
    pub name: String,
    #[serde(default)]
    pub avatar: String,
    pub hand_count: usize,
    pub has_opened: bool,
    pub wins: u32,
    #[serde(default)]
    pub losses: u32,
    #[serde(default)]
    pub streak: i32,
    #[serde(default)]
    pub total_points: u32,
    #[serde(default)]
    pub last_round_points: u32,
    #[serde(default)]
    pub eliminated: bool,
}

/// Filtered game state tailored to a single player, hiding opponents' cards and deck contents.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlayerView {
    pub round_number: u32,
    pub phase: TurnPhase,
    pub current_turn_player_id: PlayerId,
    pub winner_id: Option<PlayerId>,
    #[serde(default)]
    pub forfeited_player_id: Option<PlayerId>,
    #[serde(default)]
    pub scoring_enabled: bool,
    #[serde(default)]
    pub point_limit: Option<u32>,
    #[serde(default)]
    pub match_winner_id: Option<PlayerId>,
    pub deck_count: usize,
    pub discard_top: Option<Card>,
    pub discard_count: usize,
    pub table_melds: Vec<Meld>,
    pub my_hand: Vec<Card>,
    pub my_has_opened: bool,
    pub must_use_joker_id: Option<u16>,
    pub players: Vec<PublicPlayerState>,
    pub recent_events: Vec<String>,
}
