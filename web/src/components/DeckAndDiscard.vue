<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from '../i18n';
import type { Card } from '../types/scala40';
import PlayingCard from './PlayingCard.vue';

const props = defineProps<{
  deckCount: number;
  discardTop: Card | null;
  discardCount: number;
  canDrawDeck: boolean;
  canDrawDiscard: boolean;
}>();

const emit = defineEmits<{
  drawDeck: [];
  drawDiscard: [];
  rejectDeck: [];
  rejectDiscard: [];
}>();

const { t } = useI18n();
const rejectedPile = ref<'deck' | 'discard' | null>(null);
let rejectTimer: ReturnType<typeof setTimeout> | null = null;

/** Briefly triggers the red flash and shake feedback on the rejected pile. */
function flashRejected(pile: 'deck' | 'discard'): void {
  if (rejectTimer) {
    clearTimeout(rejectTimer);
  }
  rejectedPile.value = null;
  requestAnimationFrame(() => {
    rejectedPile.value = pile;
    rejectTimer = setTimeout(() => {
      rejectedPile.value = null;
    }, 650);
  });
}

/** Handles clicking the deck, drawing if allowed or triggering a red block signal. */
function handleDeckClick(): void {
  if (props.canDrawDeck) {
    emit('drawDeck');
    return;
  }
  flashRejected('deck');
  emit('rejectDeck');
}

/** Handles clicking the discard pile, drawing if allowed or triggering a red block signal. */
function handleDiscardClick(): void {
  if (props.canDrawDiscard) {
    emit('drawDiscard');
    return;
  }
  flashRejected('discard');
  emit('rejectDiscard');
}
</script>

<template>
  <div class="flex items-center justify-center gap-8 py-1">
    <div class="flex flex-col items-center gap-1.5">
      <div
        :class="[
          'relative',
          rejectedPile === 'deck' ? 'animate-reject' : '',
        ]"
      >
        <div
          v-if="deckCount > 2"
          class="card-back absolute inset-0 translate-x-[4px] translate-y-[4px] rounded-[7px] opacity-65 pointer-events-none"
        />
        <div
          v-if="deckCount > 1"
          class="card-back absolute inset-0 translate-x-[2px] translate-y-[2px] rounded-[7px] opacity-85 pointer-events-none"
        />
        <button
          type="button"
          :class="[
            'card-back relative w-[58px] h-[84px] sm:w-[64px] sm:h-[92px] rounded-[7px] flex flex-col items-center justify-center transition-all duration-150',
            rejectedPile === 'deck'
              ? 'ring-3 ring-red-500 cursor-not-allowed'
              : canDrawDeck
                ? 'ring-2 ring-[#81b64c] cursor-pointer hover:-translate-y-1'
                : 'opacity-90 cursor-not-allowed',
          ]"
          @click="handleDeckClick"
        >
          <span class="text-base sm:text-lg font-extrabold text-white tabular-nums drop-shadow">
            {{ deckCount }}
          </span>
          <span
            v-if="rejectedPile === 'deck'"
            class="absolute inset-0 rounded-[7px] bg-red-600/45 flex items-center justify-center"
            aria-hidden="true"
          >
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.6">
              <circle cx="12" cy="12" r="9" />
              <line x1="6.5" y1="6.5" x2="17.5" y2="17.5" />
            </svg>
          </span>
        </button>
      </div>
      <span
        :class="[
          'text-xs font-medium',
          rejectedPile === 'deck' ? 'text-red-300 font-semibold' : 'text-white/75',
        ]"
      >
        {{ rejectedPile === 'deck' ? t.game.deckBlocked : canDrawDeck ? t.game.drawFromDeck : t.game.deck }}
      </span>
    </div>

    <div class="flex flex-col items-center gap-1.5">
      <div
        :class="[
          'relative',
          rejectedPile === 'discard' ? 'animate-reject' : '',
        ]"
      >
        <div
          v-if="discardTop && discardCount > 1"
          class="card-paper absolute inset-0 translate-x-[2px] translate-y-[2px] rounded-[7px] opacity-40 pointer-events-none"
        />
        <div
          v-if="discardTop"
          :class="[
            'relative rounded-[7px]',
            rejectedPile === 'discard' ? 'ring-3 ring-red-500' : '',
          ]"
        >
          <PlayingCard
            :card="discardTop"
            clickable
            :highlighted="canDrawDiscard"
            @click="handleDiscardClick"
          />
          <span
            v-if="rejectedPile === 'discard'"
            class="absolute inset-0 rounded-[7px] bg-red-600/40 pointer-events-none flex items-center justify-center"
            aria-hidden="true"
          >
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.6">
              <circle cx="12" cy="12" r="9" />
              <line x1="6.5" y1="6.5" x2="17.5" y2="17.5" />
            </svg>
          </span>
        </div>
        <button
          v-else
          type="button"
          class="w-[58px] h-[84px] sm:w-[64px] sm:h-[92px] rounded-[7px] bg-black/15 border border-white/15 flex items-center justify-center text-xs text-white/45 cursor-not-allowed"
          @click="handleDiscardClick"
        >
          {{ t.game.empty }}
        </button>
      </div>
      <span
        :class="[
          'text-xs font-medium tabular-nums',
          rejectedPile === 'discard' ? 'text-red-300 font-semibold' : 'text-white/75',
        ]"
      >
        {{ rejectedPile === 'discard' ? t.game.discardBlocked : canDrawDiscard ? t.game.drawFromDiscard : t.game.discardCount(discardCount) }}
      </span>
    </div>
  </div>
</template>
