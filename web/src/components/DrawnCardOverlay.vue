<script setup lang="ts">
import { useI18n } from '../i18n';
import type { Card } from '../types/scala40';
import PlayingCard from './PlayingCard.vue';

defineProps<{
  card: Card | null;
  stage: 'start' | 'flip' | 'glide' | null;
}>();

const { t } = useI18n();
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
      <span class="px-2.5 py-0.5 rounded-full bg-[#1f1e1c]/90 border border-[#81b64c]/60 text-[11px] font-bold text-[#a9da78] shadow">
        {{ t.game.youDrew }}
      </span>

      <div class="perspective-900 w-[76px] h-[110px] sm:w-[88px] sm:h-[126px]">
        <div
          :class="[
            'draw-flip-inner preserve-3d relative w-full h-full',
            stage === 'flip' || stage === 'glide' ? 'rotate-y-180' : '',
          ]"
        >
          <div class="card-back backface-hidden absolute inset-0 rounded-[9px] shadow-2xl" />
          <div class="backface-hidden rotate-y-180 absolute inset-0 flex items-center justify-center">
            <PlayingCard
              :card="card"
              class="!w-full !h-full !rounded-[9px] shadow-2xl ring-2 ring-[#81b64c]/80"
            />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
