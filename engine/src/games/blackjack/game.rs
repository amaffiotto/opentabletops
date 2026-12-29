//! Authoritative state machine for 1–3 player 6-deck Blackjack (3:2, dealer stands on all 17s).

use std::collections::HashSet;

use rand::rngs::StdRng;
use rand::SeedableRng;
use serde::{Deserialize, Serialize};

use crate::core::{Card, CardKind, Deck, PlayerId, PlayerInfo, Rank};

use super::action::{BlackjackAction, BlackjackPhase, BlackjackSettings, HandOutcome};
use super::error::BlackjackError;

const MIN_PLAYERS: usize = 1;
const MAX_PLAYERS: usize = 3;
const SHOE_DECKS: u8 = 6;
const RESHUFFLE_THRESHOLD: usize = 52;
const MIN_STARTING_BALANCE: u32 = 10;
const MAX_STARTING_BALANCE: u32 = 1_000_000;
const MIN_BET: u32 = 1;

/// Evaluated Blackjack total for a sequence of cards.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct HandScore {
    pub total: u8,
    pub is_soft: bool,
    pub is_blackjack: bool,
    pub is_bust: bool,
}

/// Public snapshot of one hand belonging to a seated player.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BlackjackHandView {
    pub cards: Vec<Card>,
    pub bet: u32,
    pub total: u8,
    pub is_soft: bool,
    pub is_blackjack: bool,
    pub is_bust: bool,
    pub doubled: bool,
    pub outcome: Option<HandOutcome>,
    pub payout: u32,
}

/// Public snapshot of one player seat at the Blackjack table.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BlackjackSeatView {
    pub id: PlayerId,
    pub name: String,
    pub avatar: String,
    pub balance: u32,
    pub eliminated: bool,
    pub pending_bet: Option<u32>,
    pub hands: Vec<BlackjackHandView>,
    pub insurance_bet: u32,
    pub insurance_payout: u32,
    pub insurance_decided: bool,
    pub last_net_delta: i64,
    pub wins: u32,
    pub losses: u32,
    pub pushes: u32,
}

/// Complete client-safe view of the multiplayer Blackjack table tailored for a viewer.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BlackjackView {
    pub phase: BlackjackPhase,
    pub settings: BlackjackSettings,
    pub shoe_remaining: usize,
    pub dealer_cards: Vec<Card>,
    pub dealer_hole_hidden: bool,
    pub dealer_total: u8,
    pub dealer_is_soft: bool,
    pub dealer_is_blackjack: bool,
    pub dealer_is_bust: bool,
    pub seats: Vec<BlackjackSeatView>,
    pub active_seat_index: usize,
    pub active_hand_index: usize,
    pub match_winner_id: Option<PlayerId>,
    pub match_ended: bool,
    pub round_number: u32,
    pub can_bet: bool,
    pub can_hit: bool,
    pub can_stand: bool,
    pub can_double: bool,
    pub can_split: bool,
    pub can_insure: bool,
    pub is_my_turn: bool,
}

#[derive(Debug, Clone)]
struct HandState {
    cards: Vec<Card>,
    bet: u32,
    doubled: bool,
    from_split: bool,
    outcome: Option<HandOutcome>,
    payout: u32,
}

#[derive(Debug, Clone)]
struct SeatState {
    id: PlayerId,
    name: String,
    avatar: String,
    balance: u32,
    eliminated: bool,
    pending_bet: Option<u32>,
    hands: Vec<HandState>,
    insurance_bet: u32,
    insurance_payout: u32,
    insurance_decided: bool,
    round_start_balance: u32,
    last_net_delta: i64,
    wins: u32,
    losses: u32,
    pushes: u32,
}

/// Pure Rust state machine for 1–3 player 6-deck Blackjack.
#[derive(Debug, Clone)]
pub struct BlackjackGame {
    shoe: Deck,
    rng: StdRng,
    settings: BlackjackSettings,
    phase: BlackjackPhase,
    dealer_cards: Vec<Card>,
    seats: Vec<SeatState>,
    active_seat_index: usize,
    active_hand_index: usize,
    match_winner_id: Option<PlayerId>,
    match_ended: bool,
    round_number: u32,
}

impl BlackjackGame {
    /// Creates a new multiplayer Blackjack match with `players`, `seed`, and `settings`.
    pub fn new(
        players: Vec<PlayerInfo>,
        seed: u64,
        settings: BlackjackSettings,
    ) -> Result<Self, BlackjackError> {
        validate_players(&players)?;
        validate_settings(settings)?;

        let mut rng = StdRng::seed_from_u64(seed);
        let mut shoe = Deck::new_french(SHOE_DECKS, 0);
        shoe.shuffle(&mut rng);

        let seats = players
            .into_iter()
            .map(|info| SeatState {
                id: info.id,
                name: info.name,
                avatar: info.avatar,
                balance: settings.starting_balance,
                eliminated: false,
                pending_bet: None,
                hands: Vec::new(),
                insurance_bet: 0,
                insurance_payout: 0,
                insurance_decided: false,
                round_start_balance: settings.starting_balance,
                last_net_delta: 0,
                wins: 0,
                losses: 0,
                pushes: 0,
            })
            .collect();

        Ok(Self {
            shoe,
            rng,
            settings,
            phase: BlackjackPhase::Betting,
            dealer_cards: Vec::new(),
            seats,
            active_seat_index: 0,
            active_hand_index: 0,
            match_winner_id: None,
            match_ended: false,
            round_number: 0,
        })
    }

    /// Validates and executes an action submitted by `player_id`.
    pub fn apply_action(
        &mut self,
        player_id: &str,
        action: BlackjackAction,
    ) -> Result<(), BlackjackError> {
        let seat_idx = self.find_seat_index(player_id)?;

        match action {
            BlackjackAction::StartNewMatch => self.handle_start_new_match(),
            BlackjackAction::PlaceBet { bet } => self.handle_place_bet(seat_idx, bet),
            BlackjackAction::TakeInsurance => self.handle_take_insurance(seat_idx),
            BlackjackAction::DeclineInsurance => self.handle_decline_insurance(seat_idx),
            BlackjackAction::Hit => self.handle_hit(seat_idx),
            BlackjackAction::Stand => self.handle_stand(seat_idx),
            BlackjackAction::DoubleDown => self.handle_double_down(seat_idx),
            BlackjackAction::Split => self.handle_split(seat_idx),
        }
    }

    /// Builds a client-safe view hiding the dealer's hole card until resolution.
    pub fn view_for(&self, viewer_id: &str) -> Result<BlackjackView, BlackjackError> {
        let viewer_idx = self.find_seat_index(viewer_id)?;
        let hole_hidden = matches!(
            self.phase,
            BlackjackPhase::Insurance | BlackjackPhase::PlayerTurn
        ) && self.dealer_cards.len() >= 2;

        let dealer_cards = if hole_hidden {
            self.dealer_cards.iter().take(1).copied().collect()
        } else {
            self.dealer_cards.clone()
        };
        let dealer_score = score_hand(&dealer_cards, false);

        let seats = self.seats.iter().map(build_seat_view).collect();
        let viewer = &self.seats[viewer_idx];

        let can_bet = !self.match_ended
            && !viewer.eliminated
            && match self.phase {
                BlackjackPhase::Betting => viewer.pending_bet.is_none(),
                BlackjackPhase::RoundOver => viewer.balance >= MIN_BET,
                _ => false,
            };

        let is_my_turn = match self.phase {
            BlackjackPhase::Betting => viewer.pending_bet.is_none() && !viewer.eliminated,
            BlackjackPhase::Insurance => !viewer.insurance_decided && !viewer.hands.is_empty(),
            BlackjackPhase::PlayerTurn => self.active_seat_index == viewer_idx,
            BlackjackPhase::RoundOver => false,
        };

        let in_my_play =
            self.phase == BlackjackPhase::PlayerTurn && self.active_seat_index == viewer_idx;
        let can_insure = self.phase == BlackjackPhase::Insurance
            && !viewer.insurance_decided
            && seat_can_afford_insurance(viewer);

        Ok(BlackjackView {
            phase: self.phase,
            settings: self.settings,
            shoe_remaining: self.shoe.len(),
            dealer_cards,
            dealer_hole_hidden: hole_hidden,
            dealer_total: dealer_score.total,
            dealer_is_soft: dealer_score.is_soft,
            dealer_is_blackjack: dealer_score.is_blackjack,
            dealer_is_bust: dealer_score.is_bust,
            seats,
            active_seat_index: self.active_seat_index,
            active_hand_index: self.active_hand_index,
            match_winner_id: self.match_winner_id.clone(),
            match_ended: self.match_ended,
            round_number: self.round_number,
            can_bet,
            can_hit: in_my_play,
            can_stand: in_my_play,
            can_double: in_my_play && self.can_double_active(),
            can_split: in_my_play && self.can_split_active(),
            can_insure,
            is_my_turn,
        })
    }

    /// Resets every seat to the Host's `starting_balance` for a fresh session match.
    fn handle_start_new_match(&mut self) -> Result<(), BlackjackError> {
        if !matches!(
            self.phase,
            BlackjackPhase::Betting | BlackjackPhase::RoundOver
        ) {
            return Err(BlackjackError::InvalidPhase);
        }
        self.phase = BlackjackPhase::Betting;
        self.dealer_cards.clear();
        self.match_winner_id = None;
        self.match_ended = false;
        self.active_seat_index = 0;
        self.active_hand_index = 0;
        self.round_number = 0;
        self.reshuffle_if_needed();

        for seat in &mut self.seats {
            seat.balance = self.settings.starting_balance;
            seat.round_start_balance = self.settings.starting_balance;
            seat.eliminated = false;
            seat.pending_bet = None;
            seat.hands.clear();
            seat.insurance_bet = 0;
            seat.insurance_payout = 0;
            seat.insurance_decided = false;
            seat.last_net_delta = 0;
            seat.wins = 0;
            seat.losses = 0;
            seat.pushes = 0;
        }
        Ok(())
    }

    /// Locks a player's wager and deals immediately once all active seats have bet.
    fn handle_place_bet(&mut self, seat_idx: usize, bet: u32) -> Result<(), BlackjackError> {
        if self.match_ended {
            return Err(BlackjackError::InvalidPhase);
        }
        if self.phase == BlackjackPhase::RoundOver {
            self.begin_betting_phase();
        }
        if self.phase != BlackjackPhase::Betting {
            return Err(BlackjackError::InvalidPhase);
        }

        let seat = self
            .seats
            .get_mut(seat_idx)
            .ok_or_else(|| BlackjackError::UnknownPlayer(seat_idx.to_string()))?;
        if seat.eliminated {
            return Err(BlackjackError::InsufficientBalance);
        }
        if seat.pending_bet.is_some() {
            return Err(BlackjackError::AlreadyBet);
        }
        if bet < MIN_BET {
            return Err(BlackjackError::InvalidBet);
        }
        if bet > seat.balance {
            return Err(BlackjackError::InsufficientBalance);
        }

        seat.round_start_balance = seat.balance;
        seat.balance -= bet;
        seat.pending_bet = Some(bet);

        let all_ready = self
            .seats
            .iter()
            .all(|s| s.eliminated || s.pending_bet.is_some());
        if all_ready {
            self.deal_round()?;
        }
        Ok(())
    }

    /// Prepares a fresh betting phase after a settled round, eliminating zero-chip seats.
    fn begin_betting_phase(&mut self) {
        self.phase = BlackjackPhase::Betting;
        self.dealer_cards.clear();
        self.active_seat_index = 0;
        self.active_hand_index = 0;
        for seat in &mut self.seats {
            seat.pending_bet = None;
            seat.hands.clear();
            seat.insurance_bet = 0;
            seat.insurance_payout = 0;
            seat.insurance_decided = false;
            seat.last_net_delta = 0;
            if seat.balance < MIN_BET {
                seat.eliminated = true;
            }
        }
    }

    /// Deals two cards to each betting seat and two cards to the dealer.
    fn deal_round(&mut self) -> Result<(), BlackjackError> {
        self.reshuffle_if_needed();
        self.round_number += 1;
        self.dealer_cards.clear();

        let betting_indices: Vec<usize> = self
            .seats
            .iter()
            .enumerate()
            .filter_map(|(idx, s)| s.pending_bet.map(|_| idx))
            .collect();

        for &idx in &betting_indices {
            let bet = self.seats[idx].pending_bet.unwrap_or(0);
            self.seats[idx].hands = vec![HandState {
                cards: Vec::with_capacity(2),
                bet,
                doubled: false,
                from_split: false,
                outcome: None,
                payout: 0,
            }];
            self.seats[idx].insurance_decided = false;
        }

        for _ in 0..2 {
            for &idx in &betting_indices {
                let card = self.draw_card()?;
                self.seats[idx].hands[0].cards.push(card);
            }
            let dealer_card = self.draw_card()?;
            self.dealer_cards.push(dealer_card);
        }

        if card_is_ace(self.dealer_cards[0]) && self.any_seat_can_insure() {
            for seat in &mut self.seats {
                if seat.hands.is_empty() || !seat_can_afford_insurance(seat) {
                    seat.insurance_decided = true;
                }
            }
            self.phase = BlackjackPhase::Insurance;
            return Ok(());
        }

        self.enter_player_turn_or_resolve();
        Ok(())
    }

    /// Records an insurance wager for `seat_idx` and advances once all seats decide.
    fn handle_take_insurance(&mut self, seat_idx: usize) -> Result<(), BlackjackError> {
        if self.phase != BlackjackPhase::Insurance {
            return Err(BlackjackError::InsuranceUnavailable);
        }
        let seat = &mut self.seats[seat_idx];
        if seat.insurance_decided || !seat_can_afford_insurance(seat) {
            return Err(BlackjackError::InsuranceUnavailable);
        }
        let cost = seat.hands[0].bet / 2;
        seat.balance -= cost;
        seat.insurance_bet = cost;
        seat.insurance_decided = true;

        self.finish_insurance_if_ready();
        Ok(())
    }

    /// Declines insurance for `seat_idx` and advances once all seats decide.
    fn handle_decline_insurance(&mut self, seat_idx: usize) -> Result<(), BlackjackError> {
        if self.phase != BlackjackPhase::Insurance {
            return Err(BlackjackError::InsuranceUnavailable);
        }
        let seat = &mut self.seats[seat_idx];
        if seat.insurance_decided {
            return Err(BlackjackError::InsuranceUnavailable);
        }
        seat.insurance_decided = true;

        self.finish_insurance_if_ready();
        Ok(())
    }

    /// Pays 2:1 insurance on dealer Blackjack once every seat has decided.
    fn finish_insurance_if_ready(&mut self) {
        if !self.seats.iter().all(|s| s.insurance_decided) {
            return;
        }
        if score_hand(&self.dealer_cards, false).is_blackjack {
            for seat in &mut self.seats {
                if seat.insurance_bet > 0 {
                    let payout = seat.insurance_bet.saturating_mul(3);
                    seat.insurance_payout = payout;
                    seat.balance = seat.balance.saturating_add(payout);
                }
            }
            self.resolve_round();
            return;
        }
        self.enter_player_turn_or_resolve();
    }

    /// Draws one additional card for the active player's active hand.
    fn handle_hit(&mut self, seat_idx: usize) -> Result<(), BlackjackError> {
        self.ensure_active_seat(seat_idx)?;
        let card = self.draw_card()?;
        let hand = &mut self.seats[seat_idx].hands[self.active_hand_index];
        hand.cards.push(card);

        if score_hand(&hand.cards, hand.from_split).total >= 21 {
            self.advance_turn_or_resolve();
        }
        Ok(())
    }

    /// Ends play on the active hand and advances to the next hand/seat or dealer turn.
    fn handle_stand(&mut self, seat_idx: usize) -> Result<(), BlackjackError> {
        self.ensure_active_seat(seat_idx)?;
        self.advance_turn_or_resolve();
        Ok(())
    }

    /// Doubles the active hand's wager, deals exactly one card, and advances.
    fn handle_double_down(&mut self, seat_idx: usize) -> Result<(), BlackjackError> {
        self.ensure_active_seat(seat_idx)?;
        if !self.can_double_active() {
            return Err(BlackjackError::CannotDouble);
        }
        let card = self.draw_card()?;
        let seat = &mut self.seats[seat_idx];
        let hand = &mut seat.hands[self.active_hand_index];
        seat.balance -= hand.bet;
        hand.bet *= 2;
        hand.doubled = true;
        hand.cards.push(card);
        self.advance_turn_or_resolve();
        Ok(())
    }

    /// Splits a matching-value two-card hand into two independent hands for the active seat.
    fn handle_split(&mut self, seat_idx: usize) -> Result<(), BlackjackError> {
        self.ensure_active_seat(seat_idx)?;
        if !self.can_split_active() {
            return Err(BlackjackError::CannotSplit);
        }
        let extra_a = self.draw_card()?;
        let extra_b = self.draw_card()?;
        let seat = &mut self.seats[seat_idx];
        let original = seat.hands.pop().ok_or(BlackjackError::CannotSplit)?;
        let (card_a, card_b) = match (original.cards.first(), original.cards.get(1)) {
            (Some(&first), Some(&second)) => (first, second),
            _ => return Err(BlackjackError::CannotSplit),
        };

        seat.balance -= original.bet;
        seat.hands = vec![
            HandState {
                cards: vec![card_a, extra_a],
                bet: original.bet,
                doubled: false,
                from_split: true,
                outcome: None,
                payout: 0,
            },
            HandState {
                cards: vec![card_b, extra_b],
                bet: original.bet,
                doubled: false,
                from_split: true,
                outcome: None,
                payout: 0,
            },
        ];
        self.active_hand_index = 0;

        if score_hand(&seat.hands[0].cards, true).total == 21 {
            self.advance_turn_or_resolve();
        }
        Ok(())
    }

    /// Finds the first playable non-BJ hand after deal, or resolves immediately if none exist.
    fn enter_player_turn_or_resolve(&mut self) {
        if score_hand(&self.dealer_cards, false).is_blackjack {
            self.resolve_round();
            return;
        }
        if let Some((s_idx, h_idx)) = self.find_next_playable_hand(0, 0) {
            self.active_seat_index = s_idx;
            self.active_hand_index = h_idx;
            self.phase = BlackjackPhase::PlayerTurn;
            return;
        }
        self.resolve_round();
    }

    /// Advances to the next playable hand/seat or triggers dealer play and payouts.
    fn advance_turn_or_resolve(&mut self) {
        if let Some((s_idx, h_idx)) =
            self.find_next_playable_hand(self.active_seat_index, self.active_hand_index + 1)
        {
            self.active_seat_index = s_idx;
            self.active_hand_index = h_idx;
            return;
        }
        self.resolve_round();
    }

    /// Searches forward from `(start_seat, start_hand)` for the next hand below 21.
    fn find_next_playable_hand(
        &self,
        start_seat: usize,
        start_hand: usize,
    ) -> Option<(usize, usize)> {
        for (s_idx, seat) in self.seats.iter().enumerate().skip(start_seat) {
            let first_h = if s_idx == start_seat { start_hand } else { 0 };
            for (h_idx, hand) in seat.hands.iter().enumerate().skip(first_h) {
                let score = score_hand(&hand.cards, hand.from_split);
                if score.total < 21 {
                    return Some((s_idx, h_idx));
                }
            }
        }
        None
    }

    /// Plays the dealer hand to 17 (if needed), settles all bets, and checks match win target.
    fn resolve_round(&mut self) {
        let needs_draw = self.seats.iter().flat_map(|s| &s.hands).any(|hand| {
            let score = score_hand(&hand.cards, hand.from_split);
            !score.is_bust && !score.is_blackjack
        });
        let dealer_bj = score_hand(&self.dealer_cards, false).is_blackjack;

        if needs_draw && !dealer_bj {
            while score_hand(&self.dealer_cards, false).total < 17 {
                if let Some(card) = self.shoe.draw() {
                    self.dealer_cards.push(card);
                } else {
                    break;
                }
            }
        }

        let dealer_score = score_hand(&self.dealer_cards, false);
        for seat in &mut self.seats {
            if seat.hands.is_empty() {
                continue;
            }
            let mut total_payout = 0_u32;
            for hand in &mut seat.hands {
                let player_score = score_hand(&hand.cards, hand.from_split);
                let (outcome, payout) = settle_hand(player_score, dealer_score, hand.bet);
                hand.outcome = Some(outcome);
                hand.payout = payout;
                total_payout = total_payout.saturating_add(payout);
                match outcome {
                    HandOutcome::Blackjack | HandOutcome::Win => seat.wins += 1,
                    HandOutcome::Push => seat.pushes += 1,
                    HandOutcome::Lose | HandOutcome::Bust => seat.losses += 1,
                }
            }
            seat.balance = seat.balance.saturating_add(total_payout);
            seat.last_net_delta = i64::from(seat.balance) - i64::from(seat.round_start_balance);
            if seat.balance < MIN_BET {
                seat.eliminated = true;
            }
        }

        self.check_match_winner();
        self.phase = BlackjackPhase::RoundOver;
    }

    /// Sets `match_ended` and `match_winner_id` on target reached, zero-chip loss, or last survivor.
    fn check_match_winner(&mut self) {
        if let Some(target) = self.settings.winning_target {
            let winner = self
                .seats
                .iter()
                .filter(|s| s.balance >= target)
                .max_by_key(|s| s.balance);
            if let Some(seat) = winner {
                self.match_winner_id = Some(seat.id.clone());
                self.match_ended = true;
                return;
            }
        }

        let survivors: Vec<&SeatState> =
            self.seats.iter().filter(|s| s.balance >= MIN_BET).collect();
        if survivors.is_empty() {
            self.match_winner_id = None;
            self.match_ended = true;
            return;
        }
        if self.seats.len() >= 2 && survivors.len() == 1 {
            self.match_winner_id = Some(survivors[0].id.clone());
            self.match_ended = true;
        }
    }

    /// Ensures the engine is in `PlayerTurn` and owned by `seat_idx`.
    fn ensure_active_seat(&self, seat_idx: usize) -> Result<(), BlackjackError> {
        if self.phase != BlackjackPhase::PlayerTurn {
            return Err(BlackjackError::InvalidPhase);
        }
        if self.active_seat_index != seat_idx {
            return Err(BlackjackError::NotPlayersTurn);
        }
        Ok(())
    }

    /// Returns true if any active betting seat can afford insurance.
    fn any_seat_can_insure(&self) -> bool {
        self.seats.iter().any(seat_can_afford_insurance)
    }

    /// Returns true if the active hand can legally double down.
    fn can_double_active(&self) -> bool {
        if self.phase != BlackjackPhase::PlayerTurn {
            return false;
        }
        let Some(seat) = self.seats.get(self.active_seat_index) else {
            return false;
        };
        let Some(hand) = seat.hands.get(self.active_hand_index) else {
            return false;
        };
        hand.cards.len() == 2 && seat.balance >= hand.bet
    }

    /// Returns true if the active seat holds a single splittable pair with sufficient balance.
    fn can_split_active(&self) -> bool {
        if self.phase != BlackjackPhase::PlayerTurn {
            return false;
        }
        let Some(seat) = self.seats.get(self.active_seat_index) else {
            return false;
        };
        if seat.hands.len() != 1 {
            return false;
        }
        let hand = &seat.hands[0];
        hand.cards.len() == 2
            && seat.balance >= hand.bet
            && card_bj_value(hand.cards[0]) == card_bj_value(hand.cards[1])
    }

    /// Looks up a seat index by player ID.
    fn find_seat_index(&self, player_id: &str) -> Result<usize, BlackjackError> {
        self.seats
            .iter()
            .position(|s| s.id == player_id)
            .ok_or_else(|| BlackjackError::UnknownPlayer(player_id.to_string()))
    }

    /// Draws the next card from the shoe, reshuffling if it becomes empty.
    fn draw_card(&mut self) -> Result<Card, BlackjackError> {
        if self.shoe.is_empty() {
            self.reshuffle_fresh_shoe();
        }
        self.shoe.draw().ok_or(BlackjackError::DeckEmpty)
    }

    /// Reshuffles the shoe when below the cut card threshold.
    fn reshuffle_if_needed(&mut self) {
        if self.shoe.len() < RESHUFFLE_THRESHOLD {
            self.reshuffle_fresh_shoe();
        }
    }

    /// Creates and shuffles a new 6-deck French shoe.
    fn reshuffle_fresh_shoe(&mut self) {
        self.shoe = Deck::new_french(SHOE_DECKS, 0);
        self.shoe.shuffle(&mut self.rng);
    }
}

/// Evaluates the Blackjack total, softness, natural-BJ, and bust status of a hand.
pub fn score_hand(cards: &[Card], from_split: bool) -> HandScore {
    let mut total: u8 = 0;
    let mut aces: u8 = 0;

    for card in cards {
        match card.kind {
            CardKind::Standard {
                rank: Rank::Ace, ..
            } => {
                aces += 1;
                total = total.saturating_add(11);
            }
            CardKind::Standard { rank, .. } => {
                total = total.saturating_add(rank_bj_value(rank));
            }
            CardKind::Joker => {}
        }
    }

    let mut soft_aces = aces;
    while total > 21 && soft_aces > 0 {
        total -= 10;
        soft_aces -= 1;
    }

    let is_blackjack = !from_split && cards.len() == 2 && total == 21;
    HandScore {
        total,
        is_soft: soft_aces > 0,
        is_blackjack,
        is_bust: total > 21,
    }
}

/// Converts an internal `SeatState` into its public `BlackjackSeatView`.
fn build_seat_view(seat: &SeatState) -> BlackjackSeatView {
    let hands = seat
        .hands
        .iter()
        .map(|hand| {
            let score = score_hand(&hand.cards, hand.from_split);
            BlackjackHandView {
                cards: hand.cards.clone(),
                bet: hand.bet,
                total: score.total,
                is_soft: score.is_soft,
                is_blackjack: score.is_blackjack,
                is_bust: score.is_bust,
                doubled: hand.doubled,
                outcome: hand.outcome,
                payout: hand.payout,
            }
        })
        .collect();

    BlackjackSeatView {
        id: seat.id.clone(),
        name: seat.name.clone(),
        avatar: seat.avatar.clone(),
        balance: seat.balance,
        eliminated: seat.eliminated,
        pending_bet: seat.pending_bet,
        hands,
        insurance_bet: seat.insurance_bet,
        insurance_payout: seat.insurance_payout,
        insurance_decided: seat.insurance_decided,
        last_net_delta: seat.last_net_delta,
        wins: seat.wins,
        losses: seat.losses,
        pushes: seat.pushes,
    }
}

/// Determines the outcome and total return payout (including stake) for one player hand.
fn settle_hand(player: HandScore, dealer: HandScore, bet: u32) -> (HandOutcome, u32) {
    if player.is_bust {
        return (HandOutcome::Bust, 0);
    }
    if player.is_blackjack && dealer.is_blackjack {
        return (HandOutcome::Push, bet);
    }
    if player.is_blackjack {
        let profit = bet.saturating_mul(3).div_ceil(2);
        return (HandOutcome::Blackjack, bet.saturating_add(profit));
    }
    if dealer.is_blackjack {
        return (HandOutcome::Lose, 0);
    }
    if dealer.is_bust || player.total > dealer.total {
        return (HandOutcome::Win, bet.saturating_mul(2));
    }
    if player.total == dealer.total {
        return (HandOutcome::Push, bet);
    }
    (HandOutcome::Lose, 0)
}

/// Validates player count and uniqueness of IDs.
fn validate_players(players: &[PlayerInfo]) -> Result<(), BlackjackError> {
    if !(MIN_PLAYERS..=MAX_PLAYERS).contains(&players.len()) {
        return Err(BlackjackError::InvalidPlayerCount);
    }
    let mut seen = HashSet::with_capacity(players.len());
    for player in players {
        if !seen.insert(&player.id) {
            return Err(BlackjackError::DuplicatePlayerId);
        }
    }
    Ok(())
}

/// Validates starting chip balance and optional winning target constraints.
fn validate_settings(settings: BlackjackSettings) -> Result<(), BlackjackError> {
    if !(MIN_STARTING_BALANCE..=MAX_STARTING_BALANCE).contains(&settings.starting_balance) {
        return Err(BlackjackError::InvalidSettings);
    }
    if let Some(target) = settings.winning_target {
        if target <= settings.starting_balance || target > MAX_STARTING_BALANCE * 10 {
            return Err(BlackjackError::InvalidSettings);
        }
    }
    Ok(())
}

/// Returns true if a seat holds an initial hand and enough balance for half-bet insurance.
fn seat_can_afford_insurance(seat: &SeatState) -> bool {
    let Some(hand) = seat.hands.first() else {
        return false;
    };
    let cost = hand.bet / 2;
    cost >= 1 && seat.balance >= cost
}

/// Returns the base Blackjack point value of a card (Ace = 11, faces = 10).
fn card_bj_value(card: Card) -> u8 {
    match card.kind {
        CardKind::Standard { rank, .. } => rank_bj_value(rank),
        CardKind::Joker => 0,
    }
}

/// Maps a standard rank to its Blackjack point value.
fn rank_bj_value(rank: Rank) -> u8 {
    match rank {
        Rank::Ace => 11,
        Rank::Two => 2,
        Rank::Three => 3,
        Rank::Four => 4,
        Rank::Five => 5,
        Rank::Six => 6,
        Rank::Seven => 7,
        Rank::Eight => 8,
        Rank::Nine => 9,
        Rank::Ten | Rank::Jack | Rank::Queen | Rank::King => 10,
    }
}

/// Returns true when `card` is an Ace.
fn card_is_ace(card: Card) -> bool {
    matches!(
        card.kind,
        CardKind::Standard {
            rank: Rank::Ace,
            ..
        }
    )
}
