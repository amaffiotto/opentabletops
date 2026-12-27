import type { Card, Rank, Suit } from '../types/scala40';
import { validateScala40Meld } from './meldPoints';

/** Suggested optimal opening combining disjoint melds totaling at least 40 points. */
export interface OpeningSuggestion {
  groups: number[][];
  totalPoints: number;
}

/** Validated candidate meld represented by card IDs, hand bitmask, and score. */
export interface MeldCandidate {
  cardIds: number[];
  mask: number;
  points: number;
}

const RANK_LOW_ORDER: Record<Rank, number> = {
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

interface IndexedCard {
  index: number;
  card: Card;
}

/** Builds deduplicated set candidates for a given rank group and available Jokers. */
function collectSetCandidates(
  rankGroup: IndexedCard[],
  jokers: IndexedCard[],
  maxLen: number,
  out: MeldCandidate[],
): void {
  const bySuit = new Map<Suit, IndexedCard[]>();
  for (const entry of rankGroup) {
    if (entry.card.kind.type !== 'standard') {
      continue;
    }
    const list = bySuit.get(entry.card.kind.suit) ?? [];
    list.push(entry);
    bySuit.set(entry.card.kind.suit, list);
  }
  const suitLists = Array.from(bySuit.values());
  if (suitLists.length < 2) {
    return;
  }

  /** Picks one representative per distinct suit to build valid 2..4 card base sets. */
  const pickSuits = (pos: number, chosen: IndexedCard[]): void => {
    if (chosen.length >= 3 && chosen.length <= maxLen) {
      pushIfValid(chosen, out);
    }
    if (chosen.length >= 2 && chosen.length + 1 <= maxLen && jokers.length > 0 && chosen.length < 4) {
      for (const joker of jokers) {
        pushIfValid([...chosen, joker], out);
      }
    }
    if (chosen.length === 4 || pos >= suitLists.length) {
      return;
    }
    pickSuits(pos + 1, chosen);
    const group = suitLists[pos] ?? [];
    for (const entry of group) {
      chosen.push(entry);
      pickSuits(pos + 1, chosen);
      chosen.pop();
    }
  };

  pickSuits(0, []);
}

/** Builds consecutive same-suit run candidates (both Ace-low and Ace-high) with optional Jokers. */
function collectRunCandidates(
  suitCards: IndexedCard[],
  jokers: IndexedCard[],
  maxLen: number,
  out: MeldCandidate[],
): void {
  for (const highAce of [false, true]) {
    const byPos = new Map<number, IndexedCard[]>();
    for (const entry of suitCards) {
      if (entry.card.kind.type !== 'standard') {
        continue;
      }
      const pos =
        entry.card.kind.rank === 'ace'
          ? highAce
            ? 14
            : 1
          : RANK_LOW_ORDER[entry.card.kind.rank];
      const list = byPos.get(pos) ?? [];
      list.push(entry);
      byPos.set(pos, list);
    }
    const minPos = highAce ? 2 : 1;
    const maxPos = highAce ? 14 : 13;
    const upperLen = Math.min(maxLen, 13);

    for (let start = minPos; start <= maxPos; start++) {
      for (let len = 3; len <= upperLen && start + len - 1 <= maxPos; len++) {
        expandRunWindow(start, start + len - 1, byPos, jokers, out);
      }
    }
  }
}

/** Expands one ordinal window `[start, end]` filling missing slots with non-adjacent Jokers. */
function expandRunWindow(
  start: number,
  end: number,
  byPos: Map<number, IndexedCard[]>,
  jokers: IndexedCard[],
  out: MeldCandidate[],
): void {
  let missing = 0;
  let lastWasMissing = false;
  for (let p = start; p <= end; p++) {
    const isMissing = !byPos.has(p);
    if (isMissing) {
      if (lastWasMissing) {
        return;
      }
      missing += 1;
    }
    lastWasMissing = isMissing;
  }
  if (missing > jokers.length) {
    return;
  }

  const chosen: IndexedCard[] = [];
  const usedJokerIdx = new Set<number>();

  /** Walks positions in order choosing card duplicates when present or an unused Joker. */
  const fill = (pos: number): void => {
    if (pos > end) {
      pushIfValid(chosen, out);
      return;
    }
    const options = byPos.get(pos);
    if (options && options.length > 0) {
      for (const entry of options) {
        chosen.push(entry);
        fill(pos + 1);
        chosen.pop();
      }
      return;
    }
    for (let j = 0; j < jokers.length; j++) {
      if (usedJokerIdx.has(j)) {
        continue;
      }
      const joker = jokers[j];
      if (!joker) {
        continue;
      }
      usedJokerIdx.add(j);
      chosen.push(joker);
      fill(pos + 1);
      chosen.pop();
      usedJokerIdx.delete(j);
    }
  };

  fill(start);
}

/** Validates an indexed card slice and appends a unique bitmask candidate when legal. */
function pushIfValid(entries: IndexedCard[], out: MeldCandidate[]): void {
  const valid = validateScala40Meld(entries.map((e) => e.card));
  if (!valid) {
    return;
  }
  let mask = 0;
  for (const entry of entries) {
    mask |= 1 << entry.index;
  }
  out.push({
    cardIds: entries.map((e) => e.card.id),
    mask,
    points: valid.points,
  });
}

/** Generates all deduplicated valid Scala 40 Set and Run candidates from `hand`. */
export function generateCandidateMelds(hand: readonly Card[]): MeldCandidate[] {
  const maxLen = hand.length - 1;
  if (maxLen < 3) {
    return [];
  }
  const jokers: IndexedCard[] = [];
  const byRank = new Map<Rank, IndexedCard[]>();
  const bySuit = new Map<Suit, IndexedCard[]>();

  for (let index = 0; index < hand.length; index++) {
    const card = hand[index];
    if (!card) {
      continue;
    }
    const entry: IndexedCard = { index, card };
    if (card.kind.type === 'joker') {
      jokers.push(entry);
      continue;
    }
    const rankList = byRank.get(card.kind.rank) ?? [];
    rankList.push(entry);
    byRank.set(card.kind.rank, rankList);

    const suitList = bySuit.get(card.kind.suit) ?? [];
    suitList.push(entry);
    bySuit.set(card.kind.suit, suitList);
  }

  const raw: MeldCandidate[] = [];
  for (const group of byRank.values()) {
    collectSetCandidates(group, jokers, maxLen, raw);
  }
  for (const group of bySuit.values()) {
    collectRunCandidates(group, jokers, maxLen, raw);
  }

  const bestByMask = new Map<number, MeldCandidate>();
  for (const cand of raw) {
    const existing = bestByMask.get(cand.mask);
    if (!existing || cand.points > existing.points) {
      bestByMask.set(cand.mask, cand);
    }
  }
  return Array.from(bestByMask.values()).sort((a, b) => b.points - a.points);
}

/** Counts set bits in a 32-bit integer mask (hand sizes are <= 15). */
function popcount(mask: number): number {
  let count = 0;
  let value = mask;
  while (value !== 0) {
    value &= value - 1;
    count += 1;
  }
  return count;
}

/** Finds the highest-scoring disjoint opening totaling >= 40 while leaving >= 1 card to discard. */
export function findBestOpening(hand: readonly Card[]): OpeningSuggestion | null {
  const maxUsedCards = hand.length - 1;
  if (maxUsedCards < 3 || hand.length > 26) {
    return null;
  }
  const candidates = generateCandidateMelds(hand);
  if (candidates.length === 0) {
    return null;
  }
  const cardCounts = candidates.map((c) => popcount(c.mask));
  const maxPossiblePoints = new Array<number>(candidates.length + 1).fill(0);
  for (let i = candidates.length - 1; i >= 0; i--) {
    maxPossiblePoints[i] = (maxPossiblePoints[i + 1] ?? 0) + (candidates[i]?.points ?? 0);
  }

  let bestPoints = 39;
  let bestGroups: number[][] | null = null;
  const current: MeldCandidate[] = [];

  /** Searches disjoint meld combinations in descending point order with safe pruning. */
  const search = (startIdx: number, usedMask: number, usedCards: number, pts: number): void => {
    if (pts > bestPoints) {
      bestPoints = pts;
      bestGroups = current.map((c) => [...c.cardIds]);
    }
    if (startIdx >= candidates.length || usedCards >= maxUsedCards) {
      return;
    }
    if (pts + (maxPossiblePoints[startIdx] ?? 0) <= bestPoints) {
      return;
    }
    for (let i = startIdx; i < candidates.length; i++) {
      const cand = candidates[i];
      const len = cardCounts[i] ?? 0;
      if (!cand || usedCards + len > maxUsedCards || (usedMask & cand.mask) !== 0) {
        continue;
      }
      current.push(cand);
      search(i + 1, usedMask | cand.mask, usedCards + len, pts + cand.points);
      current.pop();
    }
  };

  search(0, 0, 0, 0);
  if (!bestGroups) {
    return null;
  }
  return { groups: bestGroups, totalPoints: bestPoints };
}

/** Returns the highest-point single valid meld from `hand` leaving >= 1 card to discard. */
export function findBestSingleMeld(
  hand: readonly Card[],
): { cardIds: number[]; points: number } | null {
  const candidates = generateCandidateMelds(hand);
  const top = candidates[0];
  if (!top) {
    return null;
  }
  return { cardIds: top.cardIds, points: top.points };
}
