/** Strict TypeScript mirrors of the Rust multiplayer `games::blackjack` engine types. */

import type { Card } from './scala40';

export type BlackjackPhase = 'betting' | 'insurance' | 'player_turn' | 'round_over';

export type HandOutcome = 'blackjack' | 'win' | 'push' | 'lose' | 'bust';

export interface BlackjackSettings {
  starting_balance: number;
  winning_target: number | null;
}

export type BlackjackAction =
  | { type: 'place_bet'; bet: number }
  | { type: 'hit' }
  | { type: 'stand' }
  | { type: 'double_down' }
  | { type: 'split' }
  | { type: 'take_insurance' }
  | { type: 'decline_insurance' }
  | { type: 'start_new_match' };

export interface BlackjackHandView {
  cards: Card[];
  bet: number;
  total: number;
  is_soft: boolean;
  is_blackjack: boolean;
  is_bust: boolean;
  doubled: boolean;
  outcome: HandOutcome | null;
  payout: number;
}

export interface BlackjackSeatView {
  id: string;
  name: string;
  avatar: string;
  balance: number;
  eliminated: boolean;
  pending_bet: number | null;
  hands: BlackjackHandView[];
  insurance_bet: number;
  insurance_payout: number;
  insurance_decided: boolean;
  last_net_delta: number;
  wins: number;
  losses: number;
  pushes: number;
}

export interface BlackjackView {
  phase: BlackjackPhase;
  settings: BlackjackSettings;
  shoe_remaining: number;
  dealer_cards: Card[];
  dealer_hole_hidden: boolean;
  dealer_total: number;
  dealer_is_soft: boolean;
  dealer_is_blackjack: boolean;
  dealer_is_bust: boolean;
  seats: BlackjackSeatView[];
  active_seat_index: number;
  active_hand_index: number;
  match_winner_id: string | null;
  match_ended: boolean;
  round_number: number;
  can_bet: boolean;
  can_hit: boolean;
  can_stand: boolean;
  can_double: boolean;
  can_split: boolean;
  can_insure: boolean;
  is_my_turn: boolean;
}
