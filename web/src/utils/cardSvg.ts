import type { Card, Rank, Suit } from '../types/scala40';

/** Public path to the vendored `htdebeer/SVG-cards` (LGPL-2.1) vector playing card sprite. */
export const CARD_SVG_SPRITE_PATH = '/svg-cards.svg';

/** Natural viewBox matching every card symbol in `htdebeer/SVG-cards` aligned at `(0, 0)`. */
export const CARD_SVG_VIEWBOX = '0 0 169.075 244.64';

/** Inset viewBox trimming the raw 2.5px black outer stroke of `SVG-cards` for clean padded rendering. */
export const CARD_SVG_FACE_VIEWBOX = '3.2 3.2 162.675 238.24';

/** Simplified back symbol recommended for crisp, fast browser rendering. */
export const CARD_BACK_SYMBOL_ID = 'alternate-back';

const SUIT_PREFIX: Record<Suit, string> = {
  hearts: 'heart',
  diamonds: 'diamond',
  clubs: 'club',
  spades: 'spade',
};

const RANK_SUFFIX: Record<Rank, string> = {
  ace: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
  jack: 'jack',
  queen: 'queen',
  king: 'king',
};

/** Maps a Scala 40 `Card` to its corresponding symbol ID in `svg-cards.svg`. */
export function cardSvgSymbolId(card: Card): string {
  if (card.kind.type === 'joker') {
    return card.id % 2 === 0 ? 'joker_red' : 'joker_black';
  }
  return `${SUIT_PREFIX[card.kind.suit]}_${RANK_SUFFIX[card.kind.rank]}`;
}

/** Returns the SVG `<use>` href pointing to the face artwork for `card`. */
export function cardSvgHref(card: Card): string {
  return `${CARD_SVG_SPRITE_PATH}#${cardSvgSymbolId(card)}`;
}

/** Returns the SVG `<use>` href pointing to the simplified card back artwork. */
export function cardBackHref(): string {
  return `${CARD_SVG_SPRITE_PATH}#${CARD_BACK_SYMBOL_ID}`;
}
