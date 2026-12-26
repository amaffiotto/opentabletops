import { describe, expect, it } from 'vitest';
import type { Card, Rank } from '../types/scala40';
import { formatCardShort, isRedSuit, rankLabel, sortHand, suitSymbol } from '../utils/cards';

describe('card formatting helpers', () => {
  it('maps every suit to its unicode symbol and ink color', () => {
    expect(suitSymbol('hearts')).toBe('♥');
    expect(suitSymbol('diamonds')).toBe('♦');
    expect(suitSymbol('clubs')).toBe('♣');
    expect(suitSymbol('spades')).toBe('♠');

    expect(isRedSuit('hearts')).toBe(true);
    expect(isRedSuit('diamonds')).toBe(true);
    expect(isRedSuit('clubs')).toBe(false);
    expect(isRedSuit('spades')).toBe(false);
  });

  it('maps all thirteen ranks to compact labels', () => {
    const expected: Array<[Rank, string]> = [
      ['ace', 'A'],
      ['two', '2'],
      ['three', '3'],
      ['four', '4'],
      ['five', '5'],
      ['six', '6'],
      ['seven', '7'],
      ['eight', '8'],
      ['nine', '9'],
      ['ten', '10'],
      ['jack', 'J'],
      ['queen', 'Q'],
      ['king', 'K'],
    ];
    for (const [rank, label] of expected) {
      expect(rankLabel(rank)).toBe(label);
    }
  });

  it('formats standard cards and Jokers concisely', () => {
    const queenHearts: Card = { id: 1, kind: { type: 'standard', suit: 'hearts', rank: 'queen' } };
    const joker: Card = { id: 2, kind: { type: 'joker' } };
    expect(formatCardShort(queenHearts)).toBe('Q♥');
    expect(formatCardShort(joker)).toBe('Jolly');
  });

  it('sorts hands by suit and by rank with Jokers placed last without mutating input', () => {
    const hand: Card[] = [
      { id: 10, kind: { type: 'joker' } },
      { id: 1, kind: { type: 'standard', suit: 'spades', rank: 'two' } },
      { id: 2, kind: { type: 'standard', suit: 'hearts', rank: 'king' } },
      { id: 3, kind: { type: 'standard', suit: 'hearts', rank: 'ace' } },
      { id: 4, kind: { type: 'standard', suit: 'clubs', rank: 'two' } },
      { id: 9, kind: { type: 'joker' } },
    ];
    const originalIds = hand.map((c) => c.id);

    const bySuit = sortHand(hand, 'suit').map((c) => c.id);
    expect(bySuit).toEqual([3, 2, 4, 1, 9, 10]);

    const byRank = sortHand(hand, 'rank').map((c) => c.id);
    expect(byRank).toEqual([3, 4, 1, 2, 9, 10]);

    expect(hand.map((c) => c.id)).toEqual(originalIds);
  });
});
