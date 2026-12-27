<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from '../i18n';
import type { Card } from '../types/scala40';
import { formatCardShort } from '../utils/cards';
import { CARD_SVG_VIEWBOX, cardSvgHref } from '../utils/cardSvg';

const props = withDefaults(
  defineProps<{
    card: Card;
    selected?: boolean;
    highlighted?: boolean;
    newlyDrawn?: boolean;
    compact?: boolean;
    size?: 'sm' | 'md' | 'lg';
    clickable?: boolean;
  }>(),
  {
    selected: false,
    highlighted: false,
    newlyDrawn: false,
    compact: false,
    size: undefined,
    clickable: false,
  },
);

const emit = defineEmits<{
  click: [card: Card];
}>();

const { locale } = useI18n();

const svgHref = computed(() => cardSvgHref(props.card));
const cardLabel = computed(() => formatCardShort(props.card, locale.value));

const effectiveSize = computed<'sm' | 'md' | 'lg'>(() => {
  if (props.size) {
    return props.size;
  }
  return props.compact ? 'sm' : 'lg';
});

const frameClass = computed(() => {
  if (effectiveSize.value === 'sm') {
    return 'w-[42px] h-[61px] sm:w-[48px] sm:h-[69px] rounded-[4px]';
  }
  if (effectiveSize.value === 'md') {
    return 'w-[50px] h-[72px] sm:w-[58px] sm:h-[84px] rounded-[5px]';
  }
  return 'w-[56px] h-[81px] sm:w-[68px] sm:h-[98px] rounded-[6px]';
});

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
    :aria-label="cardLabel"
    :class="[
      frameClass,
      'card-svg-shadow relative select-none overflow-hidden bg-white p-0 block shrink-0 transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#81b64c]',
      selected
        ? '-translate-y-3 sm:-translate-y-4 ring-2 ring-[#81b64c] z-20'
        : highlighted
          ? 'ring-2 ring-[#e5a93c]'
          : newlyDrawn
            ? 'ring-2 ring-[#63c795]'
            : 'ring-1 ring-black/20',
      clickable ? 'cursor-pointer hover:-translate-y-1.5 hover:z-10' : 'cursor-default',
    ]"
    @click="handleClick"
  >
    <svg
      :viewBox="CARD_SVG_VIEWBOX"
      class="w-full h-full block pointer-events-none"
      aria-hidden="true"
    >
      <use :href="svgHref" />
    </svg>
  </button>
</template>
