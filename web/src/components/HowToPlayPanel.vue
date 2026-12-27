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
    class="flex flex-col h-full justify-between gap-4"
    :aria-label="t.howToPlay.heading"
    @mouseenter="hovered = true"
    @mouseleave="hovered = false"
  >
    <div class="space-y-4">
      <div class="flex items-center justify-between gap-2">
        <h2 class="text-base font-extrabold text-white tracking-tight">{{ t.howToPlay.heading }}</h2>
        <div class="flex items-center gap-1.5" role="tablist" :aria-label="t.howToPlay.stepsAria">
          <button
            v-for="(step, idx) in localizedSteps"
            :key="step.id"
            type="button"
            role="tab"
            :aria-selected="activeIndex === idx"
            :aria-label="t.howToPlay.stepLabel(step.stepNumber, step.title)"
            :class="[
              'w-7 h-7 rounded-md text-xs font-extrabold tabular-nums transition-colors cursor-pointer',
              activeIndex === idx
                ? 'bg-[#81b64c] text-white'
                : 'bg-[#302e2b] text-white/60 hover:text-white hover:bg-[#3d3a36]',
            ]"
            @click="selectStep(idx)"
          >
            {{ step.stepNumber }}
          </button>
        </div>
      </div>

      <div
        class="felt-board rounded-xl p-4 min-h-[164px] flex flex-col items-center justify-center gap-3 overflow-hidden"
      >
        <template v-if="activeStep.id === 'invite'">
          <div class="flex items-center justify-center gap-3 w-full">
            <div class="flex flex-col items-center gap-1.5">
              <img
                src="/avatars/avatar-1.svg"
                alt=""
                class="w-11 h-11 rounded-lg ring-2 ring-[#81b64c] bg-[#282623] shadow"
              />
              <span class="text-[11px] font-semibold text-white/90">{{ t.howToPlay.host }}</span>
            </div>
            <div class="flex flex-col items-center gap-1 px-2">
              <span class="px-2.5 py-1 rounded bg-[#1a1917]/80 border border-white/15 text-[11px] font-semibold text-white tabular-nums whitespace-nowrap">
                ?room=K7P2
              </span>
              <span class="text-[10px] font-medium text-white/75">{{ t.howToPlay.shareLink }}</span>
            </div>
            <div class="flex flex-col items-center gap-1.5">
              <img
                src="/avatars/avatar-3.svg"
                alt=""
                class="w-11 h-11 rounded-lg ring-1 ring-white/25 bg-[#282623] shadow"
              />
              <span class="text-[11px] font-semibold text-white/90">{{ t.howToPlay.guest }}</span>
            </div>
          </div>
          <span class="text-[11px] font-semibold text-[#c5e5a3]">
            {{ t.howToPlay.ready }}
          </span>
        </template>

        <template v-else-if="activeStep.id === 'open40'">
          <div class="flex items-center justify-center gap-3 sm:gap-4 flex-wrap">
            <div class="flex items-center -space-x-3">
              <PlayingCard v-for="card in SAMPLE_RUN_CARDS" :key="card.id" :card="card" size="md" />
            </div>
            <div class="flex items-center -space-x-3">
              <PlayingCard v-for="card in SAMPLE_SET_CARDS" :key="card.id" :card="card" size="md" />
            </div>
          </div>
          <span class="text-[11px] font-semibold text-[#d7e8c4] tabular-nums">
            {{ t.howToPlay.openingBadge }}
          </span>
        </template>

        <template v-else>
          <div class="flex items-center justify-center -space-x-3">
            <PlayingCard
              v-for="card in SAMPLE_JOKER_RUN"
              :key="card.id"
              :card="card"
              :highlighted="card.kind.type === 'joker'"
              size="md"
            />
          </div>
          <span class="text-[11px] font-semibold text-[#f3d492]">
            {{ t.howToPlay.finishBadge }}
          </span>
        </template>
      </div>

      <div class="min-h-[78px]">
        <h3 class="text-sm font-bold text-white">{{ activeStep.title }}</h3>
        <p class="text-xs text-white/70 leading-relaxed mt-1">
          {{ activeStep.description }}
        </p>
      </div>
    </div>

    <div class="pt-3 border-t border-[#34312d] flex items-center justify-between gap-2">
      <button
        type="button"
        class="text-xs font-semibold text-white/65 hover:text-white underline underline-offset-2 cursor-pointer"
        @click="emit('openRules')"
      >
        {{ t.howToPlay.fullRules }}
      </button>

      <div class="flex items-center gap-1.5">
        <button
          type="button"
          :aria-label="t.howToPlay.prevStep"
          class="btn-secondary px-2.5 py-1 rounded text-sm font-bold leading-none cursor-pointer"
          @click="stepBackward"
        >
          ‹
        </button>
        <button
          type="button"
          :aria-label="t.howToPlay.nextStep"
          class="btn-secondary px-2.5 py-1 rounded text-sm font-bold leading-none cursor-pointer"
          @click="stepForward"
        >
          ›
        </button>
      </div>
    </div>
  </section>
</template>
