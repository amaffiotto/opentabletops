/** Strict TypeScript domain models mirroring the Rust opentabletop-engine crate. */

export type Suit = 'hearts' | 'diamonds' | 'clubs' | 'spades';

export type Rank =
  | 'ace'
  | 'two'
  | 'three'
  | 'four'
  | 'five'
  | 'six'
  | 'seven'
  | 'eight'
  | 'nine'
  | 'ten'
  | 'jack'
  | 'queen'
  | 'king';

export type CardKind =
  | { type: 'standard'; suit: Suit; rank: Rank }
  | { type: 'joker' };

export interface Card {
  id: number;
  kind: CardKind;
}

export type MeldKind = 'set' | 'run';

export interface Meld {
  id: number;
  kind: MeldKind;
  cards: Card[];
}

export type TurnPhase = 'draw' | 'play' | 'game_over';

export interface MatchSettings {
  scoring_enabled: boolean;
  point_limit: number | null;
  opening_hint_enabled: boolean;
}

export interface PlayerInfo {
  id: string;
  name: string;
  avatar: string;
}

export interface PublicPlayerState {
  id: string;
  name: string;
  avatar: string;
  hand_count: number;
  has_opened: boolean;
  wins: number;
  losses: number;
  streak: number;
  total_points: number;
  last_round_points: number;
  eliminated: boolean;
}

export interface PlayerView {
  round_number: number;
  phase: TurnPhase;
  current_turn_player_id: string;
  winner_id: string | null;
  forfeited_player_id: string | null;
  scoring_enabled: boolean;
  point_limit: number | null;
  match_winner_id: string | null;
  deck_count: number;
  discard_top: Card | null;
  discard_count: number;
  table_melds: Meld[];
  my_hand: Card[];
  my_has_opened: boolean;
  must_use_joker_id: number | null;
  players: PublicPlayerState[];
  recent_events: string[];
}

export type GameAction =
  | { type: 'draw_from_deck' }
  | { type: 'draw_from_discard' }
  | { type: 'open_melds'; groups: number[][] }
  | { type: 'play_meld'; card_ids: number[] }
  | { type: 'attach_card'; meld_id: number; card_id: number }
  | { type: 'replace_joker'; meld_id: number; joker_id: number; replacement_id: number }
  | { type: 'discard'; card_id: number }
  | { type: 'forfeit' }
  | { type: 'start_new_round' };
