<script setup lang="ts">
import { useI18n } from '../i18n';
import type { Card } from '../types/scala40';
import PlayingCard from './PlayingCard.vue';
import UiIcon from './UiIcon.vue';

const emit = defineEmits<{
  openRules: [];
}>();

const { t } = useI18n();

const SAMPLE_BLACKJACK_CARDS: readonly Card[] = [
  { id: 901, kind: { type: 'standard', suit: 'spades', rank: 'ace' } },
  { id: 902, kind: { type: 'standard', suit: 'hearts', rank: 'jack' } },
];
</script>

<template>
  <section
    class="flex flex-col h-full justify-between gap-1.5 sm:gap-2.5"
    :aria-label="t.howToPlay.heading"
  >
    <div class="relative flex items-center justify-between md:justify-center gap-2">
      <h2 class="text-xs sm:text-sm font-extrabold text-white tracking-tight">
        {{ t.howToPlay.heading }}
      </h2>
      <button
        type="button"
        class="home-howto-rules-inline md:absolute md:right-0 text-[11px] font-semibold text-white/60 hover:text-white underline underline-offset-2 cursor-pointer"
        @click="emit('openRules')"
      >
        {{ t.howToPlay.fullRules }}
      </button>
    </div>

    <div
      class="felt-board home-felt rounded-lg px-3 py-2 flex flex-col items-center justify-center gap-1.5 overflow-hidden"
    >
      <div class="flex items-center justify-center -space-x-2.5">
        <PlayingCard
          v-for="card in SAMPLE_BLACKJACK_CARDS"
          :key="card.id"
          :card="card"
          size="sm"
        />
      </div>
      <div class="flex items-center gap-1.5">
        <span class="px-2 py-0.5 rounded bg-[#1a1917]/85 border border-white/15 text-[10px] font-extrabold text-white tabular-nums">
          21
        </span>
        <span class="px-2 py-0.5 rounded bg-[#2c2516]/90 border border-[#e5a93c]/45 text-[10px] font-bold text-[#e5a93c] tabular-nums">
          3:2
        </span>
      </div>
    </div>

    <ul class="space-y-1.5 sm:space-y-2 text-[11px] sm:text-xs text-white/80">
      <li class="flex items-start gap-2">
        <UiIcon name="chips" :size="14" class="text-[#a9da78] shrink-0 mt-0.5" />
        <span class="leading-snug">{{ t.lobby.bjFeaturePayout }}</span>
      </li>
      <li class="flex items-start gap-2">
        <UiIcon name="shield" :size="14" class="text-[#e5a93c] shrink-0 mt-0.5" />
        <span class="leading-snug">{{ t.lobby.bjFeatureDealer }}. {{ t.lobby.bjFeatureActions }}</span>
      </li>
      <li class="flex items-start gap-2">
        <UiIcon name="users" :size="14" class="text-white/55 shrink-0 mt-0.5" />
        <span class="leading-snug">{{ t.lobby.bjFeatureChips }}</span>
      </li>
    </ul>

    <div class="flex flex-col items-center gap-1">
      <button
        type="button"
        class="home-howto-rules-desktop self-center text-[11px] font-semibold text-white/55 hover:text-white underline underline-offset-2 cursor-pointer"
        @click="emit('openRules')"
      >
        {{ t.howToPlay.fullRules }}
      </button>
      <p class="text-[10px] sm:text-[11px] text-white/40 text-center">
        {{ t.blackjack.virtualNote }}
      </p>
    </div>
  </section>
</template>
