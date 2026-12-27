<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from '../i18n';
import type { Card, Rank, Suit } from '../types/scala40';
import { isRedSuit, rankLabel } from '../utils/cards';
import SuitIcon from './SuitIcon.vue';

type PipCoord = readonly [x: number, y: number, flip?: boolean];

const PIP_LAYOUTS: Partial<Record<Rank, readonly PipCoord[]>> = {
  two: [[50, 24], [50, 76, true]],
  three: [[50, 22], [50, 50], [50, 78, true]],
  four: [[30, 24], [70, 24], [30, 76, true], [70, 76, true]],
  five: [[30, 24], [70, 24], [50, 50], [30, 76, true], [70, 76, true]],
  six: [[30, 22], [70, 22], [30, 50], [70, 50], [30, 78, true], [70, 78, true]],
  seven: [[30, 22], [70, 22], [50, 36], [30, 50], [70, 50], [30, 78, true], [70, 78, true]],
  eight: [
    [30, 20],
    [70, 20],
    [50, 35],
    [30, 50],
    [70, 50],
    [50, 65, true],
    [30, 80, true],
    [70, 80, true],
  ],
  nine: [
    [30, 19],
    [70, 19],
    [30, 39],
    [70, 39],
    [50, 50],
    [30, 61, true],
    [70, 61, true],
    [30, 81, true],
    [70, 81, true],
  ],
  ten: [
    [30, 18],
    [70, 18],
    [50, 30],
    [30, 39],
    [70, 39],
    [30, 61, true],
    [70, 61, true],
    [50, 70, true],
    [30, 82, true],
    [70, 82, true],
  ],
};

const props = withDefaults(
  defineProps<{
    card: Card;
    selected?: boolean;
    highlighted?: boolean;
    newlyDrawn?: boolean;
    compact?: boolean;
    clickable?: boolean;
  }>(),
  {
    selected: false,
    highlighted: false,
    newlyDrawn: false,
    compact: false,
    clickable: false,
  },
);

const emit = defineEmits<{
  click: [card: Card];
}>();

const { t } = useI18n();

const isJoker = computed(() => props.card.kind.type === 'joker');
const suitKind = computed<Suit | 'joker'>(() =>
  props.card.kind.type === 'standard' ? props.card.kind.suit : 'joker',
);
const cardRank = computed<Rank | null>(() =>
  props.card.kind.type === 'standard' ? props.card.kind.rank : null,
);
const faceRank = computed(() => (cardRank.value ? rankLabel(cardRank.value) : '★'));
const isCourt = computed(
  () => cardRank.value === 'jack' || cardRank.value === 'queen' || cardRank.value === 'king',
);
const isAce = computed(() => cardRank.value === 'ace');
const pipCoords = computed<readonly PipCoord[]>(() =>
  cardRank.value ? (PIP_LAYOUTS[cardRank.value] ?? []) : [],
);

const inkClass = computed(() => {
  if (isJoker.value) {
    return 'text-[#9e6b1d]';
  }
  return props.card.kind.type === 'standard' && isRedSuit(props.card.kind.suit)
    ? 'text-[#b52626]'
    : 'text-[#191c22]';
});

const frameClass = computed(() =>
  props.compact
    ? 'w-[42px] h-[60px] sm:w-[46px] sm:h-[64px] rounded-[5px]'
    : 'w-[54px] h-[78px] sm:w-[66px] sm:h-[96px] rounded-[7px]',
);

/** Emits card click only when interactive. */
function handleClick(): void {
  if (props.clickable) {
    emit('click', props.card);
  }
}
</script>

<template>
  <button
    type="button"
    :disabled="!clickable"
    :class="[
      frameClass,
      inkClass,
      isJoker ? 'card-joker-paper' : 'card-paper',
      'relative select-none overflow-hidden border flex items-center justify-center shrink-0 transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#81b64c]',
      selected
        ? '-translate-y-3 sm:-translate-y-4 border-[#81b64c] ring-2 ring-[#81b64c] z-20'
        : highlighted
          ? 'border-[#d69b27] ring-2 ring-[#d69b27]'
          : newlyDrawn
            ? 'border-[#63c795] ring-2 ring-[#63c795]'
            : isJoker
              ? 'border-[#c8a863]'
              : 'border-[#cfc6b4]',
      clickable ? 'cursor-pointer hover:-translate-y-1.5 hover:z-10' : 'cursor-default',
    ]"
    @click="handleClick"
  >
    <!-- Subtle inner hairline frame for authentic printed-card structure -->
    <span
      v-if="!compact"
      :class="[
        'pointer-events-none absolute inset-[4px] sm:inset-[5px] rounded-[4px] border',
        isJoker ? 'border-[#d4ba7e]/75' : 'border-[#ddd4c2]/80',
      ]"
      aria-hidden="true"
    />

    <!-- Top-left corner index -->
    <div
      :class="[
        'absolute flex flex-col items-center leading-none font-bold z-10',
        compact ? 'top-0.5 left-1 gap-[1px]' : 'top-[5px] left-[5px] sm:top-[6px] sm:left-[6px] gap-[1px]',
      ]"
    >
      <span
        :class="[
          'font-card-rank',
          compact
            ? 'text-[10px] sm:text-[11px]'
            : faceRank === '10'
              ? 'text-[10px] sm:text-[11px] tracking-tighter'
              : 'text-[11px] sm:text-[13px]',
        ]"
      >
        {{ faceRank }}
      </span>
      <SuitIcon :suit="suitKind" :size="compact ? 8 : 9" />
    </div>

    <!-- Compact / Meld centerpiece -->
    <template v-if="compact">
      <SuitIcon :suit="suitKind" :size="16" class="translate-y-0.5" />
    </template>

    <!-- Full-size Joker card face -->
    <template v-else-if="isJoker">
      <div class="flex flex-col items-center justify-center gap-0.5 z-10">
        <SuitIcon suit="joker" :size="26" />
        <span class="font-card-rank text-[7px] sm:text-[8px] font-bold tracking-[0.14em] text-[#8a5d17] uppercase">
          {{ t.game.jokerLabel }}
        </span>
      </div>
    </template>

    <!-- Full-size Ace ornate centerpiece -->
    <template v-else-if="isAce">
      <div
        :class="[
          'relative flex items-center justify-center rounded-full border z-10',
          suitKind === 'spades'
            ? 'w-9 h-9 sm:w-11 sm:h-11 border-[#b0832a]/60 bg-[#b0832a]/[0.06]'
            : 'w-8 h-8 sm:w-10 sm:h-10 border-current/20',
        ]"
      >
        <SuitIcon :suit="suitKind" :size="suitKind === 'spades' ? 24 : 22" />
      </div>
    </template>

    <!-- Full-size Court medallion (J, Q, K) -->
    <template v-else-if="isCourt">
      <div class="relative w-[30px] h-[44px] sm:w-[38px] sm:h-[58px] rounded-[4px] border border-[#b0832a]/55 bg-white/55 flex flex-col items-center justify-center gap-0.5 z-10">
        <!-- Minimalist heraldic crest -->
        <svg
          v-if="cardRank === 'king'"
          class="w-4 h-4 sm:w-5 sm:h-5 text-[#b0832a]"
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M3 18L5 8L9.5 12.5L12 6L14.5 12.5L19 8L21 18H3ZM4 20H20V21.5H4V20Z" />
        </svg>
        <svg
          v-else-if="cardRank === 'queen'"
          class="w-4 h-4 sm:w-5 sm:h-5 text-[#b0832a]"
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M12 3C13.2 5.2 14.3 6.8 14.3 8.4C14.3 9.7 13.4 10.6 12.6 11C14.2 10.2 16 9.9 17.8 10.5C17 12.3 15.6 13.4 13.4 13.8V16.8H16V18.6H8V16.8H10.6V13.8C8.4 13.4 7 12.3 6.2 10.5C8 9.9 9.8 10.2 11.4 11C10.6 10.6 9.7 9.7 9.7 8.4C9.7 6.8 10.8 5.2 12 3ZM6.5 20H17.5V21.5H6.5V20Z" />
        </svg>
        <svg
          v-else
          class="w-4 h-4 sm:w-5 sm:h-5 text-[#b0832a]"
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M12 2.5L19 5.5V11.2C19 16.1 16 19.6 12 21.5C8 19.6 5 16.1 5 11.2V5.5L12 2.5ZM12 6.8L8.8 10.8L12 14.8L15.2 10.8L12 6.8Z" />
        </svg>
        <SuitIcon :suit="suitKind" :size="13" />
      </div>
    </template>

    <!-- Full-size Number card (2–10): symmetric pip layout on desktop, crisp emblem on mobile -->
    <template v-else>
      <div class="hidden sm:block absolute inset-y-[12px] inset-x-[15px] pointer-events-none">
        <SuitIcon
          v-for="(pip, idx) in pipCoords"
          :key="idx"
          :suit="suitKind"
          :size="9"
          :class="['absolute -translate-x-1/2 -translate-y-1/2', pip[2] ? 'rotate-180' : '']"
          :style="{ left: `${pip[0]}%`, top: `${pip[1]}%` }"
        />
      </div>
      <SuitIcon :suit="suitKind" :size="20" class="sm:hidden" />
    </template>

    <!-- Bottom-right inverted corner index on full-size cards -->
    <div
      v-if="!compact"
      class="absolute bottom-[5px] right-[5px] sm:bottom-[6px] sm:right-[6px] flex flex-col items-center leading-none font-bold rotate-180 gap-[1px] opacity-90 z-10"
    >
      <span
        :class="[
          'font-card-rank',
          faceRank === '10'
            ? 'text-[10px] sm:text-[11px] tracking-tighter'
            : 'text-[11px] sm:text-[13px]',
        ]"
      >
        {{ faceRank }}
      </span>
      <SuitIcon :suit="suitKind" :size="9" />
    </div>
  </button>
</template>
