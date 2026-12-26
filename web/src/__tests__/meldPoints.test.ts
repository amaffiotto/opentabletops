import { describe, expect, it } from 'vitest';
import type { Card, Meld, Rank, Suit } from '../types/scala40';
import { sortHand } from '../utils/cards';
import {
  canAttachCardToMeld,
  evaluateSelectionPoints,
  findReplaceableJokerId,
  validateScala40Meld,
} from '../utils/meldPoints';

/** Helper creating a standard French playing card for tests. */
function std(id: number, suit: Suit, rank: Rank): Card {
  return { id, kind: { type: 'standard', suit, rank } };
}

/** Helper creating a Joker card for tests. */
function joker(id: number): Card {
  return { id, kind: { type: 'joker' } };
}

describe('client-side Scala 40 meld scoring and table hints', () => {
  it('scores valid sets and runs including Ace high/low and Jokers', () => {
    expect(validateScala40Meld([std(1, 'hearts', 'queen'), std(2, 'hearts', 'king'), std(3, 'hearts', 'ace')])).toEqual({
      kind: 'run',
      points: 31,
    });
    expect(validateScala40Meld([std(4, 'spades', 'ace'), std(5, 'spades', 'two'), std(6, 'spades', 'three')])).toEqual({
      kind: 'run',
      points: 6,
    });
    expect(validateScala40Meld([std(7, 'clubs', 'seven'), std(8, 'clubs', 'eight'), joker(9), std(10, 'clubs', 'ten')])).toEqual({
      kind: 'run',
      points: 34,
    });
    expect(validateScala40Meld([std(11, 'hearts', 'ace'), std(12, 'spades', 'ace'), std(13, 'diamonds', 'ace')])).toEqual({
      kind: 'set',
      points: 33,
    });
    expect(validateScala40Meld([std(14, 'hearts', 'five'), std(15, 'hearts', 'five'), std(16, 'clubs', 'five')])).toBeNull();
  });

  it('evaluates live selected points and opening totals across staged groups', () => {
    const partial = evaluateSelectionPoints([std(1, 'hearts', 'ten'), joker(2)], []);
    expect(partial.validKind).toBeNull();
    expect(partial.selectedPoints).toBe(10);
    expect(partial.selectedJokers).toBe(1);

    const lowAcePartial = evaluateSelectionPoints([std(1, 'hearts', 'ace'), std(2, 'hearts', 'two')], []);
    expect(lowAcePartial.selectedPoints).toBe(3);

    const royalRun = [std(10, 'hearts', 'queen'), std(11, 'hearts', 'king'), std(12, 'hearts', 'ace')];
    const fiveSet = [std(13, 'spades', 'five'), std(14, 'diamonds', 'five'), std(15, 'clubs', 'five')];
    const opening = evaluateSelectionPoints(fiveSet, [royalRun]);
    expect(opening.validKind).toBe('set');
    expect(opening.selectedPoints).toBe(15);
    expect(opening.stagedPoints).toBe(31);
    expect(opening.totalOpeningPoints).toBe(46);

    const invalid = evaluateSelectionPoints([std(20, 'hearts', 'two'), std(21, 'spades', 'nine'), std(22, 'clubs', 'king')], [royalRun]);
    expect(invalid.validKind).toBeNull();
    expect(invalid.selectedPoints).toBe(21);
    expect(invalid.totalOpeningPoints).toBe(31);
  });

  it('detects attachable cards and replaceable Jokers on table melds', () => {
    const setMeld: Meld = {
      id: 1,
      kind: 'set',
      cards: [std(1, 'hearts', 'seven'), std(2, 'clubs', 'seven'), std(3, 'spades', 'seven')],
    };
    expect(canAttachCardToMeld(setMeld, std(4, 'diamonds', 'seven'))).toBe(true);
    expect(canAttachCardToMeld(setMeld, std(5, 'hearts', 'seven'))).toBe(false);

    const runWithJoker: Meld = {
      id: 2,
      kind: 'run',
      cards: [std(10, 'clubs', 'seven'), std(11, 'clubs', 'eight'), joker(99), std(12, 'clubs', 'ten')],
    };
    expect(canAttachCardToMeld(runWithJoker, std(13, 'clubs', 'six'))).toBe(true);
    expect(canAttachCardToMeld(runWithJoker, std(14, 'hearts', 'six'))).toBe(false);
    expect(findReplaceableJokerId(runWithJoker, std(15, 'clubs', 'nine'))).toBe(99);
    expect(findReplaceableJokerId(runWithJoker, std(16, 'spades', 'nine'))).toBeNull();
  });

  it('sorts hands by suit and by rank with Jokers placed last without mutating input', () => {
    const hand: Card[] = [
      joker(10),
      std(1, 'spades', 'two'),
      std(2, 'hearts', 'king'),
      std(3, 'hearts', 'ace'),
      std(4, 'clubs', 'two'),
      joker(9),
    ];
    const originalIds = hand.map((c) => c.id);
    expect(sortHand(hand, 'suit').map((c) => c.id)).toEqual([3, 2, 4, 1, 9, 10]);
    expect(sortHand(hand, 'rank').map((c) => c.id)).toEqual([3, 4, 1, 2, 9, 10]);
    expect(hand.map((c) => c.id)).toEqual(originalIds);
  });
});
