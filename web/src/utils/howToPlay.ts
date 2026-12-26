import type { Locale } from '../i18n';
import type { Card } from '../types/scala40';

/** Single step in the interactive lobby walkthrough. */
export interface HowToPlayStep {
  id: 'invite' | 'open40' | 'finish';
  stepNumber: 1 | 2 | 3;
  title: string;
  description: string;
}

/** Ordered Italian steps shown in the Gartic-Phone-style lobby guide. */
export const HOW_TO_PLAY_STEPS: readonly HowToPlayStep[] = [
  {
    id: 'invite',
    stepNumber: 1,
    title: 'Crea la stanza e invita',
    description:
      'Scegli nome e avatar, apri il tavolo e invia il link agli amici su WhatsApp o Discord. Nessuna registrazione.',
  },
  {
    id: 'open40',
    stepNumber: 2,
    title: 'Pesca e apri con 40 punti',
    description:
      'Al tuo turno pesca dal mazzo. Per la prima calata servono almeno 40 punti sommando tris o scale dello stesso seme.',
  },
  {
    id: 'finish',
    stepNumber: 3,
    title: 'Attacca, usa i Jolly e chiudi',
    description:
      'Dopo l’apertura puoi pescare dagli scarti, attaccare carte sul tavolo, sostituire i Jolly e vincere scartando l’ultima carta.',
  },
];

const HOW_TO_PLAY_STEPS_EN: readonly HowToPlayStep[] = [
  {
    id: 'invite',
    stepNumber: 1,
    title: 'Create a room and invite',
    description:
      'Pick a name and avatar, open a table, and send the link on WhatsApp or Discord. No signup required.',
  },
  {
    id: 'open40',
    stepNumber: 2,
    title: 'Draw and open with 40 points',
    description:
      'Draw from the deck on your turn. Your first meld needs at least 40 points across sets or same-suit runs.',
  },
  {
    id: 'finish',
    stepNumber: 3,
    title: 'Attach, swap Jokers, and win',
    description:
      'After opening you can draw discards, attach cards to table melds, recover Jokers, and win by discarding your last card.',
  },
];

/** Returns localized lobby walkthrough steps for `locale`. */
export function getHowToPlaySteps(locale: Locale): readonly HowToPlayStep[] {
  return locale === 'en' ? HOW_TO_PLAY_STEPS_EN : HOW_TO_PLAY_STEPS;
}

/** Sample royal run totaling 31 points (Q♥ + K♥ + A♥) for step 2. */
export const SAMPLE_RUN_CARDS: readonly Card[] = [
  { id: 901, kind: { type: 'standard', suit: 'hearts', rank: 'queen' } },
  { id: 902, kind: { type: 'standard', suit: 'hearts', rank: 'king' } },
  { id: 903, kind: { type: 'standard', suit: 'hearts', rank: 'ace' } },
];

/** Sample set totaling 15 points (5♠ + 5♦ + 5♣) for step 2. */
export const SAMPLE_SET_CARDS: readonly Card[] = [
  { id: 904, kind: { type: 'standard', suit: 'spades', rank: 'five' } },
  { id: 905, kind: { type: 'standard', suit: 'diamonds', rank: 'five' } },
  { id: 906, kind: { type: 'standard', suit: 'clubs', rank: 'five' } },
];

/** Sample run featuring a Joker replacement for step 3. */
export const SAMPLE_JOKER_RUN: readonly Card[] = [
  { id: 907, kind: { type: 'standard', suit: 'clubs', rank: 'seven' } },
  { id: 908, kind: { type: 'standard', suit: 'clubs', rank: 'eight' } },
  { id: 909, kind: { type: 'joker' } },
  { id: 910, kind: { type: 'standard', suit: 'clubs', rank: 'ten' } },
];

/** Returns the next step index wrapping around to zero. */
export function nextHowToPlayIndex(current: number): number {
  return (current + 1) % HOW_TO_PLAY_STEPS.length;
}

/** Returns the previous step index wrapping around to the last step. */
export function prevHowToPlayIndex(current: number): number {
  const count = HOW_TO_PLAY_STEPS.length;
  return (current - 1 + count) % count;
}
