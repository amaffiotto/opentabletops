//! Authoritative state machine for Italian Scala 40.

use std::collections::HashSet;

use rand::rngs::StdRng;
use rand::SeedableRng;

use crate::core::{Card, Deck, PlayerId, PlayerInfo};

use super::action::{GameAction, MatchSettings, TurnPhase};
use super::error::Scala40Error;
use super::meld::{try_attach_card, try_replace_joker, validate_meld, Meld};
use super::view::{PlayerView, PublicPlayerState};
use crate::core::{CardKind, Rank};

const MIN_PLAYERS: usize = 2;
const MAX_PLAYERS: usize = 6;
const DECK_COUNT: u8 = 2;
const JOKER_COUNT: u8 = 4;
const INITIAL_HAND_SIZE: usize = 13;
const OPENING_MIN_POINTS: u32 = 40;
const MAX_RECENT_EVENTS: usize = 30;

#[derive(Debug, Clone)]
struct PlayerState {
    id: PlayerId,
    name: String,
    avatar: String,
    hand: Vec<Card>,
    has_opened: bool,
    forfeited: bool,
    wins: u32,
    losses: u32,
    streak: i32,
    total_points: u32,
    last_round_points: u32,
    eliminated: bool,
}

/// Complete authoritative state for an ongoing Scala 40 match.
#[derive(Debug, Clone)]
pub struct Scala40Game {
    players: Vec<PlayerState>,
    deck: Deck,
    discard_pile: Vec<Card>,
    table_melds: Vec<Meld>,
    turn_index: usize,
    phase: TurnPhase,
    winner_id: Option<PlayerId>,
    forfeited_player_id: Option<PlayerId>,
    match_winner_id: Option<PlayerId>,
    settings: MatchSettings,
    must_use_joker_id: Option<u16>,
    round_number: u32,
    next_meld_id: u32,
    recent_events: Vec<String>,
    rng: StdRng,
}

impl Scala40Game {
    /// Creates a new Scala 40 match with default settings from `seed`.
    pub fn new(players: Vec<PlayerInfo>, seed: u64) -> Result<Self, Scala40Error> {
        Self::new_with_settings(players, seed, MatchSettings::default())
    }

    /// Creates a new Scala 40 match with explicit `MatchSettings` and deterministic `seed`.
    pub fn new_with_settings(
        players: Vec<PlayerInfo>,
        seed: u64,
        settings: MatchSettings,
    ) -> Result<Self, Scala40Error> {
        validate_players(&players)?;

        let player_states = players
            .into_iter()
            .map(|info| PlayerState {
                id: info.id,
                name: info.name,
                avatar: info.avatar,
                hand: Vec::new(),
                has_opened: false,
                forfeited: false,
                wins: 0,
                losses: 0,
                streak: 0,
                total_points: 0,
                last_round_points: 0,
                eliminated: false,
            })
            .collect();

        let mut game = Self {
            players: player_states,
            deck: Deck::default(),
            discard_pile: Vec::new(),
            table_melds: Vec::new(),
            turn_index: 0,
            phase: TurnPhase::Draw,
            winner_id: None,
            forfeited_player_id: None,
            match_winner_id: None,
            settings,
            must_use_joker_id: None,
            round_number: 1,
            next_meld_id: 1,
            recent_events: Vec::new(),
            rng: StdRng::seed_from_u64(seed),
        };

        game.deal_round()?;
        Ok(game)
    }

    /// Validates and applies a player action to the authoritative game state.
    pub fn apply_action(
        &mut self,
        player_id: &str,
        action: GameAction,
    ) -> Result<(), Scala40Error> {
        if matches!(action, GameAction::StartNewRound) {
            return self.handle_start_new_round(player_id);
        }
        if matches!(action, GameAction::Forfeit) {
            return self.handle_forfeit(player_id);
        }

        self.ensure_active_player(player_id)?;

        match action {
            GameAction::DrawFromDeck => self.handle_draw_from_deck(),
            GameAction::DrawFromDiscard => self.handle_draw_from_discard(),
            GameAction::OpenMelds { groups } => self.handle_open_melds(&groups),
            GameAction::PlayMeld { card_ids } => self.handle_play_meld(&card_ids),
            GameAction::AttachCard { meld_id, card_id } => {
                self.handle_attach_card(meld_id, card_id)
            }
            GameAction::ReplaceJoker {
                meld_id,
                joker_id,
                replacement_id,
            } => self.handle_replace_joker(meld_id, joker_id, replacement_id),
            GameAction::Discard { card_id } => self.handle_discard(card_id),
            GameAction::Forfeit | GameAction::StartNewRound => Ok(()),
        }
    }

    /// Builds a filtered state snapshot safe to send directly to `player_id`.
    pub fn view_for(&self, player_id: &str) -> Result<PlayerView, Scala40Error> {
        let player = self
            .players
            .iter()
            .find(|p| p.id == player_id)
            .ok_or_else(|| Scala40Error::UnknownPlayer(player_id.to_string()))?;

        let current_turn_player_id = self.players[self.turn_index].id.clone();
        let must_use_joker_id = if current_turn_player_id == player_id {
            self.must_use_joker_id
        } else {
            None
        };

        let public_players = self
            .players
            .iter()
            .map(|p| PublicPlayerState {
                id: p.id.clone(),
                name: p.name.clone(),
                avatar: p.avatar.clone(),
                hand_count: p.hand.len(),
                has_opened: p.has_opened,
                wins: p.wins,
                losses: p.losses,
                streak: p.streak,
                total_points: p.total_points,
                last_round_points: p.last_round_points,
                eliminated: p.eliminated,
            })
            .collect();

        Ok(PlayerView {
            round_number: self.round_number,
            phase: self.phase,
            current_turn_player_id,
            winner_id: self.winner_id.clone(),
            forfeited_player_id: self.forfeited_player_id.clone(),
            scoring_enabled: self.settings.scoring_enabled,
            point_limit: self.settings.point_limit,
            match_winner_id: self.match_winner_id.clone(),
            deck_count: self.deck.len(),
            discard_top: self.discard_pile.last().copied(),
            discard_count: self.discard_pile.len(),
            table_melds: self.table_melds.clone(),
            my_hand: player.hand.clone(),
            my_has_opened: player.has_opened,
            must_use_joker_id,
            players: public_players,
            recent_events: self.recent_events.clone(),
        })
    }

    /// Deals fresh hands, a fresh deck, and the initial discard card for the current round.
    fn deal_round(&mut self) -> Result<(), Scala40Error> {
        self.deck = Deck::new_french(DECK_COUNT, JOKER_COUNT);
        self.deck.shuffle(&mut self.rng);
        self.discard_pile.clear();
        self.table_melds.clear();
        self.winner_id = None;
        self.forfeited_player_id = None;
        self.must_use_joker_id = None;
        self.phase = TurnPhase::Draw;
        self.next_meld_id = 1;

        for player in &mut self.players {
            player.hand.clear();
            player.has_opened = false;
            player.forfeited = false;
            player.last_round_points = 0;
            if player.eliminated {
                continue;
            }
            for _ in 0..INITIAL_HAND_SIZE {
                let card = self.deck.draw().ok_or(Scala40Error::DeckEmpty)?;
                player.hand.push(card);
            }
        }

        let first_discard = self.deck.draw().ok_or(Scala40Error::DeckEmpty)?;
        self.discard_pile.push(first_discard);
        self.push_event(format!("Inizio partita #{}", self.round_number));
        Ok(())
    }

    /// Verifies that `player_id` exists and is currently allowed to take a turn.
    fn ensure_active_player(&self, player_id: &str) -> Result<(), Scala40Error> {
        if !self.players.iter().any(|p| p.id == player_id) {
            return Err(Scala40Error::UnknownPlayer(player_id.to_string()));
        }
        if self.phase == TurnPhase::GameOver {
            return Err(Scala40Error::InvalidPhase);
        }
        if self.players[self.turn_index].id != player_id {
            return Err(Scala40Error::NotPlayersTurn);
        }
        Ok(())
    }

    /// Starts a fresh round after a game has ended, resetting series points if a match ended.
    fn handle_start_new_round(&mut self, player_id: &str) -> Result<(), Scala40Error> {
        if !self.players.iter().any(|p| p.id == player_id) {
            return Err(Scala40Error::UnknownPlayer(player_id.to_string()));
        }
        if self.phase != TurnPhase::GameOver {
            return Err(Scala40Error::GameNotFinished);
        }

        if self.match_winner_id.is_some() {
            for player in &mut self.players {
                player.total_points = 0;
                player.last_round_points = 0;
                player.eliminated = false;
            }
            self.match_winner_id = None;
        }

        self.round_number += 1;
        let preferred = usize::try_from(self.round_number - 1).unwrap_or(0) % self.players.len();
        self.turn_index = if self.players[preferred].eliminated {
            self.next_active_player_index(preferred)
        } else {
            preferred
        };
        self.deal_round()
    }

    /// Draws the top card of the deck, recycling the discard pile if needed.
    fn handle_draw_from_deck(&mut self) -> Result<(), Scala40Error> {
        self.require_phase(TurnPhase::Draw)?;
        if self.deck.is_empty() {
            self.reshuffle_discard_into_deck()?;
        }

        let card = self.deck.draw().ok_or(Scala40Error::DeckEmpty)?;
        let player_name = self.players[self.turn_index].name.clone();
        self.players[self.turn_index].hand.push(card);
        self.phase = TurnPhase::Play;
        self.push_event(format!("{player_name} ha pescato dal mazzo"));
        Ok(())
    }

    /// Draws the top card of the discard pile if the player has already opened.
    fn handle_draw_from_discard(&mut self) -> Result<(), Scala40Error> {
        self.require_phase(TurnPhase::Draw)?;
        if !self.players[self.turn_index].has_opened {
            return Err(Scala40Error::CannotDrawDiscardBeforeOpening);
        }

        let card = self
            .discard_pile
            .pop()
            .ok_or(Scala40Error::DiscardPileEmpty)?;
        let player_name = self.players[self.turn_index].name.clone();
        self.players[self.turn_index].hand.push(card);
        self.phase = TurnPhase::Play;
        self.push_event(format!("{player_name} ha pescato dagli scarti"));
        Ok(())
    }

    /// Validates and lays down one or more opening melds totaling at least 40 points.
    fn handle_open_melds(&mut self, groups: &[Vec<u16>]) -> Result<(), Scala40Error> {
        self.require_phase(TurnPhase::Play)?;
        if self.players[self.turn_index].has_opened {
            return Err(Scala40Error::AlreadyOpened);
        }
        if groups.is_empty() {
            return Err(Scala40Error::InvalidMeld);
        }

        let all_ids = flatten_unique_ids(groups)?;
        self.ensure_keeps_discard_card(all_ids.len())?;

        let mut validated_groups = Vec::with_capacity(groups.len());
        let mut total_points = 0_u32;

        for group_ids in groups {
            let cards = self.resolve_hand_cards(group_ids)?;
            let validated = validate_meld(&cards).ok_or(Scala40Error::InvalidMeld)?;
            total_points += validated.points;
            validated_groups.push(validated);
        }

        if total_points < OPENING_MIN_POINTS {
            return Err(Scala40Error::OpeningBelowThreshold(total_points));
        }

        self.remove_cards_from_current_hand(&all_ids);
        for validated in validated_groups {
            self.add_table_meld(validated.kind, validated.ordered_cards);
        }

        self.players[self.turn_index].has_opened = true;
        let player_name = self.players[self.turn_index].name.clone();
        self.push_event(format!("{player_name} ha aperto con {total_points} punti"));
        Ok(())
    }

    /// Validates and lays down a single new meld after the player has already opened.
    fn handle_play_meld(&mut self, card_ids: &[u16]) -> Result<(), Scala40Error> {
        self.require_phase(TurnPhase::Play)?;
        self.require_opened()?;

        let unique_ids = ensure_unique_ids(card_ids)?;
        self.ensure_keeps_discard_card(unique_ids.len())?;

        let cards = self.resolve_hand_cards(&unique_ids)?;
        let validated = validate_meld(&cards).ok_or(Scala40Error::InvalidMeld)?;

        self.remove_cards_from_current_hand(&unique_ids);
        self.clear_recovered_joker_if_used(&unique_ids);
        self.add_table_meld(validated.kind, validated.ordered_cards);

        let player_name = self.players[self.turn_index].name.clone();
        self.push_event(format!("{player_name} ha calato una combinazione"));
        Ok(())
    }

    /// Attaches a single card from hand onto an existing table meld.
    fn handle_attach_card(&mut self, meld_id: u32, card_id: u16) -> Result<(), Scala40Error> {
        self.require_phase(TurnPhase::Play)?;
        self.require_opened()?;
        self.ensure_keeps_discard_card(1)?;

        let card = self.find_hand_card(card_id)?;
        let meld_idx = self.find_meld_index(meld_id)?;
        let updated_cards = try_attach_card(&self.table_melds[meld_idx], card)
            .ok_or(Scala40Error::CannotAttachCard)?;

        self.remove_cards_from_current_hand(&[card_id]);
        self.clear_recovered_joker_if_used(&[card_id]);
        self.table_melds[meld_idx].cards = updated_cards;

        let player_name = self.players[self.turn_index].name.clone();
        self.push_event(format!("{player_name} ha attaccato una carta al tavolo"));
        Ok(())
    }

    /// Swaps a table Joker with its exact replacement card and requires using that Joker this turn.
    fn handle_replace_joker(
        &mut self,
        meld_id: u32,
        joker_id: u16,
        replacement_id: u16,
    ) -> Result<(), Scala40Error> {
        self.require_phase(TurnPhase::Play)?;
        self.require_opened()?;
        if self.must_use_joker_id.is_some() {
            return Err(Scala40Error::MustUseRecoveredJoker);
        }

        let replacement = self.find_hand_card(replacement_id)?;
        let meld_idx = self.find_meld_index(meld_id)?;
        let (updated_cards, recovered_joker) =
            try_replace_joker(&self.table_melds[meld_idx], joker_id, replacement)
                .ok_or(Scala40Error::CannotReplaceJoker)?;

        self.remove_cards_from_current_hand(&[replacement_id]);
        self.players[self.turn_index].hand.push(recovered_joker);
        self.table_melds[meld_idx].cards = updated_cards;
        self.must_use_joker_id = Some(recovered_joker.id);

        let player_name = self.players[self.turn_index].name.clone();
        self.push_event(format!("{player_name} ha raccolto un Jolly dal tavolo"));
        Ok(())
    }

    /// Discards one card to end the turn, or finishes the round if the player's hand is now empty.
    fn handle_discard(&mut self, card_id: u16) -> Result<(), Scala40Error> {
        self.require_phase(TurnPhase::Play)?;
        if self.must_use_joker_id.is_some() {
            return Err(Scala40Error::MustUseRecoveredJoker);
        }

        let card = self.find_hand_card(card_id)?;
        self.remove_cards_from_current_hand(&[card_id]);
        self.discard_pile.push(card);

        if self.players[self.turn_index].hand.is_empty() {
            self.finish_round();
            return Ok(());
        }

        let player_name = self.players[self.turn_index].name.clone();
        self.push_event(format!("{player_name} ha scartato"));
        self.turn_index = self.next_active_player_index(self.turn_index);
        self.phase = TurnPhase::Draw;
        Ok(())
    }

    /// Marks the active player as round winner and updates session wins, losses, and streaks.
    fn finish_round(&mut self) {
        let winner_idx = self.turn_index;
        let winner_name = self.players[winner_idx].name.clone();
        self.record_round_winner(winner_idx);
        self.push_event(format!("{winner_name} ha chiuso e vinto la partita!"));
    }

    /// Lets a seated player forfeit the current hand at any time, even outside their turn.
    fn handle_forfeit(&mut self, player_id: &str) -> Result<(), Scala40Error> {
        let forfeiter_idx = self
            .players
            .iter()
            .position(|p| p.id == player_id)
            .ok_or_else(|| Scala40Error::UnknownPlayer(player_id.to_string()))?;

        if self.phase == TurnPhase::GameOver
            || self.players[forfeiter_idx].forfeited
            || self.players[forfeiter_idx].eliminated
        {
            return Err(Scala40Error::InvalidPhase);
        }

        let returned_cards = std::mem::take(&mut self.players[forfeiter_idx].hand);
        let forfeit_penalty = if self.settings.scoring_enabled {
            hand_penalty_points(&returned_cards)
        } else {
            0
        };
        self.deck.push_all(returned_cards);
        self.deck.shuffle(&mut self.rng);

        let forfeiter = &mut self.players[forfeiter_idx];
        forfeiter.forfeited = true;
        forfeiter.losses += 1;
        forfeiter.streak = next_loss_streak(forfeiter.streak);
        if self.settings.scoring_enabled {
            forfeiter.last_round_points = forfeit_penalty;
            forfeiter.total_points = forfeiter.total_points.saturating_add(forfeit_penalty);
        }
        let forfeiter_name = forfeiter.name.clone();

        if self.turn_index == forfeiter_idx {
            self.must_use_joker_id = None;
        }
        self.forfeited_player_id = Some(player_id.to_string());

        let active_indices: Vec<usize> = self
            .players
            .iter()
            .enumerate()
            .filter_map(|(idx, p)| (!p.forfeited && !p.eliminated).then_some(idx))
            .collect();

        if active_indices.len() == 1 {
            let winner_idx = active_indices[0];
            let winner_name = self.players[winner_idx].name.clone();
            self.record_round_winner(winner_idx);
            self.push_event(format!(
                "{forfeiter_name} ha abbandonato: vince {winner_name}!"
            ));
            return Ok(());
        }

        self.push_event(format!("{forfeiter_name} ha abbandonato la mano"));
        if self.turn_index == forfeiter_idx {
            self.turn_index = self.next_active_player_index(forfeiter_idx);
            self.phase = TurnPhase::Draw;
        }
        Ok(())
    }

    /// Sets `winner_idx` as round winner, applies optional scoring/elimination, and updates streaks.
    fn record_round_winner(&mut self, winner_idx: usize) {
        let winner_id = self.players[winner_idx].id.clone();
        for (idx, player) in self.players.iter_mut().enumerate() {
            if idx == winner_idx {
                player.wins += 1;
                player.streak = next_win_streak(player.streak);
                if self.settings.scoring_enabled {
                    player.last_round_points = 0;
                }
                continue;
            }
            if player.eliminated {
                continue;
            }
            if !player.forfeited {
                player.losses += 1;
                player.streak = next_loss_streak(player.streak);
                if self.settings.scoring_enabled {
                    let penalty = hand_penalty_points(&player.hand);
                    player.last_round_points = penalty;
                    player.total_points = player.total_points.saturating_add(penalty);
                }
            }
        }
        self.apply_point_limit_eliminations(winner_idx);
        self.winner_id = Some(winner_id);
        self.phase = TurnPhase::GameOver;
    }

    /// Marks players exceeding the optional point limit as eliminated and sets `match_winner_id`.
    fn apply_point_limit_eliminations(&mut self, winner_idx: usize) {
        let Some(limit) = self
            .settings
            .point_limit
            .filter(|_| self.settings.scoring_enabled)
        else {
            return;
        };

        for player in &mut self.players {
            if !player.eliminated && player.total_points >= limit {
                player.eliminated = true;
            }
        }

        let remaining: Vec<usize> = self
            .players
            .iter()
            .enumerate()
            .filter_map(|(idx, p)| (!p.eliminated).then_some(idx))
            .collect();

        if remaining.len() == 1 {
            self.match_winner_id = Some(self.players[remaining[0]].id.clone());
            return;
        }
        if remaining.is_empty() {
            let best_idx = self
                .players
                .iter()
                .enumerate()
                .min_by_key(|(idx, p)| (p.total_points, usize::from(*idx != winner_idx)))
                .map(|(idx, _)| idx)
                .unwrap_or(winner_idx);
            self.match_winner_id = Some(self.players[best_idx].id.clone());
        }
    }

    /// Returns the next player index after `from_idx` who is neither forfeited nor eliminated.
    fn next_active_player_index(&self, from_idx: usize) -> usize {
        let total = self.players.len();
        for step in 1..=total {
            let candidate = (from_idx + step) % total;
            if !self.players[candidate].forfeited && !self.players[candidate].eliminated {
                return candidate;
            }
        }
        from_idx
    }

    /// Recycles all discard cards except the top card back into the deck and shuffles.
    fn reshuffle_discard_into_deck(&mut self) -> Result<(), Scala40Error> {
        if self.discard_pile.len() <= 1 {
            return Err(Scala40Error::DeckEmpty);
        }

        let top_card = self.discard_pile.pop().ok_or(Scala40Error::DeckEmpty)?;
        let recycled = std::mem::take(&mut self.discard_pile);
        self.discard_pile.push(top_card);

        self.deck.push_all(recycled);
        self.deck.shuffle(&mut self.rng);
        self.push_event("Il mazzo è stato rimescolato dagli scarti".to_string());
        Ok(())
    }

    /// Checks that the game is currently in `expected` phase.
    fn require_phase(&self, expected: TurnPhase) -> Result<(), Scala40Error> {
        if self.phase != expected {
            return Err(Scala40Error::InvalidPhase);
        }
        Ok(())
    }

    /// Checks that the active player has already completed their 40-point opening.
    fn require_opened(&self) -> Result<(), Scala40Error> {
        if !self.players[self.turn_index].has_opened {
            return Err(Scala40Error::MustOpenFirst);
        }
        Ok(())
    }

    /// Ensures the active player retains at least one card to perform the mandatory discard.
    fn ensure_keeps_discard_card(&self, cards_to_spend: usize) -> Result<(), Scala40Error> {
        let hand_len = self.players[self.turn_index].hand.len();
        if cards_to_spend >= hand_len {
            return Err(Scala40Error::MustKeepCardToDiscard);
        }
        Ok(())
    }

    /// Looks up a single card in the active player's hand.
    fn find_hand_card(&self, card_id: u16) -> Result<Card, Scala40Error> {
        self.players[self.turn_index]
            .hand
            .iter()
            .copied()
            .find(|card| card.id == card_id)
            .ok_or(Scala40Error::CardNotInHand(card_id))
    }

    /// Resolves a list of card IDs from the active player's hand.
    fn resolve_hand_cards(&self, card_ids: &[u16]) -> Result<Vec<Card>, Scala40Error> {
        card_ids.iter().map(|&id| self.find_hand_card(id)).collect()
    }

    /// Removes the specified card IDs from the active player's hand.
    fn remove_cards_from_current_hand(&mut self, card_ids: &[u16]) {
        self.players[self.turn_index]
            .hand
            .retain(|card| !card_ids.contains(&card.id));
    }

    /// Clears the pending recovered-Joker constraint if that Joker was played onto the table.
    fn clear_recovered_joker_if_used(&mut self, played_ids: &[u16]) {
        if let Some(joker_id) = self.must_use_joker_id {
            if played_ids.contains(&joker_id) {
                self.must_use_joker_id = None;
            }
        }
    }

    /// Finds the index of a table meld by its unique ID.
    fn find_meld_index(&self, meld_id: u32) -> Result<usize, Scala40Error> {
        self.table_melds
            .iter()
            .position(|meld| meld.id == meld_id)
            .ok_or(Scala40Error::MeldNotFound(meld_id))
    }

    /// Appends a new meld to the table and increments the meld ID counter.
    fn add_table_meld(&mut self, kind: super::meld::MeldKind, cards: Vec<Card>) {
        let id = self.next_meld_id;
        self.next_meld_id += 1;
        self.table_melds.push(Meld { id, kind, cards });
    }

    /// Records a human-readable event in the bounded game history log.
    fn push_event(&mut self, message: String) {
        if self.recent_events.len() >= MAX_RECENT_EVENTS {
            self.recent_events.remove(0);
        }
        self.recent_events.push(message);
    }
}

/// Validates initial player count and ensures every player ID is unique.
fn validate_players(players: &[PlayerInfo]) -> Result<(), Scala40Error> {
    if players.len() < MIN_PLAYERS || players.len() > MAX_PLAYERS {
        return Err(Scala40Error::InvalidPlayerCount(players.len()));
    }

    let mut seen = HashSet::with_capacity(players.len());
    for player in players {
        if !seen.insert(player.id.as_str()) {
            return Err(Scala40Error::DuplicatePlayerId(player.id.clone()));
        }
    }
    Ok(())
}

/// Flattens multiple card-ID groups while rejecting duplicates across all groups.
fn flatten_unique_ids(groups: &[Vec<u16>]) -> Result<Vec<u16>, Scala40Error> {
    let mut flat = Vec::new();
    let mut seen = HashSet::new();

    for group in groups {
        for &id in group {
            if !seen.insert(id) {
                return Err(Scala40Error::DuplicateCardInAction(id));
            }
            flat.push(id);
        }
    }
    Ok(flat)
}

/// Ensures all card IDs in a single action are unique.
fn ensure_unique_ids(card_ids: &[u16]) -> Result<Vec<u16>, Scala40Error> {
    let mut seen = HashSet::with_capacity(card_ids.len());
    for &id in card_ids {
        if !seen.insert(id) {
            return Err(Scala40Error::DuplicateCardInAction(id));
        }
    }
    Ok(card_ids.to_vec())
}

/// Computes the updated consecutive streak after a win.
fn next_win_streak(current: i32) -> i32 {
    if current > 0 {
        current + 1
    } else {
        1
    }
}

/// Computes the updated consecutive streak after a loss.
fn next_loss_streak(current: i32) -> i32 {
    if current < 0 {
        current - 1
    } else {
        -1
    }
}

/// Returns the Scala 40 end-of-round penalty value for a single card left in hand.
fn card_penalty_points(card: Card) -> u32 {
    match card.kind {
        CardKind::Joker => 25,
        CardKind::Standard { rank, .. } => match rank {
            Rank::Ace => 11,
            Rank::Jack | Rank::Queen | Rank::King => 10,
            other => u32::from(other.low_value()),
        },
    }
}

/// Sums the penalty points of all cards remaining in a player's hand.
fn hand_penalty_points(hand: &[Card]) -> u32 {
    hand.iter().copied().map(card_penalty_points).sum()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::{Rank, Suit};

    /// Builds a deterministic two-player game with controlled hands for rule edge-case tests.
    fn controlled_game(p1_hand: Vec<Card>, p2_hand: Vec<Card>) -> Scala40Game {
        let mut game = Scala40Game::new(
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
            ],
            7,
        )
        .expect("valid test game");
        game.players[0].hand = p1_hand;
        game.players[1].hand = p2_hand;
        game.phase = TurnPhase::Play;
        game
    }

    #[test]
    fn enforces_40_point_opening_and_allows_closing_for_win() {
        let hand = vec![
            Card::standard(1, Suit::Hearts, Rank::King),
            Card::standard(2, Suit::Diamonds, Rank::King),
            Card::standard(3, Suit::Clubs, Rank::King),
            Card::standard(4, Suit::Spades, Rank::King),
            Card::standard(5, Suit::Hearts, Rank::Two),
        ];
        let mut game = controlled_game(hand, vec![Card::standard(6, Suit::Clubs, Rank::Five)]);

        let below_40 = game.apply_action(
            "p1",
            GameAction::OpenMelds {
                groups: vec![vec![1, 2, 3]],
            },
        );
        assert_eq!(below_40, Err(Scala40Error::OpeningBelowThreshold(30)));

        game.apply_action(
            "p1",
            GameAction::OpenMelds {
                groups: vec![vec![1, 2, 3, 4]],
            },
        )
        .expect("40-point King poker opens");

        game.apply_action("p1", GameAction::Discard { card_id: 5 })
            .expect("final discard wins");

        let view = game.view_for("p1").expect("winner view");
        assert_eq!(view.phase, TurnPhase::GameOver);
        assert_eq!(view.winner_id.as_deref(), Some("p1"));
        assert_eq!(view.players[0].wins, 1);

        game.apply_action("p1", GameAction::StartNewRound)
            .expect("new round deals");
        let round2 = game.view_for("p1").expect("round 2 view");
        assert_eq!(round2.round_number, 2);
        assert_eq!(round2.phase, TurnPhase::Draw);
        assert_eq!(round2.current_turn_player_id, "p2");
    }

    #[test]
    fn joker_recovery_requires_playing_joker_before_discard() {
        let hand = vec![
            Card::standard(10, Suit::Spades, Rank::Ace),
            Card::standard(11, Suit::Hearts, Rank::Nine),
            Card::standard(12, Suit::Clubs, Rank::Nine),
            Card::standard(13, Suit::Diamonds, Rank::Four),
        ];
        let mut game = controlled_game(hand, vec![Card::standard(20, Suit::Clubs, Rank::Five)]);
        game.players[0].has_opened = true;
        game.add_table_meld(
            super::super::meld::MeldKind::Run,
            vec![
                Card::standard(1, Suit::Spades, Rank::Queen),
                Card::standard(2, Suit::Spades, Rank::King),
                Card::joker(99),
            ],
        );

        game.apply_action(
            "p1",
            GameAction::ReplaceJoker {
                meld_id: 1,
                joker_id: 99,
                replacement_id: 10,
            },
        )
        .expect("Ace of Spades recovers Joker");

        assert_eq!(
            game.apply_action("p1", GameAction::Discard { card_id: 13 }),
            Err(Scala40Error::MustUseRecoveredJoker)
        );

        game.apply_action(
            "p1",
            GameAction::PlayMeld {
                card_ids: vec![11, 12, 99],
            },
        )
        .expect("recovered Joker used in new tris");

        game.apply_action("p1", GameAction::Discard { card_id: 13 })
            .expect("discard succeeds after playing recovered Joker");
    }

    #[test]
    fn reshuffles_discard_pile_when_deck_is_empty() {
        let mut game = controlled_game(
            vec![Card::standard(1, Suit::Hearts, Rank::Ten)],
            vec![Card::standard(2, Suit::Clubs, Rank::Ten)],
        );
        game.phase = TurnPhase::Draw;
        game.deck = Deck::default();
        game.discard_pile = vec![
            Card::standard(30, Suit::Hearts, Rank::Five),
            Card::standard(31, Suit::Spades, Rank::Six),
            Card::standard(32, Suit::Diamonds, Rank::Seven),
        ];

        game.apply_action("p1", GameAction::DrawFromDeck)
            .expect("draws from recycled discard pile");

        let view = game.view_for("p1").expect("view");
        assert_eq!(view.discard_count, 1);
        assert_eq!(view.discard_top.map(|c| c.id), Some(32));
        assert_eq!(view.deck_count, 1);
        assert_eq!(view.my_hand.len(), 2);
    }

    #[test]
    fn scoring_disabled_leaves_points_at_zero_after_round_end() {
        let mut game = controlled_game(
            vec![Card::standard(1, Suit::Hearts, Rank::Two)],
            vec![
                Card::joker(99),
                Card::standard(2, Suit::Spades, Rank::Ace),
                Card::standard(3, Suit::Clubs, Rank::King),
            ],
        );
        game.apply_action("p1", GameAction::Discard { card_id: 1 })
            .expect("p1 wins");

        let view = game.view_for("p1").expect("view");
        assert!(!view.scoring_enabled);
        assert_eq!(view.players[0].total_points, 0);
        assert_eq!(view.players[1].total_points, 0);
        assert_eq!(view.players[1].last_round_points, 0);
        assert!(view.match_winner_id.is_none());
    }

    #[test]
    fn scoring_enabled_counts_penalties_triggers_limit_and_resets_series() {
        let mut game = Scala40Game::new_with_settings(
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
            ],
            9,
            MatchSettings {
                scoring_enabled: true,
                point_limit: Some(50),
            },
        )
        .expect("valid scoring game");

        game.players[0].hand = vec![Card::standard(1, Suit::Hearts, Rank::Three)];
        game.players[1].hand = vec![
            Card::joker(99),
            Card::standard(2, Suit::Spades, Rank::Ace),
            Card::standard(3, Suit::Clubs, Rank::Queen),
            Card::standard(4, Suit::Diamonds, Rank::Seven),
        ];
        game.phase = TurnPhase::Play;

        game.apply_action("p1", GameAction::Discard { card_id: 1 })
            .expect("p1 closes round");

        let view = game.view_for("p1").expect("view");
        assert!(view.scoring_enabled);
        assert_eq!(view.point_limit, Some(50));
        assert_eq!(view.players[0].last_round_points, 0);
        assert_eq!(view.players[0].total_points, 0);
        // Joker (25) + Ace (11) + Queen (10) + Seven (7) = 53 >= 50 limit.
        assert_eq!(view.players[1].last_round_points, 53);
        assert_eq!(view.players[1].total_points, 53);
        assert!(view.players[1].eliminated);
        assert_eq!(view.match_winner_id.as_deref(), Some("p1"));

        game.apply_action("p1", GameAction::StartNewRound)
            .expect("starts fresh series");
        let next = game.view_for("p1").expect("next view");
        assert_eq!(next.players[1].total_points, 0);
        assert!(!next.players[1].eliminated);
        assert!(next.match_winner_id.is_none());
        assert_eq!(next.players[0].wins, 1);
    }

    #[test]
    fn forfeit_applies_hand_penalty_when_scoring_enabled() {
        let mut game = Scala40Game::new_with_settings(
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
            ],
            12,
            MatchSettings {
                scoring_enabled: true,
                point_limit: None,
            },
        )
        .expect("valid game");

        game.players[1].hand = vec![Card::joker(99), Card::standard(2, Suit::Hearts, Rank::Five)];
        game.apply_action("p2", GameAction::Forfeit)
            .expect("p2 forfeits");

        let view = game.view_for("p1").expect("view");
        assert_eq!(view.winner_id.as_deref(), Some("p1"));
        assert_eq!(view.players[1].last_round_points, 30);
        assert_eq!(view.players[1].total_points, 30);
        assert!(view.match_winner_id.is_none());
    }
}
