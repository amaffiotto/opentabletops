import type { Card, Rank } from '../types/scala40';

/** Evaluated total and flags for a visible slice of Blackjack cards. */
export interface BlackjackCardScore {
  total: number;
  isSoft: boolean;
  isBlackjack: boolean;
  isBust: boolean;
}

const RANK_VALUES: Record<Rank, number> = {
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  jack: 10,
  queen: 10,
  king: 10,
  ace: 11,
};

/** Evaluates a visible Blackjack card slice using standard soft-Ace rules. */
export function evaluateBlackjackCards(
  cards: readonly Card[],
  allowNaturalBlackjack = true,
): BlackjackCardScore {
  let total = 0;
  let softAces = 0;

  for (const card of cards) {
    if (card.kind.type !== 'standard') {
      continue;
    }
    const rank = card.kind.rank;
    total += RANK_VALUES[rank];
    if (rank === 'ace') {
      softAces += 1;
    }
  }

  while (total > 21 && softAces > 0) {
    total -= 10;
    softAces -= 1;
  }

  const isSoft = softAces > 0 && total <= 21;
  const isBlackjack = allowNaturalBlackjack && cards.length === 2 && total === 21;
  const isBust = total > 21;

  return {
    total,
    isSoft,
    isBlackjack,
    isBust,
  };
}
