import type { Card, Meld, MeldKind, Rank, Suit } from '../types/scala40';

const LOW_RANK_VALUE: Record<Rank, number> = {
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

/** Result of validating a candidate Scala 40 meld on the client for instant UX feedback. */
export interface ValidatedClientMeld {
  kind: MeldKind;
  points: number;
}

/** Live evaluation of the player's currently selected cards and staged opening groups. */
export interface SelectionEvaluation {
  selectedPoints: number;
  selectedJokers: number;
  validKind: MeldKind | null;
  stagedPoints: number;
  totalOpeningPoints: number;
}

interface StandardEntry {
  card: Card;
  suit: Suit;
  rank: Rank;
}

/** Splits a card list into standard cards and Joker count. */
function splitCards(cards: readonly Card[]): { standards: StandardEntry[]; jokerCount: number } {
  const standards: StandardEntry[] = [];
  let jokerCount = 0;

  for (const card of cards) {
    if (card.kind.type === 'standard') {
      standards.push({ card, suit: card.kind.suit, rank: card.kind.rank });
    } else {
      jokerCount += 1;
    }
  }
  return { standards, jokerCount };
}

/** Returns Scala 40 point value for a rank in a Set (tris/poker). */
function setRankPoints(rank: Rank): number {
  if (rank === 'ace') {
    return 11;
  }
  if (rank === 'jack' || rank === 'queen' || rank === 'king') {
    return 10;
  }
  return LOW_RANK_VALUE[rank];
}

/** Returns Scala 40 point value for a Run ordinal position (1..=14). */
function runPositionPoints(pos: number): number {
  if (pos === 1) {
    return 1;
  }
  if (pos === 14) {
    return 11;
  }
  if (pos >= 11 && pos <= 13) {
    return 10;
  }
  return pos;
}

/** Returns the ordinal rank position for Ace low (1..13) or Ace high (2..14). */
function rankPosition(rank: Rank, highAce: boolean): number {
  if (rank === 'ace') {
    return highAce ? 14 : 1;
  }
  return LOW_RANK_VALUE[rank];
}

/** Validates a Set meld (3–4 cards of equal rank, distinct suits, max 1 Joker). */
function validateSet(cards: readonly Card[]): ValidatedClientMeld | null {
  if (cards.length < 3 || cards.length > 4) {
    return null;
  }
  const { standards, jokerCount } = splitCards(cards);
  if (jokerCount > 1 || standards.length < 2) {
    return null;
  }
  const first = standards[0];
  if (!first) {
    return null;
  }
  const suits = new Set<Suit>();
  for (const entry of standards) {
    if (entry.rank !== first.rank || suits.has(entry.suit)) {
      return null;
    }
    suits.add(entry.suit);
  }
  return { kind: 'set', points: setRankPoints(first.rank) * cards.length };
}

/** Evaluates a Run candidate under either low-Ace or high-Ace bounds. */
function scoreRunMode(
  standards: readonly StandardEntry[],
  jokerCount: number,
  highAce: boolean,
): number | null {
  const minBound = highAce ? 2 : 1;
  const maxBound = highAce ? 14 : 13;
  const positions = standards
    .map((entry) => rankPosition(entry.rank, highAce))
    .sort((a, b) => a - b);

  let internalGaps = 0;
  for (let i = 1; i < positions.length; i++) {
    const prev = positions[i - 1] ?? 0;
    const curr = positions[i] ?? 0;
    if (curr === prev) {
      return null;
    }
    const gap = curr - prev - 1;
    if (gap > 1) {
      return null;
    }
    internalGaps += gap;
  }

  const first = positions[0] ?? 0;
  const last = positions[positions.length - 1] ?? 0;
  if (first < minBound || last > maxBound || jokerCount < internalGaps) {
    return null;
  }

  const leftover = jokerCount - internalGaps;
  const canLeft = first > minBound;
  const canRight = last < maxBound;
  let start = first;
  let end = last;

  if (leftover === 1 && canRight) {
    end += 1;
  } else if (leftover === 1 && canLeft) {
    start -= 1;
  } else if (leftover === 2 && canLeft && canRight) {
    start -= 1;
    end += 1;
  } else if (leftover !== 0) {
    return null;
  }

  let total = 0;
  for (let p = start; p <= end; p++) {
    total += runPositionPoints(p);
  }
  return total;
}

/** Validates a Run meld (3–13 consecutive same-suit cards, no adjacent Jokers). */
function validateRun(cards: readonly Card[]): ValidatedClientMeld | null {
  if (cards.length < 3 || cards.length > 13) {
    return null;
  }
  const { standards, jokerCount } = splitCards(cards);
  const first = standards[0];
  if (!first || standards.some((entry) => entry.suit !== first.suit)) {
    return null;
  }
  const low = scoreRunMode(standards, jokerCount, false);
  const high = scoreRunMode(standards, jokerCount, true);
  if (low === null && high === null) {
    return null;
  }
  return { kind: 'run', points: Math.max(low ?? 0, high ?? 0) };
}

/** Validates a group of cards as either a Scala 40 Set or Run. */
export function validateScala40Meld(cards: readonly Card[]): ValidatedClientMeld | null {
  return validateSet(cards) ?? validateRun(cards);
}

/** Returns true if `card` can legally attach to an existing table `meld`. */
export function canAttachCardToMeld(meld: Meld, card: Card): boolean {
  const candidate = [...meld.cards, card];
  return meld.kind === 'set' ? validateSet(candidate) !== null : validateRun(candidate) !== null;
}

/** Infers suit and starting ordinal position of an ordered Run meld. */
function inferRunStart(cards: readonly Card[]): { suit: Suit; startPos: number } | null {
  for (let idx = 0; idx < cards.length; idx++) {
    const card = cards[idx];
    if (card?.kind.type === 'standard') {
      const pos =
        card.kind.rank === 'ace'
          ? idx === 0
            ? 1
            : 14
          : LOW_RANK_VALUE[card.kind.rank];
      const startPos = pos - idx;
      if (startPos < 1) {
        return null;
      }
      return { suit: card.kind.suit, startPos };
    }
  }
  return null;
}

/** Returns the Joker card ID replaceable by `card` in `meld`, or null if none matches. */
export function findReplaceableJokerId(meld: Meld, card: Card): number | null {
  if (card.kind.type !== 'standard') {
    return null;
  }
  const { suit, rank } = card.kind;

  for (let idx = 0; idx < meld.cards.length; idx++) {
    const target = meld.cards[idx];
    if (!target || target.kind.type !== 'joker') {
      continue;
    }
    if (meld.kind === 'set') {
      const updated = [...meld.cards];
      updated[idx] = card;
      if (validateSet(updated) !== null) {
        return target.id;
      }
      continue;
    }
    const info = inferRunStart(meld.cards);
    if (!info || info.suit !== suit) {
      continue;
    }
    const expectedPos = info.startPos + idx;
    const matches =
      expectedPos === 1 || expectedPos === 14
        ? rank === 'ace'
        : LOW_RANK_VALUE[rank] === expectedPos;
    if (matches) {
      return target.id;
    }
  }
  return null;
}

/** Sums individual card face values for partial or invalid selections. */
function sumRawSelectionPoints(cards: readonly Card[]): { pts: number; jokers: number } {
  const { standards, jokerCount } = splitCards(cards);
  const firstSuit = standards[0]?.suit;
  const sameSuit = firstSuit !== undefined && standards.every((s) => s.suit === firstSuit);
  const hasLowNeighbor = standards.some((s) => s.rank === 'two' || s.rank === 'three');
  const hasHighNeighbor = standards.some((s) => s.rank === 'queen' || s.rank === 'king');
  const aceIsLow = sameSuit && hasLowNeighbor && !hasHighNeighbor;

  let pts = 0;
  for (const entry of standards) {
    if (entry.rank === 'ace') {
      pts += aceIsLow ? 1 : 11;
    } else if (entry.rank === 'jack' || entry.rank === 'queen' || entry.rank === 'king') {
      pts += 10;
    } else {
      pts += LOW_RANK_VALUE[entry.rank];
    }
  }
  return { pts, jokers: jokerCount };
}

/** Computes live point totals for selected cards and any staged opening groups. */
export function evaluateSelectionPoints(
  selectedCards: readonly Card[],
  stagedGroups: readonly (readonly Card[])[],
): SelectionEvaluation {
  let stagedPoints = 0;
  for (const group of stagedGroups) {
    const valid = validateScala40Meld(group);
    stagedPoints += valid ? valid.points : sumRawSelectionPoints(group).pts;
  }

  const validCurrent = validateScala40Meld(selectedCards);
  if (validCurrent) {
    return {
      selectedPoints: validCurrent.points,
      selectedJokers: 0,
      validKind: validCurrent.kind,
      stagedPoints,
      totalOpeningPoints: stagedPoints + validCurrent.points,
    };
  }

  const raw = sumRawSelectionPoints(selectedCards);
  return {
    selectedPoints: raw.pts,
    selectedJokers: raw.jokers,
    validKind: null,
    stagedPoints,
    totalOpeningPoints: stagedPoints,
  };
}
