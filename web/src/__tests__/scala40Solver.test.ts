import { describe, expect, it } from 'vitest';
import type { Card, PlayerView, Rank, Suit } from '../types/scala40';
import { chooseBotAction } from '../utils/scala40Bot';
import { findBestOpening } from '../utils/scala40Solver';

/** Helper creating a standard card concisely for tests. */
function std(id: number, suit: Suit, rank: Rank): Card {
  return { id, kind: { type: 'standard', suit, rank } };
}

/** Helper creating a Joker card concisely for tests. */
function joker(id: number): Card {
  return { id, kind: { type: 'joker' } };
}

/** Builds a minimal valid `PlayerView` for bot decision tests. */
function makeView(overrides: Partial<PlayerView>): PlayerView {
  return {
    round_number: 1,
    phase: 'play',
    current_turn_player_id: 'bot-1',
    winner_id: null,
    forfeited_player_id: null,
    scoring_enabled: false,
    point_limit: null,
    match_winner_id: null,
    deck_count: 40,
    discard_top: null,
    discard_count: 0,
    table_melds: [],
    my_hand: [],
    my_has_opened: false,
    must_use_joker_id: null,
    players: [],
    recent_events: [],
    ...overrides,
  };
}

describe('Scala 40 automatic opening solver', () => {
  it('finds a >= 40 opening across multiple melds and leaves >= 1 card to discard', () => {
    const hand: Card[] = [
      std(1, 'hearts', 'queen'),
      std(2, 'hearts', 'king'),
      std(3, 'hearts', 'ace'),
      std(4, 'spades', 'five'),
      std(5, 'diamonds', 'five'),
      std(6, 'clubs', 'five'),
      std(7, 'clubs', 'two'),
    ];
    const result = findBestOpening(hand);
    expect(result).not.toBeNull();
    expect(result?.totalPoints).toBe(46);
    expect(result?.groups).toHaveLength(2);
  });

  it('returns null when best valid melds total under 40 or would leave zero cards', () => {
    const underForty: Card[] = [
      std(1, 'hearts', 'jack'),
      std(2, 'hearts', 'queen'),
      std(3, 'hearts', 'king'),
      std(4, 'spades', 'two'),
      std(5, 'diamonds', 'two'),
      std(6, 'clubs', 'two'),
      std(7, 'clubs', 'four'),
    ];
    expect(findBestOpening(underForty)).toBeNull();

    const exactNoDiscard: Card[] = [
      std(1, 'spades', 'ace'),
      std(2, 'hearts', 'ace'),
      std(3, 'diamonds', 'ace'),
      std(4, 'clubs', 'ace'),
    ];
    expect(findBestOpening(exactNoDiscard)).toBeNull();
  });

  it('handles Jokers and duplicate cards from the 2-deck shoe', () => {
    const hand: Card[] = [
      std(1, 'hearts', 'ten'),
      std(2, 'hearts', 'jack'),
      joker(3),
      std(4, 'hearts', 'king'),
      std(5, 'hearts', 'ten'),
      std(6, 'spades', 'three'),
    ];
    const result = findBestOpening(hand);
    expect(result).not.toBeNull();
    expect(result!.totalPoints).toBeGreaterThanOrEqual(40);
  });
});

describe('Scala 40 greedy bot logic', () => {
  it('opens when able to reach >= 40 points', () => {
    const view = makeView({
      my_has_opened: false,
      my_hand: [
        std(1, 'hearts', 'queen'),
        std(2, 'hearts', 'king'),
        std(3, 'hearts', 'ace'),
        std(4, 'spades', 'five'),
        std(5, 'diamonds', 'five'),
        std(6, 'clubs', 'five'),
        std(7, 'clubs', 'two'),
      ],
    });
    const action = chooseBotAction(view);
    expect(action.type).toBe('open_melds');
  });

  it('attaches to an existing table meld after opening when no new meld exists', () => {
    const view = makeView({
      my_has_opened: true,
      table_melds: [
        {
          id: 10,
          kind: 'set',
          cards: [
            std(101, 'hearts', 'nine'),
            std(102, 'spades', 'nine'),
            std(103, 'diamonds', 'nine'),
          ],
        },
      ],
      my_hand: [std(1, 'clubs', 'nine'), std(2, 'hearts', 'three')],
    });
    expect(chooseBotAction(view)).toEqual({ type: 'attach_card', meld_id: 10, card_id: 1 });
  });

  it('discards the lowest-value card from the least-represented suit, keeping Jokers', () => {
    const view = makeView({
      my_has_opened: false,
      my_hand: [
        std(1, 'hearts', 'three'),
        std(2, 'hearts', 'seven'),
        std(3, 'hearts', 'king'),
        std(4, 'clubs', 'three'),
        std(5, 'spades', 'nine'),
        joker(6),
      ],
    });
    expect(chooseBotAction(view)).toEqual({ type: 'discard', card_id: 4 });
  });
});
