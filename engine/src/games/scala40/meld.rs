//! Meld validation, point calculation, attachment, and Joker replacement for Scala 40.

use serde::{Deserialize, Serialize};

use crate::core::{Card, CardKind, Rank, Suit};

/// Type of valid Scala 40 meld placed on the table.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MeldKind {
    Set,
    Run,
}

/// Active meld currently placed on the shared table.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Meld {
    pub id: u32,
    pub kind: MeldKind,
    pub cards: Vec<Card>,
}

/// Result of validating a candidate meld, with canonical card order and point value.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ValidatedMeld {
    pub kind: MeldKind,
    pub ordered_cards: Vec<Card>,
    pub points: u32,
}

#[derive(Debug, Clone, Copy)]
enum AceMode {
    Low,
    High,
}

/// Validates a group of cards as either a Scala 40 Set (tris/poker) or Run (scala).
pub fn validate_meld(cards: &[Card]) -> Option<ValidatedMeld> {
    if let Some(set_meld) = validate_set(cards) {
        return Some(set_meld);
    }
    validate_run(cards)
}

/// Validates a Set (3 or 4 cards of the same rank and distinct suits, at most 1 Joker).
pub fn validate_set(cards: &[Card]) -> Option<ValidatedMeld> {
    if cards.len() < 3 || cards.len() > 4 {
        return None;
    }

    let (mut standards, jokers) = split_standards_and_jokers(cards);
    if jokers.len() > 1 || standards.len() < 2 {
        return None;
    }

    let target_rank = standards[0].2;
    let mut seen_suits = Vec::with_capacity(standards.len());
    for &(_, suit, rank) in &standards {
        if rank != target_rank || seen_suits.contains(&suit) {
            return None;
        }
        seen_suits.push(suit);
    }

    standards.sort_by_key(|&(_, suit, _)| suit);
    let mut ordered_cards: Vec<Card> = standards.into_iter().map(|(card, _, _)| card).collect();
    ordered_cards.extend(jokers);

    let points = set_rank_points(target_rank) * u32::try_from(ordered_cards.len()).ok()?;
    Some(ValidatedMeld {
        kind: MeldKind::Set,
        ordered_cards,
        points,
    })
}

/// Validates a Run (3 to 13 consecutive same-suit cards, no adjacent Jokers).
pub fn validate_run(cards: &[Card]) -> Option<ValidatedMeld> {
    if cards.len() < 3 || cards.len() > 13 {
        return None;
    }

    let (standards, jokers) = split_standards_and_jokers(cards);
    if standards.is_empty() {
        return None;
    }

    let target_suit = standards[0].1;
    if standards.iter().any(|&(_, suit, _)| suit != target_suit) {
        return None;
    }

    let low = build_run_for_mode(&standards, &jokers, AceMode::Low);
    let high = build_run_for_mode(&standards, &jokers, AceMode::High);
    pick_higher_points(low, high)
}

/// Attempts to attach a single card to an existing table meld while preserving its kind.
pub fn try_attach_card(meld: &Meld, card: Card) -> Option<Vec<Card>> {
    let mut candidate = meld.cards.clone();
    candidate.push(card);

    let validated = match meld.kind {
        MeldKind::Set => validate_set(&candidate),
        MeldKind::Run => validate_run(&candidate),
    };
    validated.map(|result| result.ordered_cards)
}

/// Attempts to replace a specific Joker in a table meld with a standard card.
pub fn try_replace_joker(
    meld: &Meld,
    joker_id: u16,
    replacement: Card,
) -> Option<(Vec<Card>, Card)> {
    let CardKind::Standard { suit, rank } = replacement.kind else {
        return None;
    };

    let joker_index = meld
        .cards
        .iter()
        .position(|card| card.id == joker_id && card.is_joker())?;
    let recovered_joker = meld.cards[joker_index];

    match meld.kind {
        MeldKind::Set => replace_joker_in_set(meld, joker_index, replacement, recovered_joker),
        MeldKind::Run => {
            replace_joker_in_run(meld, joker_index, suit, rank, replacement, recovered_joker)
        }
    }
}

/// Separates standard cards (with suit and rank) from Jokers.
fn split_standards_and_jokers(cards: &[Card]) -> (Vec<(Card, Suit, Rank)>, Vec<Card>) {
    let mut standards = Vec::new();
    let mut jokers = Vec::new();

    for &card in cards {
        match card.kind {
            CardKind::Standard { suit, rank } => standards.push((card, suit, rank)),
            CardKind::Joker => jokers.push(card),
        }
    }
    (standards, jokers)
}

/// Attempts to build a valid ordered Run under a specific Ace interpretation.
fn build_run_for_mode(
    standards: &[(Card, Suit, Rank)],
    jokers: &[Card],
    mode: AceMode,
) -> Option<ValidatedMeld> {
    let (min_bound, max_bound) = match mode {
        AceMode::Low => (1_u8, 13_u8),
        AceMode::High => (2_u8, 14_u8),
    };

    let mut positioned = map_and_sort_positions(standards, mode, min_bound, max_bound)?;
    let internal_jokers = count_valid_internal_gaps(&positioned)?;
    if jokers.len() < internal_jokers {
        return None;
    }

    let leftover = jokers.len() - internal_jokers;
    let first_pos = positioned[0].0;
    let last_pos = positioned[positioned.len() - 1].0;
    let (left_jokers, right_jokers) =
        choose_edge_jokers(leftover, first_pos, last_pos, min_bound, max_bound)?;

    let start_pos = first_pos - left_jokers;
    let end_pos = last_pos + right_jokers;
    let ordered_cards = assemble_run_cards(&mut positioned, jokers, start_pos, end_pos)?;
    let points: u32 = (start_pos..=end_pos).map(run_position_points).sum();

    Some(ValidatedMeld {
        kind: MeldKind::Run,
        ordered_cards,
        points,
    })
}

/// Maps standard cards to ordinal positions, sorts them, and rejects duplicates or out-of-bounds.
fn map_and_sort_positions(
    standards: &[(Card, Suit, Rank)],
    mode: AceMode,
    min_bound: u8,
    max_bound: u8,
) -> Option<Vec<(u8, Card)>> {
    let mut positioned: Vec<(u8, Card)> = standards
        .iter()
        .map(|&(card, _, rank)| {
            let pos = match mode {
                AceMode::Low => rank.low_value(),
                AceMode::High => rank.high_value(),
            };
            (pos, card)
        })
        .collect();

    positioned.sort_by_key(|&(pos, _)| pos);

    for window in positioned.windows(2) {
        if window[0].0 == window[1].0 {
            return None;
        }
    }

    let first = positioned.first()?.0;
    let last = positioned.last()?.0;
    if first < min_bound || last > max_bound {
        return None;
    }
    Some(positioned)
}

/// Counts Jokers needed for internal gaps, rejecting gaps wider than one card.
fn count_valid_internal_gaps(positioned: &[(u8, Card)]) -> Option<usize> {
    let mut needed = 0_usize;
    for window in positioned.windows(2) {
        let gap = window[1].0 - window[0].0 - 1;
        if gap > 1 {
            return None;
        }
        needed += usize::from(gap);
    }
    Some(needed)
}

/// Decides how many leftover Jokers to place at the start and end of a Run.
fn choose_edge_jokers(
    leftover: usize,
    first_pos: u8,
    last_pos: u8,
    min_bound: u8,
    max_bound: u8,
) -> Option<(u8, u8)> {
    let can_left = first_pos > min_bound;
    let can_right = last_pos < max_bound;

    match leftover {
        0 => Some((0, 0)),
        1 if can_right => Some((0, 1)),
        1 if can_left => Some((1, 0)),
        2 if can_left && can_right => Some((1, 1)),
        _ => None,
    }
}

/// Interleaves positioned standard cards and Jokers into their canonical sequence order.
fn assemble_run_cards(
    positioned: &mut [(u8, Card)],
    jokers: &[Card],
    start_pos: u8,
    end_pos: u8,
) -> Option<Vec<Card>> {
    let mut ordered = Vec::with_capacity(usize::from(end_pos - start_pos + 1));
    let mut std_idx = 0_usize;
    let mut joker_idx = 0_usize;

    for pos in start_pos..=end_pos {
        if std_idx < positioned.len() && positioned[std_idx].0 == pos {
            ordered.push(positioned[std_idx].1);
            std_idx += 1;
        } else {
            ordered.push(*jokers.get(joker_idx)?);
            joker_idx += 1;
        }
    }

    if std_idx != positioned.len() || joker_idx != jokers.len() {
        return None;
    }
    Some(ordered)
}

/// Picks whichever validated meld yields the higher opening score.
fn pick_higher_points(
    first: Option<ValidatedMeld>,
    second: Option<ValidatedMeld>,
) -> Option<ValidatedMeld> {
    match (first, second) {
        (Some(a), Some(b)) => Some(if b.points > a.points { b } else { a }),
        (Some(a), None) => Some(a),
        (None, Some(b)) => Some(b),
        (None, None) => None,
    }
}

/// Replaces a Joker inside a Set meld and re-validates the resulting Set.
fn replace_joker_in_set(
    meld: &Meld,
    joker_index: usize,
    replacement: Card,
    recovered_joker: Card,
) -> Option<(Vec<Card>, Card)> {
    let mut updated = meld.cards.clone();
    updated[joker_index] = replacement;
    let validated = validate_set(&updated)?;
    Some((validated.ordered_cards, recovered_joker))
}

/// Replaces a Joker inside a Run meld only if the replacement matches the exact represented card.
fn replace_joker_in_run(
    meld: &Meld,
    joker_index: usize,
    rep_suit: Suit,
    rep_rank: Rank,
    replacement: Card,
    recovered_joker: Card,
) -> Option<(Vec<Card>, Card)> {
    let (run_suit, start_pos) = infer_run_suit_and_start(&meld.cards)?;
    if rep_suit != run_suit {
        return None;
    }

    let expected_pos = start_pos + u8::try_from(joker_index).ok()?;
    if !rank_matches_run_position(rep_rank, expected_pos) {
        return None;
    }

    let mut updated = meld.cards.clone();
    updated[joker_index] = replacement;
    Some((updated, recovered_joker))
}

/// Infers the suit and starting ordinal position of an already-ordered Run.
fn infer_run_suit_and_start(cards: &[Card]) -> Option<(Suit, u8)> {
    for (idx, card) in cards.iter().enumerate() {
        if let CardKind::Standard { suit, rank } = card.kind {
            let idx_u8 = u8::try_from(idx).ok()?;
            let pos = match rank {
                Rank::Ace if idx == 0 => 1,
                Rank::Ace => 14,
                other => other.low_value(),
            };
            let start_pos = pos.checked_sub(idx_u8)?;
            return Some((suit, start_pos));
        }
    }
    None
}

/// Checks whether a standard rank corresponds to a specific Run ordinal position (1..=14).
fn rank_matches_run_position(rank: Rank, position: u8) -> bool {
    match position {
        1 | 14 => rank == Rank::Ace,
        2..=13 => rank.low_value() == position,
        _ => false,
    }
}

/// Returns Scala 40 point value of a rank when used inside a Set (tris/poker).
fn set_rank_points(rank: Rank) -> u32 {
    match rank {
        Rank::Ace => 11,
        Rank::Jack | Rank::Queen | Rank::King => 10,
        other => u32::from(other.low_value()),
    }
}

/// Returns Scala 40 point value of a card position inside a Run (Ace low = 1, Ace high = 11).
fn run_position_points(position: u8) -> u32 {
    match position {
        1 => 1,
        14 => 11,
        11..=13 => 10,
        other => u32::from(other),
    }
}
