import type { Card, Rank, Suit } from '../types/scala40';

const SUIT_SYMBOLS: Record<Suit, string> = {
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
  spades: '♠',
};

const SUIT_ORDER: Record<Suit, number> = {
  hearts: 0,
  clubs: 1,
  diamonds: 2,
  spades: 3,
};

const RANK_LABELS: Record<Rank, string> = {
  ace: 'A',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
  jack: 'J',
  queen: 'Q',
  king: 'K',
};

const RANK_ORDER: Record<Rank, number> = {
  ace: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  jack: 11,
  queen: 12,
  king: 13,
};

export type HandSortMode = 'suit' | 'rank';

/** Returns the unicode pip symbol for a standard French suit. */
export function suitSymbol(suit: Suit): string {
  return SUIT_SYMBOLS[suit];
}

/** Returns true if a suit should be rendered in red ink. */
export function isRedSuit(suit: Suit): boolean {
  return suit === 'hearts' || suit === 'diamonds';
}

/** Returns the short face label for a rank (A, 2..10, J, Q, K). */
export function rankLabel(rank: Rank): string {
  return RANK_LABELS[rank];
}

/** Returns a compact human-readable label for a card (e.g. "Q♥" or "Jolly"/"Joker"). */
export function formatCardShort(card: Card, locale: 'it' | 'en' = 'it'): string {
  if (card.kind.type === 'joker') {
    return locale === 'en' ? 'Joker' : 'Jolly';
  }
  return `${rankLabel(card.kind.rank)}${suitSymbol(card.kind.suit)}`;
}

/** Returns a sorted copy of a player's hand ordered either by suit or by rank. */
export function sortHand(cards: readonly Card[], mode: HandSortMode): Card[] {
  return [...cards].sort((a, b) => compareCards(a, b, mode));
}

/** Compares two cards according to the selected hand sort mode, placing Jokers at the end. */
function compareCards(a: Card, b: Card, mode: HandSortMode): number {
  if (a.kind.type === 'joker' && b.kind.type === 'joker') {
    return a.id - b.id;
  }
  if (a.kind.type === 'joker') {
    return 1;
  }
  if (b.kind.type === 'joker') {
    return -1;
  }

  if (mode === 'suit') {
    const suitDiff = SUIT_ORDER[a.kind.suit] - SUIT_ORDER[b.kind.suit];
    if (suitDiff !== 0) {
      return suitDiff;
    }
    return RANK_ORDER[a.kind.rank] - RANK_ORDER[b.kind.rank];
  }

  const rankDiff = RANK_ORDER[a.kind.rank] - RANK_ORDER[b.kind.rank];
  if (rankDiff !== 0) {
    return rankDiff;
  }
  return SUIT_ORDER[a.kind.suit] - SUIT_ORDER[b.kind.suit];
}
