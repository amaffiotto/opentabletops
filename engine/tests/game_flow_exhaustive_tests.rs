//! Exhaustive game flow, guard rails, privacy, and card conservation invariant tests.

use std::collections::HashSet;

use opentabletop_engine::core::PlayerInfo;
use opentabletop_engine::games::scala40::{GameAction, Scala40Error, Scala40Game, TurnPhase};

/// Builds `count` distinct test players with deterministic names and avatar IDs.
fn make_players(count: usize) -> Vec<PlayerInfo> {
    (1..=count)
        .map(|i| PlayerInfo {
            id: format!("p{i}"),
            name: format!("Player {i}"),
            avatar: format!("avatar-{}", ((i - 1) % 6) + 1),
        })
        .collect()
}

#[test]
fn rejects_invalid_player_counts_and_accepts_two_through_six() {
    assert_eq!(
        Scala40Game::new(make_players(0), 1).expect_err("0 invalid"),
        Scala40Error::InvalidPlayerCount(0)
    );
    assert_eq!(
        Scala40Game::new(make_players(1), 1).expect_err("1 invalid"),
        Scala40Error::InvalidPlayerCount(1)
    );
    assert_eq!(
        Scala40Game::new(make_players(7), 1).expect_err("7 invalid"),
        Scala40Error::InvalidPlayerCount(7)
    );

    for count in 2..=6 {
        let game = Scala40Game::new(make_players(count), 99).expect("valid player count");
        let view = game.view_for("p1").expect("view p1");
        assert_eq!(view.players.len(), count);
        assert_eq!(view.deck_count, 108 - count * 13 - 1);
    }
}

#[test]
fn rejects_duplicate_and_unknown_player_ids() {
    let dup = vec![
        PlayerInfo {
            id: "same".to_string(),
            name: "A".to_string(),
            avatar: "avatar-1".to_string(),
        },
        PlayerInfo {
            id: "same".to_string(),
            name: "B".to_string(),
            avatar: "avatar-2".to_string(),
        },
    ];
    assert_eq!(
        Scala40Game::new(dup, 1).expect_err("dup rejected"),
        Scala40Error::DuplicatePlayerId("same".to_string())
    );

    let mut game = Scala40Game::new(make_players(2), 1).expect("valid");
    assert_eq!(
        game.view_for("ghost").expect_err("unknown view"),
        Scala40Error::UnknownPlayer("ghost".to_string())
    );
    assert_eq!(
        game.apply_action("ghost", GameAction::DrawFromDeck),
        Err(Scala40Error::UnknownPlayer("ghost".to_string()))
    );
}

#[test]
fn enforces_phase_and_turn_guards() {
    let mut game = Scala40Game::new(make_players(2), 5).expect("valid");
    let p1_card = game.view_for("p1").expect("v1").my_hand[0].id;

    assert_eq!(
        game.apply_action("p1", GameAction::Discard { card_id: p1_card }),
        Err(Scala40Error::InvalidPhase)
    );
    assert_eq!(
        game.apply_action(
            "p1",
            GameAction::OpenMelds {
                groups: vec![vec![p1_card]]
            }
        ),
        Err(Scala40Error::InvalidPhase)
    );
    assert_eq!(
        game.apply_action("p1", GameAction::StartNewRound),
        Err(Scala40Error::GameNotFinished)
    );
    assert_eq!(
        game.apply_action("p2", GameAction::DrawFromDeck),
        Err(Scala40Error::NotPlayersTurn)
    );

    game.apply_action("p1", GameAction::DrawFromDeck)
        .expect("draws");
    assert_eq!(
        game.apply_action("p1", GameAction::DrawFromDeck),
        Err(Scala40Error::InvalidPhase)
    );
    assert_eq!(
        game.apply_action(
            "p1",
            GameAction::PlayMeld {
                card_ids: vec![p1_card]
            }
        ),
        Err(Scala40Error::MustOpenFirst)
    );
    assert_eq!(
        game.apply_action(
            "p1",
            GameAction::AttachCard {
                meld_id: 1,
                card_id: p1_card
            }
        ),
        Err(Scala40Error::MustOpenFirst)
    );
    assert_eq!(
        game.apply_action(
            "p1",
            GameAction::ReplaceJoker {
                meld_id: 1,
                joker_id: 99,
                replacement_id: p1_card
            }
        ),
        Err(Scala40Error::MustOpenFirst)
    );
    assert_eq!(
        game.apply_action("p1", GameAction::Discard { card_id: 9999 }),
        Err(Scala40Error::CardNotInHand(9999))
    );
}

#[test]
fn filtered_views_never_leak_other_players_cards_and_preserve_avatars() {
    let game = Scala40Game::new(make_players(4), 2026).expect("4-player game");
    let mut seen_ids = HashSet::new();

    for i in 1..=4 {
        let pid = format!("p{i}");
        let view = game.view_for(&pid).expect("view");
        assert_eq!(view.my_hand.len(), 13);
        assert_eq!(
            view.players[i - 1].avatar,
            format!("avatar-{}", ((i - 1) % 6) + 1)
        );
        assert_eq!(view.players[i - 1].hand_count, 13);

        for card in &view.my_hand {
            assert!(
                seen_ids.insert(card.id),
                "card {} leaked between players",
                card.id
            );
        }
    }

    let top = game
        .view_for("p1")
        .expect("p1")
        .discard_top
        .expect("discard top");
    assert!(seen_ids.insert(top.id));
    assert_eq!(seen_ids.len(), 53);
}

#[test]
fn rejects_duplicate_card_ids_and_empty_opening_groups() {
    let mut game = Scala40Game::new(make_players(2), 11).expect("valid");
    game.apply_action("p1", GameAction::DrawFromDeck)
        .expect("draw");
    let hand = game.view_for("p1").expect("view").my_hand;

    assert_eq!(
        game.apply_action("p1", GameAction::OpenMelds { groups: vec![] }),
        Err(Scala40Error::InvalidMeld)
    );
    assert_eq!(
        game.apply_action(
            "p1",
            GameAction::OpenMelds {
                groups: vec![vec![hand[0].id, hand[0].id, hand[1].id]]
            }
        ),
        Err(Scala40Error::DuplicateCardInAction(hand[0].id))
    );
}

#[test]
fn card_conservation_holds_across_300_turns_with_reshuffles() {
    let mut game = Scala40Game::new(make_players(4), 777).expect("valid 4-player game");
    let mut saw_reshuffle = false;

    for turn in 0..300_usize {
        let active_id = format!("p{}", (turn % 4) + 1);
        let before = game.view_for(&active_id).expect("before draw");
        assert_eq!(before.phase, TurnPhase::Draw);
        assert_eq!(before.current_turn_player_id, active_id);

        if before.deck_count == 0 {
            saw_reshuffle = true;
        }
        game.apply_action(&active_id, GameAction::DrawFromDeck)
            .expect("draw succeeds");

        let after_draw = game.view_for(&active_id).expect("after draw");
        assert_card_conservation(&after_draw);

        let discard_id = after_draw.my_hand[0].id;
        game.apply_action(
            &active_id,
            GameAction::Discard {
                card_id: discard_id,
            },
        )
        .expect("discard succeeds");

        let after_discard = game.view_for(&active_id).expect("after discard");
        assert_card_conservation(&after_discard);
    }

    assert!(
        saw_reshuffle,
        "expected at least one deck reshuffle in 300 turns"
    );
}

/// Asserts that total physical card count across deck, discard, hands, and table equals 108.
fn assert_card_conservation(view: &opentabletop_engine::games::scala40::PlayerView) {
    let hands_total: usize = view.players.iter().map(|p| p.hand_count).sum();
    let melds_total: usize = view.table_melds.iter().map(|m| m.cards.len()).sum();
    let total = view.deck_count + view.discard_count + hands_total + melds_total;
    assert_eq!(total, 108, "card conservation violated: got {total}");
}

#[test]
fn tracks_wins_losses_and_consecutive_streaks_across_rounds() {
    let mut game = Scala40Game::new(make_players(2), 101).expect("valid 2-player game");

    game.apply_action("p2", GameAction::Forfeit)
        .expect("p2 forfeits round 1");
    let r1 = game.view_for("p1").expect("r1 view");
    assert_eq!(r1.phase, TurnPhase::GameOver);
    assert_eq!(r1.winner_id.as_deref(), Some("p1"));
    assert_eq!(r1.forfeited_player_id.as_deref(), Some("p2"));
    assert_eq!(
        (
            r1.players[0].wins,
            r1.players[0].losses,
            r1.players[0].streak
        ),
        (1, 0, 1)
    );
    assert_eq!(
        (
            r1.players[1].wins,
            r1.players[1].losses,
            r1.players[1].streak
        ),
        (0, 1, -1)
    );

    game.apply_action("p2", GameAction::StartNewRound)
        .expect("guest can start round 2");
    game.apply_action("p2", GameAction::Forfeit)
        .expect("p2 forfeits round 2");
    let r2 = game.view_for("p1").expect("r2 view");
    assert_eq!(
        (
            r2.players[0].wins,
            r2.players[0].losses,
            r2.players[0].streak
        ),
        (2, 0, 2)
    );
    assert_eq!(
        (
            r2.players[1].wins,
            r2.players[1].losses,
            r2.players[1].streak
        ),
        (0, 2, -2)
    );

    game.apply_action("p1", GameAction::StartNewRound)
        .expect("round 3 starts");
    game.apply_action("p1", GameAction::Forfeit)
        .expect("p1 forfeits round 3");
    let r3 = game.view_for("p2").expect("r3 view");
    assert_eq!(r3.winner_id.as_deref(), Some("p2"));
    assert_eq!(
        (
            r3.players[0].wins,
            r3.players[0].losses,
            r3.players[0].streak
        ),
        (2, 1, -1)
    );
    assert_eq!(
        (
            r3.players[1].wins,
            r3.players[1].losses,
            r3.players[1].streak
        ),
        (1, 2, 1)
    );
}

#[test]
fn forfeit_works_out_of_turn_and_in_three_player_games() {
    let mut game = Scala40Game::new(make_players(3), 202).expect("valid 3-player game");

    game.apply_action("p3", GameAction::Forfeit)
        .expect("p3 forfeits out of turn");
    let after_first = game.view_for("p1").expect("view after first forfeit");
    assert_eq!(after_first.phase, TurnPhase::Draw);
    assert_eq!(after_first.winner_id, None);
    assert_card_conservation(&after_first);
    assert_eq!(
        (
            after_first.players[2].wins,
            after_first.players[2].losses,
            after_first.players[2].streak
        ),
        (0, 1, -1)
    );
    assert_eq!(
        game.apply_action("p3", GameAction::Forfeit),
        Err(Scala40Error::InvalidPhase)
    );

    game.apply_action("p1", GameAction::Forfeit)
        .expect("p1 forfeits leaving p2 as winner");
    let final_view = game.view_for("p2").expect("final view");
    assert_eq!(final_view.phase, TurnPhase::GameOver);
    assert_eq!(final_view.winner_id.as_deref(), Some("p2"));
    assert_card_conservation(&final_view);
    assert_eq!(
        (
            final_view.players[0].losses,
            final_view.players[1].wins,
            final_view.players[2].losses
        ),
        (1, 1, 1)
    );
}
