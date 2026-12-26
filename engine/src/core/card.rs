//! Generic playing card, suit, and rank definitions.

use serde::{Deserialize, Serialize};

/// Playing card suit for standard French decks.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Suit {
    Hearts,
    Diamonds,
    Clubs,
    Spades,
}

impl Suit {
    /// Returns all four standard French suits in canonical order.
    pub fn all() -> [Suit; 4] {
        [Suit::Hearts, Suit::Diamonds, Suit::Clubs, Suit::Spades]
    }
}

/// Playing card rank for standard French decks.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Rank {
    Ace,
    Two,
    Three,
    Four,
    Five,
    Six,
    Seven,
    Eight,
    Nine,
    Ten,
    Jack,
    Queen,
    King,
}

impl Rank {
    /// Returns all thirteen standard ranks from Ace to King.
    pub fn all() -> [Rank; 13] {
        [
            Rank::Ace,
            Rank::Two,
            Rank::Three,
            Rank::Four,
            Rank::Five,
            Rank::Six,
            Rank::Seven,
            Rank::Eight,
            Rank::Nine,
            Rank::Ten,
            Rank::Jack,
            Rank::Queen,
            Rank::King,
        ]
    }

    /// Converts a rank into its 1-based ordinal value (Ace = 1, King = 13).
    pub fn low_value(self) -> u8 {
        match self {
            Rank::Ace => 1,
            Rank::Two => 2,
            Rank::Three => 3,
            Rank::Four => 4,
            Rank::Five => 5,
            Rank::Six => 6,
            Rank::Seven => 7,
            Rank::Eight => 8,
            Rank::Nine => 9,
            Rank::Ten => 10,
            Rank::Jack => 11,
            Rank::Queen => 12,
            Rank::King => 13,
        }
    }

    /// Converts a rank into its Ace-high ordinal value (Two = 2, Ace = 14).
    pub fn high_value(self) -> u8 {
        match self {
            Rank::Ace => 14,
            other => other.low_value(),
        }
    }
}

/// Distinguishes a standard suited card from a Joker.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum CardKind {
    Standard { suit: Suit, rank: Rank },
    Joker,
}

/// Physical playing card with a unique identifier within a game session.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct Card {
    pub id: u16,
    pub kind: CardKind,
}

impl Card {
    /// Creates a new standard suited card with the given unique ID.
    pub fn standard(id: u16, suit: Suit, rank: Rank) -> Self {
        Self {
            id,
            kind: CardKind::Standard { suit, rank },
        }
    }

    /// Creates a new Joker card with the given unique ID.
    pub fn joker(id: u16) -> Self {
        Self {
            id,
            kind: CardKind::Joker,
        }
    }

    /// Returns true if this card is a Joker.
    pub fn is_joker(self) -> bool {
        matches!(self.kind, CardKind::Joker)
    }
}
