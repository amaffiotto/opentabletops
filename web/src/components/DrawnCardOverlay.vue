<script setup lang="ts">
import { useI18n } from '../i18n';
import type { Card } from '../types/scala40';
import { CARD_SVG_VIEWBOX, cardBackHref } from '../utils/cardSvg';
import PlayingCard from './PlayingCard.vue';

defineProps<{
  card: Card | null;
  stage: 'start' | 'flip' | 'glide' | null;
}>();

const { t } = useI18n();
const backHref = cardBackHref();
</script>

<template>
  <div
    v-if="card && stage"
    class="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
    aria-live="polite"
  >
    <div
      :class="[
        'draw-glide-stage flex flex-col items-center gap-2',
        stage === 'glide' ? 'draw-glide-end' : 'translate-y-0 scale-100 opacity-100',
      ]"
    >
      <span class="px-2.5 py-0.5 rounded bg-[#1d1b18]/92 border border-white/15 text-[11px] font-semibold text-white shadow">
        {{ t.game.youDrew }}
      </span>

      <div class="perspective-900 w-[76px] h-[110px] sm:w-[90px] sm:h-[130px]">
        <div
          :class="[
            'draw-flip-inner preserve-3d relative w-full h-full',
            stage === 'flip' || stage === 'glide' ? 'rotate-y-180' : '',
          ]"
        >
          <div class="card-svg-shadow backface-hidden absolute inset-0 rounded-[8px] overflow-hidden bg-white ring-1 ring-black/25">
            <svg :viewBox="CARD_SVG_VIEWBOX" class="w-full h-full block" aria-hidden="true">
              <use :href="backHref" fill="#1e3a5f" />
            </svg>
          </div>
          <div class="backface-hidden rotate-y-180 absolute inset-0 flex items-center justify-center">
            <PlayingCard
              :card="card"
              class="!w-full !h-full !rounded-[8px] ring-2 ring-[#81b64c]/80"
            />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
