<script setup lang="ts">
import { computed } from 'vue';
import type { Card, Suit } from '../types/scala40';
import { isRedSuit, rankLabel } from '../utils/cards';
import SuitIcon from './SuitIcon.vue';

const props = withDefaults(
  defineProps<{
    card: Card;
    selected?: boolean;
    highlighted?: boolean;
    compact?: boolean;
    clickable?: boolean;
  }>(),
  {
    selected: false,
    highlighted: false,
    compact: false,
    clickable: false,
  },
);

const emit = defineEmits<{
  click: [card: Card];
}>();

const suitKind = computed<Suit | 'joker'>(() =>
  props.card.kind.type === 'standard' ? props.card.kind.suit : 'joker',
);

const faceRank = computed(() =>
  props.card.kind.type === 'standard' ? rankLabel(props.card.kind.rank) : 'J',
);

const inkClass = computed(() => {
  if (props.card.kind.type === 'joker') {
    return 'text-[#b7791f]';
  }
  return isRedSuit(props.card.kind.suit) ? 'text-[#c92a2a]' : 'text-[#1c1e22]';
});

const frameClass = computed(() =>
  props.compact
    ? 'w-[46px] h-[64px] rounded-[5px]'
    : 'w-[58px] h-[84px] sm:w-[64px] sm:h-[92px] rounded-[7px]',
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
      'card-paper relative select-none overflow-hidden border flex items-center justify-center shrink-0 transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#81b64c]',
      selected
        ? '-translate-y-4 border-[#81b64c] ring-2 ring-[#81b64c] z-20'
        : highlighted
          ? 'border-[#e5a93c] ring-2 ring-[#e5a93c]'
          : 'border-black/25',
      clickable
        ? 'cursor-pointer hover:-translate-y-1.5 hover:z-10'
        : 'cursor-default',
    ]"
    @click="handleClick"
  >
    <div
      :class="[
        'absolute flex flex-col items-center leading-none font-bold',
        compact ? 'top-1 left-1 gap-0.5' : 'top-1.5 left-1.5 gap-0.5',
      ]"
    >
      <span :class="compact ? 'text-[11px]' : 'text-[13px] sm:text-[14px]'">{{ faceRank }}</span>
      <SuitIcon :suit="suitKind" :size="compact ? 9 : 11" />
    </div>

    <SuitIcon :suit="suitKind" :size="compact ? 18 : 26" />

    <div
      v-if="!compact"
      class="absolute bottom-1.5 right-1.5 flex flex-col items-center leading-none font-bold rotate-180 gap-0.5 opacity-90"
    >
      <span class="text-[13px] sm:text-[14px]">{{ faceRank }}</span>
      <SuitIcon :suit="suitKind" :size="11" />
    </div>
  </button>
</template>
