//! Unit and integration tests for the pure Rust multiplayer Blackjack engine.

use opentabletop_engine::core::{Card, PlayerInfo, Rank, Suit};
use opentabletop_engine::games::blackjack::{
    score_hand, BlackjackAction, BlackjackError, BlackjackGame, BlackjackPhase, BlackjackSettings,
    HandOutcome,
};

fn solo_players() -> Vec<PlayerInfo> {
    vec![PlayerInfo {
        id: "p1".to_string(),
        name: "Andrea".to_string(),
        avatar: "avatar-1".to_string(),
    }]
}

fn two_players() -> Vec<PlayerInfo> {
    vec![
        PlayerInfo {
            id: "p1".to_string(),
            name: "Andrea".to_string(),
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
fn scores_soft_hard_blackjack_and_bust_hands() {
    let soft = score_hand(
        &[
            Card::standard(1, Suit::Hearts, Rank::Ace),
            Card::standard(2, Suit::Spades, Rank::Six),
        ],
        false,
    );
    assert_eq!(soft.total, 17);
    assert!(soft.is_soft);
    assert!(!soft.is_blackjack);

    let hard = score_hand(
        &[
            Card::standard(1, Suit::Hearts, Rank::Ace),
            Card::standard(2, Suit::Spades, Rank::Six),
            Card::standard(3, Suit::Clubs, Rank::Eight),
        ],
        false,
    );
    assert_eq!(hard.total, 15);
    assert!(!hard.is_soft);

    let natural = score_hand(
        &[
            Card::standard(1, Suit::Diamonds, Rank::Ace),
            Card::standard(2, Suit::Clubs, Rank::King),
        ],
        false,
    );
    assert!(natural.is_blackjack);

    let split_21 = score_hand(
        &[
            Card::standard(1, Suit::Diamonds, Rank::Ace),
            Card::standard(2, Suit::Clubs, Rank::King),
        ],
        true,
    );
    assert_eq!(split_21.total, 21);
    assert!(!split_21.is_blackjack);
}

#[test]
fn validates_player_count_and_settings() {
    assert_eq!(
        BlackjackGame::new(vec![], 1, BlackjackSettings::default()).unwrap_err(),
        BlackjackError::InvalidPlayerCount
    );
    assert_eq!(
        BlackjackGame::new(
            solo_players(),
            1,
            BlackjackSettings {
                starting_balance: 5,
                winning_target: None,
            }
        )
        .unwrap_err(),
        BlackjackError::InvalidSettings
    );
    assert_eq!(
        BlackjackGame::new(
            solo_players(),
            1,
            BlackjackSettings {
                starting_balance: 1000,
                winning_target: Some(900),
            }
        )
        .unwrap_err(),
        BlackjackError::InvalidSettings
    );

    let three_players: Vec<PlayerInfo> = (1..=3)
        .map(|i| PlayerInfo {
            id: format!("p{i}"),
            name: format!("Player {i}"),
            avatar: format!("avatar-{i}"),
        })
        .collect();
    assert!(BlackjackGame::new(three_players.clone(), 1, BlackjackSettings::default()).is_ok());

    let mut four_players = three_players;
    four_players.push(PlayerInfo {
        id: "p4".to_string(),
        name: "Player 4".to_string(),
        avatar: "avatar-4".to_string(),
    });
    assert_eq!(
        BlackjackGame::new(four_players, 1, BlackjackSettings::default()).unwrap_err(),
        BlackjackError::InvalidPlayerCount
    );
}

#[test]
fn supports_multiplayer_betting_turn_order_and_hole_card_hiding() {
    let settings = BlackjackSettings {
        starting_balance: 500,
        winning_target: None,
    };
    let mut game = BlackjackGame::new(two_players(), 42, settings).unwrap();
    game.apply_action("p1", BlackjackAction::PlaceBet { bet: 50 })
        .unwrap();
    assert_eq!(game.view_for("p1").unwrap().phase, BlackjackPhase::Betting);
    assert_eq!(
        game.apply_action("p1", BlackjackAction::PlaceBet { bet: 50 }),
        Err(BlackjackError::AlreadyBet)
    );

    game.apply_action("p2", BlackjackAction::PlaceBet { bet: 100 })
        .unwrap();
    let p1_view = game.view_for("p1").unwrap();
    assert_eq!(p1_view.shoe_remaining, 306);
    if p1_view.phase == BlackjackPhase::PlayerTurn {
        assert!(p1_view.dealer_hole_hidden);
        assert_eq!(p1_view.dealer_cards.len(), 1);
        assert_eq!(
            game.apply_action("p2", BlackjackAction::Stand),
            Err(BlackjackError::NotPlayersTurn)
        );
        game.apply_action("p1", BlackjackAction::Stand).unwrap();
        if game.view_for("p2").unwrap().phase == BlackjackPhase::PlayerTurn {
            game.apply_action("p2", BlackjackAction::Stand).unwrap();
        }
    }
    while game.view_for("p1").unwrap().phase == BlackjackPhase::Insurance {
        let target = if !game.view_for("p1").unwrap().seats[0].insurance_decided {
            "p1"
        } else {
            "p2"
        };
        game.apply_action(target, BlackjackAction::DeclineInsurance)
            .unwrap();
    }
    while game.view_for("p1").unwrap().phase == BlackjackPhase::PlayerTurn {
        let active_id = game.view_for("p1").unwrap().seats
            [game.view_for("p1").unwrap().active_seat_index]
            .id
            .clone();
        game.apply_action(&active_id, BlackjackAction::Stand)
            .unwrap();
    }
    let end = game.view_for("p1").unwrap();
    assert_eq!(end.phase, BlackjackPhase::RoundOver);
    assert!(!end.dealer_hole_hidden);
    assert!(end.seats[0].hands[0].outcome.is_some());
    assert!(end.seats[1].hands[0].outcome.is_some());
}

#[test]
fn detects_winning_target_and_resets_on_start_new_match() {
    let settings = BlackjackSettings {
        starting_balance: 1000,
        winning_target: Some(1200),
    };
    let mut found_winner = false;
    for seed in 1_u64..150 {
        let mut game = BlackjackGame::new(solo_players(), seed, settings).unwrap();
        game.apply_action("p1", BlackjackAction::PlaceBet { bet: 500 })
            .unwrap();
        if game.view_for("p1").unwrap().phase == BlackjackPhase::Insurance {
            game.apply_action("p1", BlackjackAction::DeclineInsurance)
                .unwrap();
        }
        if game.view_for("p1").unwrap().phase == BlackjackPhase::PlayerTurn {
            game.apply_action("p1", BlackjackAction::Stand).unwrap();
        }
        let end = game.view_for("p1").unwrap();
        if end.match_winner_id.as_deref() == Some("p1") {
            assert!(end.seats[0].balance >= 1200);
            game.apply_action("p1", BlackjackAction::StartNewMatch)
                .unwrap();
            let reset = game.view_for("p1").unwrap();
            assert_eq!(reset.seats[0].balance, 1000);
            assert!(reset.match_winner_id.is_none());
            assert_eq!(reset.phase, BlackjackPhase::Betting);
            found_winner = true;
            break;
        }
    }
    assert!(
        found_winner,
        "Expected at least one seed hitting winning_target"
    );
}

#[test]
fn resolves_natural_bj_double_split_and_insurance() {
    let mut found_bj = false;
    let mut found_split = false;
    let mut found_insurance = false;
    let mut found_double = false;

    for seed in 1_u64..400 {
        let mut game =
            BlackjackGame::new(solo_players(), seed, BlackjackSettings::default()).unwrap();
        game.apply_action("p1", BlackjackAction::PlaceBet { bet: 100 })
            .unwrap();
        let view = game.view_for("p1").unwrap();

        if view.phase == BlackjackPhase::RoundOver
            && view.seats[0].hands[0].outcome == Some(HandOutcome::Blackjack)
        {
            assert_eq!(view.seats[0].hands[0].payout, 250);
            assert_eq!(view.seats[0].balance, 1150);
            found_bj = true;
        }

        if view.phase == BlackjackPhase::Insurance && !found_insurance {
            game.apply_action("p1", BlackjackAction::TakeInsurance)
                .unwrap();
            let after_ins = game.view_for("p1").unwrap();
            assert_eq!(after_ins.seats[0].insurance_bet, 50);
            if after_ins.phase == BlackjackPhase::PlayerTurn {
                game.apply_action("p1", BlackjackAction::Stand).unwrap();
            }
            assert_eq!(
                game.view_for("p1").unwrap().phase,
                BlackjackPhase::RoundOver
            );
            found_insurance = true;
        }

        if view.can_split && !found_split {
            game.apply_action("p1", BlackjackAction::Split).unwrap();
            assert_eq!(game.view_for("p1").unwrap().seats[0].hands.len(), 2);
            while game.view_for("p1").unwrap().phase == BlackjackPhase::PlayerTurn {
                game.apply_action("p1", BlackjackAction::Stand).unwrap();
            }
            let end = game.view_for("p1").unwrap();
            assert_eq!(end.phase, BlackjackPhase::RoundOver);
            found_split = true;
        }

        if view.can_double && !found_double {
            game.apply_action("p1", BlackjackAction::DoubleDown)
                .unwrap();
            let end = game.view_for("p1").unwrap();
            assert_eq!(end.phase, BlackjackPhase::RoundOver);
            assert!(end.seats[0].hands[0].doubled);
            assert_eq!(end.seats[0].hands[0].bet, 200);
            found_double = true;
        }

        if found_bj && found_split && found_insurance && found_double {
            break;
        }
    }

    assert!(found_bj);
    assert!(found_split);
    assert!(found_insurance);
    assert!(found_double);
}

#[test]
fn going_all_in_and_losing_ends_match_at_zero_chips() {
    let settings = BlackjackSettings {
        starting_balance: 100,
        winning_target: Some(500),
    };
    let mut found_bust_out = false;

    for seed in 1_u64..100 {
        let mut game = BlackjackGame::new(solo_players(), seed, settings).unwrap();
        game.apply_action("p1", BlackjackAction::PlaceBet { bet: 100 })
            .unwrap();
        while game.view_for("p1").unwrap().phase == BlackjackPhase::Insurance {
            game.apply_action("p1", BlackjackAction::DeclineInsurance)
                .unwrap();
        }
        while game.view_for("p1").unwrap().phase == BlackjackPhase::PlayerTurn {
            game.apply_action("p1", BlackjackAction::Stand).unwrap();
        }
        let end = game.view_for("p1").unwrap();
        if end.seats[0].balance == 0 {
            assert!(end.seats[0].eliminated);
            assert!(end.match_ended);
            assert!(end.match_winner_id.is_none());
            assert!(!end.can_bet);
            assert_eq!(
                game.apply_action("p1", BlackjackAction::PlaceBet { bet: 1 }),
                Err(BlackjackError::InvalidPhase)
            );
            game.apply_action("p1", BlackjackAction::StartNewMatch)
                .unwrap();
            let reset = game.view_for("p1").unwrap();
            assert_eq!(reset.seats[0].balance, 100);
            assert!(!reset.seats[0].eliminated);
            assert!(!reset.match_ended);
            assert!(reset.can_bet);
            found_bust_out = true;
            break;
        }
    }

    assert!(found_bust_out, "Expected at least one all-in loss seed");
}
