import { describe, expect, it } from 'vitest';
import type { Card, Rank, Suit } from '../types/scala40';
import { evaluateBlackjackCards } from '../utils/blackjackScore';

/** Creates a minimal standard card fixture for Blackjack score tests. */
function makeCard(id: number, rank: Rank, suit: Suit = 'spades'): Card {
  return {
    id,
    kind: { type: 'standard', rank, suit },
  };
}

describe('evaluateBlackjackCards', () => {
  it('evaluates single visible upcards accurately', () => {
    expect(evaluateBlackjackCards([makeCard(1, 'ace')])).toEqual({
      total: 11,
      isSoft: true,
      isBlackjack: false,
      isBust: false,
    });
    expect(evaluateBlackjackCards([makeCard(2, 'king')])).toEqual({
      total: 10,
      isSoft: false,
      isBlackjack: false,
      isBust: false,
    });
    expect(evaluateBlackjackCards([makeCard(3, 'seven')])).toEqual({
      total: 7,
      isSoft: false,
      isBlackjack: false,
      isBust: false,
    });
  });

  it('detects natural Blackjack only when allowed on two cards', () => {
    const cards = [makeCard(1, 'ace', 'spades'), makeCard(2, 'king', 'hearts')];
    expect(evaluateBlackjackCards(cards, true)).toEqual({
      total: 21,
      isSoft: true,
      isBlackjack: true,
      isBust: false,
    });
    expect(evaluateBlackjackCards(cards, false)).toEqual({
      total: 21,
      isSoft: true,
      isBlackjack: false,
      isBust: false,
    });
  });

  it('handles progressive soft-to-hard and bust transitions', () => {
    const ace = makeCard(1, 'ace', 'hearts');
    const six = makeCard(2, 'six', 'clubs');
    const eight = makeCard(3, 'eight', 'diamonds');
    const nine = makeCard(4, 'nine', 'spades');

    expect(evaluateBlackjackCards([ace, six])).toEqual({
      total: 17,
      isSoft: true,
      isBlackjack: false,
      isBust: false,
    });
    expect(evaluateBlackjackCards([ace, six, eight])).toEqual({
      total: 15,
      isSoft: false,
      isBlackjack: false,
      isBust: false,
    });
    expect(evaluateBlackjackCards([ace, six, eight, nine])).toEqual({
      total: 24,
      isSoft: false,
      isBlackjack: false,
      isBust: true,
    });
  });

  it('demotes multiple Aces one at a time', () => {
    const a1 = makeCard(1, 'ace', 'spades');
    const a2 = makeCard(2, 'ace', 'hearts');
    const nine = makeCard(3, 'nine', 'clubs');
    const ten = makeCard(4, 'ten', 'diamonds');

    expect(evaluateBlackjackCards([a1, a2])).toEqual({
      total: 12,
      isSoft: true,
      isBlackjack: false,
      isBust: false,
    });
    expect(evaluateBlackjackCards([a1, a2, nine])).toEqual({
      total: 21,
      isSoft: true,
      isBlackjack: false,
      isBust: false,
    });
    expect(evaluateBlackjackCards([a1, a2, ten])).toEqual({
      total: 12,
      isSoft: false,
      isBlackjack: false,
      isBust: false,
    });
  });
});
