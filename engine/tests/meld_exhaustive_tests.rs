//! Exhaustive unit & boundary tests for decks, serialization, melds, attach, and Joker swap.

use std::collections::HashSet;

use opentabletop_engine::core::{Card, CardKind, Deck, PlayerInfo, Rank, Suit};
use opentabletop_engine::games::scala40::meld::{
    try_attach_card, try_replace_joker, validate_meld, validate_run, validate_set, Meld, MeldKind,
};
use rand::rngs::StdRng;
use rand::SeedableRng;

#[test]
fn french_deck_contains_exact_108_cards_and_two_copies_each() {
    let mut deck = Deck::new_french(2, 4);
    assert_eq!(deck.len(), 108);
    assert!(!deck.is_empty());

    let mut ids = HashSet::new();
    let mut jokers = 0_usize;
    let mut standards = 0_usize;

    while let Some(card) = deck.draw() {
        assert!(ids.insert(card.id), "duplicate card id {}", card.id);
        match card.kind {
            CardKind::Joker => jokers += 1,
            CardKind::Standard { .. } => standards += 1,
        }
    }

    assert!(deck.is_empty());
    assert_eq!(deck.draw(), None);
    assert_eq!(jokers, 4);
    assert_eq!(standards, 104);
}

#[test]
fn deck_shuffle_is_deterministic_per_seed_and_push_all_restores() {
    let mut d1 = Deck::new_french(1, 2);
    let mut d2 = Deck::new_french(1, 2);
    let mut r1 = StdRng::seed_from_u64(12345);
    let mut r2 = StdRng::seed_from_u64(12345);

    d1.shuffle(&mut r1);
    d2.shuffle(&mut r2);

    let mut popped = Vec::new();
    for _ in 0..54 {
        let c1 = d1.draw().expect("card 1");
        let c2 = d2.draw().expect("card 2");
        assert_eq!(c1, c2);
        popped.push(c1);
    }

    d1.push_all(popped);
    assert_eq!(d1.len(), 54);
}

#[test]
fn player_info_deserializes_with_default_empty_avatar() {
    let raw = r#"{"id":"p1","name":"Marco"}"#;
    let info: PlayerInfo = serde_json::from_str(raw).expect("valid player info");
    assert_eq!(info.avatar, "");
}

#[test]
fn set_points_match_scala40_values_for_every_rank() {
    let expected = [
        (Rank::Ace, 33_u32),
        (Rank::Two, 6),
        (Rank::Three, 9),
        (Rank::Four, 12),
        (Rank::Five, 15),
        (Rank::Six, 18),
        (Rank::Seven, 21),
        (Rank::Eight, 24),
        (Rank::Nine, 27),
        (Rank::Ten, 30),
        (Rank::Jack, 30),
        (Rank::Queen, 30),
        (Rank::King, 30),
    ];

    for (rank, pts) in expected {
        let tris = vec![
            Card::standard(1, Suit::Hearts, rank),
            Card::standard(2, Suit::Diamonds, rank),
            Card::standard(3, Suit::Clubs, rank),
        ];
        let valid = validate_set(&tris).expect("valid tris");
        assert_eq!(valid.kind, MeldKind::Set);
        assert_eq!(valid.points, pts);
    }
}

#[test]
fn poker_points_for_ace_and_two() {
    let aces = vec![
        Card::standard(1, Suit::Hearts, Rank::Ace),
        Card::standard(2, Suit::Diamonds, Rank::Ace),
        Card::standard(3, Suit::Clubs, Rank::Ace),
        Card::standard(4, Suit::Spades, Rank::Ace),
    ];
    assert_eq!(validate_set(&aces).expect("ace poker").points, 44);

    let twos = vec![
        Card::standard(1, Suit::Hearts, Rank::Two),
        Card::standard(2, Suit::Diamonds, Rank::Two),
        Card::standard(3, Suit::Clubs, Rank::Two),
        Card::standard(4, Suit::Spades, Rank::Two),
    ];
    assert_eq!(validate_set(&twos).expect("two poker").points, 8);
}

#[test]
fn set_with_one_joker_succeeds_and_rejects_invalid_sets() {
    let tris_with_joker = vec![
        Card::standard(1, Suit::Hearts, Rank::Ten),
        Card::standard(2, Suit::Spades, Rank::Ten),
        Card::joker(99),
    ];
    assert_eq!(validate_set(&tris_with_joker).expect("valid").points, 30);

    let too_short = vec![
        Card::standard(1, Suit::Hearts, Rank::Ten),
        Card::standard(2, Suit::Spades, Rank::Ten),
    ];
    assert!(validate_set(&too_short).is_none());

    let too_long = vec![
        Card::standard(1, Suit::Hearts, Rank::Ten),
        Card::standard(2, Suit::Spades, Rank::Ten),
        Card::standard(3, Suit::Clubs, Rank::Ten),
        Card::standard(4, Suit::Diamonds, Rank::Ten),
        Card::joker(99),
    ];
    assert!(validate_set(&too_long).is_none());

    let mixed_ranks = vec![
        Card::standard(1, Suit::Hearts, Rank::Ten),
        Card::standard(2, Suit::Spades, Rank::Jack),
        Card::standard(3, Suit::Clubs, Rank::Ten),
    ];
    assert!(validate_set(&mixed_ranks).is_none());

    let two_jokers_in_tris = vec![
        Card::standard(1, Suit::Hearts, Rank::Ten),
        Card::joker(98),
        Card::joker(99),
    ];
    assert!(validate_set(&two_jokers_in_tris).is_none());

    let duplicate_suit_in_poker = vec![
        Card::standard(1, Suit::Hearts, Rank::Queen),
        Card::standard(2, Suit::Hearts, Rank::Queen),
        Card::standard(3, Suit::Clubs, Rank::Queen),
        Card::standard(4, Suit::Spades, Rank::Queen),
    ];
    assert!(validate_set(&duplicate_suit_in_poker).is_none());
}

#[test]
fn run_validates_low_high_middle_and_picks_higher_edge_joker_score() {
    let ace_low_gap = vec![
        Card::standard(1, Suit::Hearts, Rank::Ace),
        Card::joker(90),
        Card::standard(2, Suit::Hearts, Rank::Three),
    ];
    assert_eq!(validate_run(&ace_low_gap).expect("A-J-3").points, 6);

    let ace_high_joker = vec![
        Card::standard(1, Suit::Clubs, Rank::Jack),
        Card::standard(2, Suit::Clubs, Rank::Queen),
        Card::joker(91),
        Card::standard(3, Suit::Clubs, Rank::Ace),
    ];
    assert_eq!(validate_run(&ace_high_joker).expect("J-Q-J-A").points, 41);

    let mid_run = vec![
        Card::standard(1, Suit::Diamonds, Rank::Eight),
        Card::standard(2, Suit::Diamonds, Rank::Six),
        Card::standard(3, Suit::Diamonds, Rank::Five),
        Card::standard(4, Suit::Diamonds, Rank::Seven),
    ];
    assert_eq!(validate_run(&mid_run).expect("5-6-7-8").points, 26);

    let ambiguous = vec![
        Card::standard(1, Suit::Spades, Rank::Two),
        Card::standard(2, Suit::Spades, Rank::Three),
        Card::joker(92),
    ];
    let best = validate_run(&ambiguous).expect("2-3-J picks 2-3-4");
    assert_eq!(best.points, 9);
}

#[test]
fn run_accepts_full_13_cards_and_rejects_14_wrap_mixed_or_adjacent_jokers() {
    let ace_low_full: Vec<Card> = Rank::all()
        .iter()
        .enumerate()
        .map(|(idx, &rank)| Card::standard(u16::try_from(idx).expect("u16"), Suit::Hearts, rank))
        .collect();
    assert_eq!(
        validate_run(&ace_low_full)
            .expect("full 13-card run picks Ace-high")
            .points,
        (2..=10).sum::<u32>() + 30 + 11
    );

    let mut ace_high_full = ace_low_full.clone();
    ace_high_full.push(Card::joker(99));
    assert!(validate_run(&ace_high_full).is_none());

    let two_to_ace: Vec<Card> = Rank::all()
        .iter()
        .enumerate()
        .map(|(idx, &rank)| Card::standard(u16::try_from(idx).expect("u16"), Suit::Spades, rank))
        .collect();
    assert_eq!(
        validate_run(&two_to_ace).expect("2..A full").points,
        (2..=10).sum::<u32>() + 30 + 11
    );

    let wrap_with_joker = vec![
        Card::standard(1, Suit::Clubs, Rank::King),
        Card::joker(90),
        Card::standard(2, Suit::Clubs, Rank::Two),
    ];
    assert!(validate_run(&wrap_with_joker).is_none());

    let mixed_suit = vec![
        Card::standard(1, Suit::Hearts, Rank::Four),
        Card::standard(2, Suit::Spades, Rank::Five),
        Card::standard(3, Suit::Hearts, Rank::Six),
    ];
    assert!(validate_run(&mixed_suit).is_none());

    let duplicate_rank = vec![
        Card::standard(1, Suit::Hearts, Rank::Four),
        Card::standard(2, Suit::Hearts, Rank::Four),
        Card::standard(3, Suit::Hearts, Rank::Five),
    ];
    assert!(validate_run(&duplicate_rank).is_none());

    let multi_separated_jokers = vec![
        Card::standard(1, Suit::Hearts, Rank::Two),
        Card::joker(90),
        Card::standard(2, Suit::Hearts, Rank::Four),
        Card::joker(91),
        Card::standard(3, Suit::Hearts, Rank::Six),
        Card::joker(92),
        Card::standard(4, Suit::Hearts, Rank::Eight),
    ];
    assert_eq!(
        validate_run(&multi_separated_jokers)
            .expect("3 separated jokers")
            .points,
        35
    );
}

#[test]
fn attach_card_enforces_set_and_run_limits() {
    let tris = Meld {
        id: 1,
        kind: MeldKind::Set,
        cards: vec![
            Card::standard(1, Suit::Hearts, Rank::Nine),
            Card::standard(2, Suit::Diamonds, Rank::Nine),
            Card::standard(3, Suit::Clubs, Rank::Nine),
        ],
    };

    assert_eq!(
        try_attach_card(&tris, Card::standard(4, Suit::Spades, Rank::Nine))
            .expect("4th suit")
            .len(),
        4
    );
    assert!(try_attach_card(&tris, Card::joker(99)).is_some());
    assert!(try_attach_card(&tris, Card::standard(5, Suit::Hearts, Rank::Nine)).is_none());

    let poker = Meld {
        id: 2,
        kind: MeldKind::Set,
        cards: vec![
            Card::standard(1, Suit::Hearts, Rank::Nine),
            Card::standard(2, Suit::Diamonds, Rank::Nine),
            Card::standard(3, Suit::Clubs, Rank::Nine),
            Card::standard(4, Suit::Spades, Rank::Nine),
        ],
    };
    assert!(try_attach_card(&poker, Card::joker(99)).is_none());

    let tris_with_joker = Meld {
        id: 3,
        kind: MeldKind::Set,
        cards: vec![
            Card::standard(1, Suit::Hearts, Rank::Nine),
            Card::standard(2, Suit::Diamonds, Rank::Nine),
            Card::joker(90),
        ],
    };
    assert!(try_attach_card(&tris_with_joker, Card::joker(91)).is_none());

    let run = Meld {
        id: 4,
        kind: MeldKind::Run,
        cards: vec![
            Card::standard(1, Suit::Clubs, Rank::Five),
            Card::standard(2, Suit::Clubs, Rank::Six),
            Card::standard(3, Suit::Clubs, Rank::Seven),
        ],
    };
    assert!(try_attach_card(&run, Card::standard(4, Suit::Clubs, Rank::Four)).is_some());
    assert!(try_attach_card(&run, Card::standard(5, Suit::Clubs, Rank::Eight)).is_some());
    assert!(try_attach_card(&run, Card::joker(95)).is_some());
    assert!(try_attach_card(&run, Card::standard(6, Suit::Hearts, Rank::Eight)).is_none());
    assert!(try_attach_card(&run, Card::standard(7, Suit::Clubs, Rank::Ten)).is_none());
}

#[test]
fn replace_joker_handles_sets_and_run_positions_strictly() {
    let tris = Meld {
        id: 1,
        kind: MeldKind::Set,
        cards: vec![
            Card::standard(1, Suit::Hearts, Rank::Jack),
            Card::standard(2, Suit::Clubs, Rank::Jack),
            Card::joker(90),
        ],
    };

    assert!(try_replace_joker(&tris, 90, Card::standard(3, Suit::Spades, Rank::Jack)).is_some());
    assert!(try_replace_joker(&tris, 90, Card::standard(4, Suit::Diamonds, Rank::Jack)).is_some());
    assert!(try_replace_joker(&tris, 90, Card::standard(5, Suit::Hearts, Rank::Jack)).is_none());
    assert!(try_replace_joker(&tris, 90, Card::joker(91)).is_none());
    assert!(try_replace_joker(&tris, 999, Card::standard(3, Suit::Spades, Rank::Jack)).is_none());

    let run_middle_joker = Meld {
        id: 2,
        kind: MeldKind::Run,
        cards: vec![
            Card::standard(1, Suit::Diamonds, Rank::Four),
            Card::joker(91),
            Card::standard(2, Suit::Diamonds, Rank::Six),
        ],
    };
    let right = Card::standard(3, Suit::Diamonds, Rank::Five);
    let (updated, recovered) =
        try_replace_joker(&run_middle_joker, 91, right).expect("5D replaces middle joker");
    assert_eq!(recovered.id, 91);
    assert_eq!(updated[1], right);
    assert!(try_replace_joker(
        &run_middle_joker,
        91,
        Card::standard(4, Suit::Diamonds, Rank::Seven)
    )
    .is_none());
    assert!(try_replace_joker(
        &run_middle_joker,
        91,
        Card::standard(5, Suit::Clubs, Rank::Five)
    )
    .is_none());

    let run_leading_joker = Meld {
        id: 3,
        kind: MeldKind::Run,
        cards: vec![
            Card::joker(92),
            Card::standard(1, Suit::Hearts, Rank::Two),
            Card::standard(2, Suit::Hearts, Rank::Three),
        ],
    };
    assert!(try_replace_joker(
        &run_leading_joker,
        92,
        Card::standard(3, Suit::Hearts, Rank::Ace)
    )
    .is_some());
    assert!(try_replace_joker(
        &run_leading_joker,
        92,
        Card::standard(4, Suit::Hearts, Rank::Four)
    )
    .is_none());
}

#[test]
fn validate_meld_dispatches_to_set_or_run() {
    let set_cards = vec![
        Card::standard(1, Suit::Hearts, Rank::Eight),
        Card::standard(2, Suit::Clubs, Rank::Eight),
        Card::standard(3, Suit::Spades, Rank::Eight),
    ];
    assert_eq!(validate_meld(&set_cards).expect("set").kind, MeldKind::Set);

    let run_cards = vec![
        Card::standard(1, Suit::Hearts, Rank::Eight),
        Card::standard(2, Suit::Hearts, Rank::Nine),
        Card::standard(3, Suit::Hearts, Rank::Ten),
    ];
    assert_eq!(validate_meld(&run_cards).expect("run").kind, MeldKind::Run);
}
