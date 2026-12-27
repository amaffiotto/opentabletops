<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useI18n } from '../i18n';
import {
  SAMPLE_JOKER_RUN,
  SAMPLE_RUN_CARDS,
  SAMPLE_SET_CARDS,
  getHowToPlaySteps,
  nextHowToPlayIndex,
  prevHowToPlayIndex,
} from '../utils/howToPlay';
import PlayingCard from './PlayingCard.vue';

const emit = defineEmits<{
  openRules: [];
}>();

const { locale, t } = useI18n();
const activeIndex = ref(0);
const manuallyPaused = ref(false);
const hovered = ref(false);

let cycleTimer: ReturnType<typeof setInterval> | null = null;

const localizedSteps = computed(() => getHowToPlaySteps(locale.value));
const activeStep = computed(() => localizedSteps.value[activeIndex.value] ?? localizedSteps.value[0]!);

onMounted(() => {
  startAutoCycle();
});

onBeforeUnmount(() => {
  stopAutoCycle();
});

/** Selects a specific guide step and stops automatic rotation. */
function selectStep(index: number): void {
  activeIndex.value = index;
  manuallyPaused.value = true;
}

/** Advances to the next guide step and stops automatic rotation. */
function stepForward(): void {
  activeIndex.value = nextHowToPlayIndex(activeIndex.value);
  manuallyPaused.value = true;
}

/** Returns to the previous guide step and stops automatic rotation. */
function stepBackward(): void {
  activeIndex.value = prevHowToPlayIndex(activeIndex.value);
  manuallyPaused.value = true;
}

/** Starts gentle auto-cycling when the user has not requested reduced motion. */
function startAutoCycle(): void {
  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced || cycleTimer) {
    return;
  }
  cycleTimer = setInterval(() => {
    if (!manuallyPaused.value && !hovered.value) {
      activeIndex.value = nextHowToPlayIndex(activeIndex.value);
    }
  }, 4800);
}

/** Stops the active auto-cycle timer if one is running. */
function stopAutoCycle(): void {
  if (cycleTimer) {
    clearInterval(cycleTimer);
    cycleTimer = null;
  }
}
</script>

<template>
  <section
    class="flex flex-col h-full justify-between gap-1.5 sm:gap-2.5"
    :aria-label="t.howToPlay.heading"
    @mouseenter="hovered = true"
    @mouseleave="hovered = false"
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
      <template v-if="activeStep.id === 'invite'">
        <div class="flex items-center justify-center gap-2.5 sm:gap-3 w-full">
          <div class="flex flex-col items-center gap-1">
            <img
              src="/avatars/avatar-1.svg"
              alt=""
              class="w-8 h-8 sm:w-10 sm:h-10 rounded-lg ring-2 ring-[#81b64c] bg-[#282623] shadow"
            />
            <span class="text-[10px] font-semibold text-white/90">{{ t.howToPlay.host }}</span>
          </div>
          <div class="flex flex-col items-center gap-0.5 px-1">
            <span class="px-2 py-0.5 rounded bg-[#1a1917]/80 border border-white/15 text-[10px] sm:text-[11px] font-semibold text-white tabular-nums whitespace-nowrap">
              ?room=K7P2
            </span>
            <span class="text-[9px] sm:text-[10px] font-medium text-white/75">{{ t.howToPlay.shareLink }}</span>
          </div>
          <div class="flex flex-col items-center gap-1">
            <img
              src="/avatars/avatar-3.svg"
              alt=""
              class="w-8 h-8 sm:w-10 sm:h-10 rounded-lg ring-1 ring-white/25 bg-[#282623] shadow"
            />
            <span class="text-[10px] font-semibold text-white/90">{{ t.howToPlay.guest }}</span>
          </div>
        </div>
        <span class="home-felt-badge text-[10px] font-semibold text-[#c5e5a3]">
          {{ t.howToPlay.ready }}
        </span>
      </template>

      <template v-else-if="activeStep.id === 'open40'">
        <div class="flex items-center justify-center gap-2 sm:gap-3">
          <div class="flex items-center -space-x-2.5">
            <PlayingCard v-for="card in SAMPLE_RUN_CARDS" :key="card.id" :card="card" size="sm" />
          </div>
          <div class="flex items-center -space-x-2.5">
            <PlayingCard v-for="card in SAMPLE_SET_CARDS" :key="card.id" :card="card" size="sm" />
          </div>
        </div>
        <span class="home-felt-badge text-[10px] font-semibold text-[#d7e8c4] tabular-nums">
          {{ t.howToPlay.openingBadge }}
        </span>
      </template>

      <template v-else>
        <div class="flex items-center justify-center -space-x-2.5">
          <PlayingCard
            v-for="card in SAMPLE_JOKER_RUN"
            :key="card.id"
            :card="card"
            :highlighted="card.kind.type === 'joker'"
            size="sm"
          />
        </div>
        <span class="home-felt-badge text-[10px] font-semibold text-[#f3d492]">
          {{ t.howToPlay.finishBadge }}
        </span>
      </template>
    </div>

    <div class="home-step-copy text-center min-h-[42px] sm:min-h-[50px]">
      <h3 class="text-xs sm:text-sm font-extrabold text-white">
        {{ activeStep.stepNumber }}. {{ activeStep.title }}
      </h3>
      <p class="text-[11px] sm:text-xs text-white/65 leading-snug sm:leading-relaxed max-w-[38ch] mx-auto mt-0.5">
        {{ activeStep.description }}
      </p>
    </div>

    <div class="flex items-center justify-center gap-3">
      <button
        type="button"
        :aria-label="t.howToPlay.prevStep"
        class="btn-secondary w-7 h-7 rounded-md text-sm font-bold leading-none flex items-center justify-center cursor-pointer"
        @click="stepBackward"
      >
        ‹
      </button>

      <div class="flex items-center gap-1" role="tablist" :aria-label="t.howToPlay.stepsAria">
        <button
          v-for="(step, idx) in localizedSteps"
          :key="step.id"
          type="button"
          role="tab"
          :aria-selected="activeIndex === idx"
          :aria-label="t.howToPlay.stepLabel(step.stepNumber, step.title)"
          class="p-1.5 flex items-center justify-center cursor-pointer"
          @click="selectStep(idx)"
        >
          <span
            :class="[
              'block h-2 rounded-full transition-all',
              activeIndex === idx
                ? 'w-5 bg-[#81b64c]'
                : 'w-2 bg-white/25 hover:bg-white/50',
            ]"
          />
        </button>
      </div>

      <button
        type="button"
        :aria-label="t.howToPlay.nextStep"
        class="btn-secondary w-7 h-7 rounded-md text-sm font-bold leading-none flex items-center justify-center cursor-pointer"
        @click="stepForward"
      >
        ›
      </button>
    </div>

    <button
      type="button"
      class="home-howto-rules-desktop self-center text-[11px] font-semibold text-white/55 hover:text-white underline underline-offset-2 cursor-pointer"
      @click="emit('openRules')"
    >
      {{ t.howToPlay.fullRules }}
    </button>
  </section>
</template>
