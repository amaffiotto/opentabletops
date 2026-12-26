//! Integration tests for core decks, Scala 40 meld validation, and match flow.

use opentabletop_engine::core::{Card, Deck, PlayerInfo, Rank, Suit};
use opentabletop_engine::games::scala40::{
    meld::{try_attach_card, try_replace_joker, validate_meld},
    GameAction, Meld, MeldKind, Scala40Error, Scala40Game, TurnPhase,
};

/// Creates two standard test players for match tests.
fn two_players() -> Vec<PlayerInfo> {
    vec![
        PlayerInfo {
            id: "p1".to_string(),
            name: "Marco".to_string(),
            avatar: "avatar-1".to_string(),
        },
        PlayerInfo {
            id: "p2".to_string(),
            name: "Giulia".to_string(),
            avatar: "avatar-2".to_string(),
        },
    ]
}

#[test]
fn french_deck_has_108_unique_cards_for_scala40() {
    let deck = Deck::new_french(2, 4);
    assert_eq!(deck.len(), 108);
}

#[test]
fn validates_tris_and_poker_with_points() {
    let tris = vec![
        Card::standard(1, Suit::Hearts, Rank::Ace),
        Card::standard(2, Suit::Diamonds, Rank::Ace),
        Card::standard(3, Suit::Spades, Rank::Ace),
    ];
    let validated = validate_meld(&tris).expect("valid Ace tris");
    assert_eq!(validated.kind, MeldKind::Set);
    assert_eq!(validated.points, 33);

    let poker_with_joker = vec![
        Card::standard(4, Suit::Hearts, Rank::King),
        Card::standard(5, Suit::Clubs, Rank::King),
        Card::standard(6, Suit::Spades, Rank::King),
        Card::joker(99),
    ];
    let validated_poker = validate_meld(&poker_with_joker).expect("valid King poker with Joker");
    assert_eq!(validated_poker.kind, MeldKind::Set);
    assert_eq!(validated_poker.points, 40);
}

#[test]
fn rejects_duplicate_suit_in_set_and_two_jokers_in_set() {
    let duplicate_suit = vec![
        Card::standard(1, Suit::Hearts, Rank::Seven),
        Card::standard(2, Suit::Hearts, Rank::Seven),
        Card::standard(3, Suit::Clubs, Rank::Seven),
    ];
    assert!(validate_meld(&duplicate_suit).is_none());

    let two_jokers = vec![
        Card::standard(1, Suit::Hearts, Rank::Seven),
        Card::standard(2, Suit::Clubs, Rank::Seven),
        Card::joker(90),
        Card::joker(91),
    ];
    assert!(validate_meld(&two_jokers).is_none());
}

#[test]
fn validates_low_ace_and_high_ace_runs_and_rejects_wrap() {
    let low_run = vec![
        Card::standard(1, Suit::Hearts, Rank::Three),
        Card::standard(2, Suit::Hearts, Rank::Ace),
        Card::standard(3, Suit::Hearts, Rank::Two),
    ];
    let validated_low = validate_meld(&low_run).expect("A-2-3 is valid");
    assert_eq!(validated_low.kind, MeldKind::Run);
    assert_eq!(validated_low.points, 6);

    let high_run = vec![
        Card::standard(4, Suit::Spades, Rank::Ace),
        Card::standard(5, Suit::Spades, Rank::Queen),
        Card::standard(6, Suit::Spades, Rank::King),
    ];
    let validated_high = validate_meld(&high_run).expect("Q-K-A is valid");
    assert_eq!(validated_high.kind, MeldKind::Run);
    assert_eq!(validated_high.points, 31);

    let wrap_run = vec![
        Card::standard(7, Suit::Clubs, Rank::King),
        Card::standard(8, Suit::Clubs, Rank::Ace),
        Card::standard(9, Suit::Clubs, Rank::Two),
    ];
    assert!(validate_meld(&wrap_run).is_none());
}

#[test]
fn rejects_adjacent_jokers_in_run_and_allows_separated_jokers() {
    let adjacent = vec![
        Card::standard(1, Suit::Diamonds, Rank::Four),
        Card::joker(90),
        Card::joker(91),
        Card::standard(2, Suit::Diamonds, Rank::Seven),
    ];
    assert!(validate_meld(&adjacent).is_none());

    let separated = vec![
        Card::standard(1, Suit::Diamonds, Rank::Three),
        Card::joker(90),
        Card::standard(2, Suit::Diamonds, Rank::Five),
        Card::joker(91),
        Card::standard(3, Suit::Diamonds, Rank::Seven),
    ];
    let validated = validate_meld(&separated).expect("separated Jokers in Run are valid");
    assert_eq!(validated.points, 3 + 4 + 5 + 6 + 7);
}

#[test]
fn attaches_card_and_replaces_joker_in_run_and_set() {
    let run_meld = Meld {
        id: 1,
        kind: MeldKind::Run,
        cards: vec![
            Card::standard(1, Suit::Spades, Rank::Queen),
            Card::standard(2, Suit::Spades, Rank::King),
            Card::joker(100),
        ],
    };

    let attached = try_attach_card(&run_meld, Card::standard(3, Suit::Spades, Rank::Jack))
        .expect("Jack attaches to Q-K-Jolly");
    assert_eq!(attached.len(), 4);

    let wrong_rep = Card::standard(4, Suit::Hearts, Rank::Ace);
    assert!(try_replace_joker(&run_meld, 100, wrong_rep).is_none());

    let right_rep = Card::standard(5, Suit::Spades, Rank::Ace);
    let (updated, recovered) =
        try_replace_joker(&run_meld, 100, right_rep).expect("Ace of Spades replaces high Joker");
    assert_eq!(recovered.id, 100);
    assert_eq!(updated[2], right_rep);
}

#[test]
fn initial_deal_and_turn_rotation_hide_opponent_cards() {
    let mut game = Scala40Game::new(two_players(), 42).expect("valid match");

    let p1_view = game.view_for("p1").expect("p1 view");
    let p2_view = game.view_for("p2").expect("p2 view");
    assert_eq!(p1_view.my_hand.len(), 13);
    assert_eq!(p2_view.my_hand.len(), 13);
    assert_eq!(p1_view.deck_count, 108 - 26 - 1);
    assert_eq!(p1_view.phase, TurnPhase::Draw);
    assert_eq!(p1_view.current_turn_player_id, "p1");
    assert_eq!(p1_view.players[0].avatar, "avatar-1");
    assert_ne!(p1_view.my_hand, p2_view.my_hand);

    assert_eq!(
        game.apply_action("p1", GameAction::DrawFromDiscard),
        Err(Scala40Error::CannotDrawDiscardBeforeOpening)
    );
    assert_eq!(
        game.apply_action("p2", GameAction::DrawFromDeck),
        Err(Scala40Error::NotPlayersTurn)
    );

    game.apply_action("p1", GameAction::DrawFromDeck)
        .expect("p1 draws");
    let after_draw = game.view_for("p1").expect("p1 view after draw");
    assert_eq!(after_draw.my_hand.len(), 14);
    assert_eq!(after_draw.phase, TurnPhase::Play);

    let discard_id = after_draw.my_hand[0].id;
    game.apply_action(
        "p1",
        GameAction::Discard {
            card_id: discard_id,
        },
    )
    .expect("p1 discards");

    let next_view = game.view_for("p2").expect("p2 view on turn 2");
    assert_eq!(next_view.current_turn_player_id, "p2");
    assert_eq!(next_view.phase, TurnPhase::Draw);
    assert_eq!(next_view.discard_top.map(|c| c.id), Some(discard_id));
}
