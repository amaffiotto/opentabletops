<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from '../i18n';
import type { Card } from '../types/scala40';
import { formatCardShort } from '../utils/cards';
import { CARD_SVG_FACE_VIEWBOX, cardSvgHref } from '../utils/cardSvg';

const props = withDefaults(
  defineProps<{
    card: Card | null;
    faceDown?: boolean;
    compact?: boolean;
    delayMs?: number;
  }>(),
  {
    faceDown: false,
    compact: false,
    delayMs: 0,
  },
);

const { locale } = useI18n();

const frontHref = computed(() => (props.card ? cardSvgHref(props.card) : null));
const ariaLabel = computed(() => {
  if (props.faceDown || !props.card) {
    return 'Carta coperta';
  }
  return formatCardShort(props.card, locale.value);
});

const sizeClass = computed(() =>
  props.compact
    ? 'w-[54px] h-[78px] sm:w-[70px] sm:h-[100px]'
    : 'w-[68px] h-[98px] sm:w-[88px] sm:h-[126px] lg:w-[98px] lg:h-[140px]',
);
</script>

<template>
  <div
    :class="['perspective-900 shrink-0 animate-bj-deal select-none', sizeClass]"
    :style="{ animationDelay: `${delayMs}ms` }"
    :aria-label="ariaLabel"
  >
    <div
      :class="[
        'relative w-full h-full preserve-3d transition-transform duration-500 ease-out',
        faceDown || !frontHref ? 'rotate-y-180' : '',
      ]"
    >
      <div
        class="backface-hidden absolute inset-0 rounded-lg overflow-hidden bg-white p-1 sm:p-1.5 shadow-[0_8px_22px_rgba(0,0,0,0.45)] ring-1 ring-black/15"
      >
        <svg
          v-if="frontHref"
          :viewBox="CARD_SVG_FACE_VIEWBOX"
          preserveAspectRatio="xMidYMid meet"
          class="w-full h-full block pointer-events-none"
          aria-hidden="true"
        >
          <use :href="frontHref" />
        </svg>
      </div>

      <div
        class="backface-hidden rotate-y-180 absolute inset-0 rounded-lg overflow-hidden bg-[#1e3127] shadow-[0_8px_22px_rgba(0,0,0,0.45)] ring-1 ring-white/20 p-1.5 flex items-center justify-center"
      >
        <div
          class="w-full h-full rounded-md border border-white/20 flex items-center justify-center"
          style="background-image: repeating-linear-gradient(45deg, rgba(255,255,255,0.035) 0, rgba(255,255,255,0.035) 2px, transparent 2px, transparent 8px); background-color: #18281f;"
        >
          <img
            src="/logo-crab-icon.png"
            alt=""
            class="w-7 sm:w-10 h-auto object-contain opacity-90 select-none pointer-events-none"
          />
        </div>
      </div>
    </div>
  </div>
</template>
