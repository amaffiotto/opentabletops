//! Generic card deck with shuffling and drawing operations.

use rand::seq::SliceRandom;
use rand::Rng;

use super::card::{Card, Rank, Suit};

/// Ordered stack of cards supporting shuffle and draw operations.
#[derive(Debug, Clone, Default)]
pub struct Deck {
    cards: Vec<Card>,
}

impl Deck {
    /// Builds a French deck containing `deck_count` 52-card decks plus `joker_count` Jokers.
    pub fn new_french(deck_count: u8, joker_count: u8) -> Self {
        let capacity = usize::from(deck_count) * 52 + usize::from(joker_count);
        let mut cards = Vec::with_capacity(capacity);
        let mut next_id: u16 = 0;

        for _ in 0..deck_count {
            for suit in Suit::all() {
                for rank in Rank::all() {
                    cards.push(Card::standard(next_id, suit, rank));
                    next_id += 1;
                }
            }
        }

        for _ in 0..joker_count {
            cards.push(Card::joker(next_id));
            next_id += 1;
        }

        Self { cards }
    }

    /// Shuffles all cards currently in the deck using the provided RNG.
    pub fn shuffle<R: Rng>(&mut self, rng: &mut R) {
        self.cards.shuffle(rng);
    }

    /// Draws and removes the top card from the deck.
    pub fn draw(&mut self) -> Option<Card> {
        self.cards.pop()
    }

    /// Appends cards to the deck, typically when recycling a discard pile.
    pub fn push_all(&mut self, cards: Vec<Card>) {
        self.cards.extend(cards);
    }

    /// Returns the number of cards remaining in the deck.
    pub fn len(&self) -> usize {
        self.cards.len()
    }

    /// Returns true if no cards remain in the deck.
    pub fn is_empty(&self) -> bool {
        self.cards.is_empty()
    }
}
