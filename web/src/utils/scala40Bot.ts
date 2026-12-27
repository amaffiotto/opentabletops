import type { Card, GameAction, PlayerView, Rank, Suit } from '../types/scala40';
import { canAttachCardToMeld } from './meldPoints';
import { findBestOpening, findBestSingleMeld } from './scala40Solver';

const DISCARD_RANK_VALUE: Record<Rank, number> = {
  ace: 11,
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
};

const LOW_TIE_ORDER: Record<Rank, number> = {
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

/** Returns the discard heuristic value (lowest first; Jokers kept unless no choice). */
function cardDiscardValue(card: Card): number {
  if (card.kind.type === 'joker') {
    return 99;
  }
  return DISCARD_RANK_VALUE[card.kind.rank];
}

/** Returns the tie-breaker ordinal rank for discarding. */
function cardLowRank(card: Card): number {
  if (card.kind.type === 'joker') {
    return 99;
  }
  return LOW_TIE_ORDER[card.kind.rank];
}

/** Counts how many standard cards of each suit currently exist in `hand`. */
function countSuits(hand: readonly Card[]): Record<Suit, number> {
  const counts: Record<Suit, number> = {
    hearts: 0,
    diamonds: 0,
    clubs: 0,
    spades: 0,
  };
  for (const card of hand) {
    if (card.kind.type === 'standard') {
      counts[card.kind.suit] += 1;
    }
  }
  return counts;
}

/** Decides whether the bot should draw from the discard pile or the deck. */
function chooseDrawAction(view: PlayerView): GameAction {
  if (view.my_has_opened && view.discard_top) {
    const top = view.discard_top;
    const canAttach = view.table_melds.some((meld) => canAttachCardToMeld(meld, top));
    if (canAttach) {
      return { type: 'draw_from_discard' };
    }
    const baseMeldCount = findBestSingleMeld(view.my_hand) ? 1 : 0;
    const withDiscard = findBestSingleMeld([...view.my_hand, top]);
    if (withDiscard && baseMeldCount === 0) {
      return { type: 'draw_from_discard' };
    }
  }
  return { type: 'draw_from_deck' };
}

/** Selects the lowest-value card belonging to the least-represented suit in hand. */
function chooseDiscardCard(hand: readonly Card[]): Card | null {
  if (hand.length === 0) {
    return null;
  }
  const suitCounts = countSuits(hand);
  let best = hand[0]!;
  let bestValue = cardDiscardValue(best);
  let bestSuitCount = best.kind.type === 'standard' ? suitCounts[best.kind.suit] : 99;
  let bestLow = cardLowRank(best);

  for (let i = 1; i < hand.length; i++) {
    const card = hand[i];
    if (!card) {
      continue;
    }
    const value = cardDiscardValue(card);
    const suitCount = card.kind.type === 'standard' ? suitCounts[card.kind.suit] : 99;
    const low = cardLowRank(card);
    const isBetter =
      value < bestValue ||
      (value === bestValue && suitCount < bestSuitCount) ||
      (value === bestValue && suitCount === bestSuitCount && low < bestLow);
    if (isBetter) {
      best = card;
      bestValue = value;
      bestSuitCount = suitCount;
      bestLow = low;
    }
  }
  return best;
}

/** Chooses the next simple greedy action for a bot player in Scala 40. */
export function chooseBotAction(view: PlayerView): GameAction {
  if (view.phase === 'draw') {
    return chooseDrawAction(view);
  }
  if (view.phase !== 'play') {
    return { type: 'draw_from_deck' };
  }

  if (!view.my_has_opened) {
    const opening = findBestOpening(view.my_hand);
    if (opening) {
      return { type: 'open_melds', groups: opening.groups };
    }
  } else {
    const meld = findBestSingleMeld(view.my_hand);
    if (meld) {
      return { type: 'play_meld', card_ids: meld.cardIds };
    }
    if (view.my_hand.length > 1) {
      const sortedAttachCandidates = [...view.my_hand].sort(
        (a, b) => cardDiscardValue(b) - cardDiscardValue(a),
      );
      const nonJokers = sortedAttachCandidates.filter((c) => c.kind.type === 'standard');
      const jokers = sortedAttachCandidates.filter((c) => c.kind.type === 'joker');
      for (const card of [...nonJokers, ...jokers]) {
        const target = view.table_melds.find((tableMeld) => canAttachCardToMeld(tableMeld, card));
        if (target) {
          return { type: 'attach_card', meld_id: target.id, card_id: card.id };
        }
      }
    }
  }

  const toDiscard = chooseDiscardCard(view.my_hand);
  return { type: 'discard', card_id: toDiscard?.id ?? 0 };
}
