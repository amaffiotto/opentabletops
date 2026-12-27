<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from '../i18n';
import type { Card, Meld } from '../types/scala40';
import { canAttachCardToMeld, findReplaceableJokerId } from '../utils/meldPoints';
import PlayingCard from './PlayingCard.vue';
import UiIcon from './UiIcon.vue';

const SCROLL_STEP_PX = 240;
const SCROLL_EPSILON_PX = 4;

const props = withDefaults(
  defineProps<{
    melds: Meld[];
    canInteract: boolean;
    selectedCard: Card | null;
    focusCenter?: boolean;
  }>(),
  {
    focusCenter: false,
  },
);

const emit = defineEmits<{
  attachToMeld: [meldId: number];
  replaceJoker: [meldId: number, jokerId: number];
}>();

const { t } = useI18n();
const scrollEl = ref<HTMLElement | null>(null);
const rowEl = ref<HTMLElement | null>(null);
const centerEl = ref<HTMLElement | null>(null);
const canScrollLeft = ref(false);
const canScrollRight = ref(false);
let resizeObserver: ResizeObserver | null = null;

const meldStates = computed(() =>
  props.melds.map((meld) => {
    if (!props.canInteract || !props.selectedCard) {
      return { meld, canAttach: false, replaceableJokerId: null as number | null };
    }
    const replaceableJokerId = findReplaceableJokerId(meld, props.selectedCard);
    const canAttach = canAttachCardToMeld(meld, props.selectedCard);
    return { meld, canAttach, replaceableJokerId };
  }),
);

const leftMeldStates = computed(() => meldStates.value.filter((_, idx) => idx % 2 === 0));
const rightMeldStates = computed(() => meldStates.value.filter((_, idx) => idx % 2 === 1));

const hasAttachTarget = computed(() => meldStates.value.some((entry) => entry.canAttach));
const hasJokerTarget = computed(() =>
  meldStates.value.some((entry) => entry.replaceableJokerId !== null),
);
const isFilteringTargets = computed(
  () => props.canInteract && props.selectedCard !== null && (hasAttachTarget.value || hasJokerTarget.value),
);

/** Computes tight responsive vertical overlap so even long runs fit without vertical scrolling. */
function cardOverlapClass(count: number): string {
  if (count <= 4) {
    return '-mt-[39px] sm:-mt-[44px]';
  }
  if (count <= 6) {
    return '-mt-[43px] sm:-mt-[49px]';
  }
  if (count <= 9) {
    return '-mt-[46px] sm:-mt-[53px]';
  }
  return '-mt-[49px] sm:-mt-[56px]';
}

/** Updates visibility of the left/right scroll arrow buttons from container metrics. */
function updateScrollState(): void {
  const el = scrollEl.value;
  if (!el) {
    canScrollLeft.value = false;
    canScrollRight.value = false;
    return;
  }
  canScrollLeft.value = el.scrollLeft > SCROLL_EPSILON_PX;
  canScrollRight.value = el.scrollLeft + el.clientWidth < el.scrollWidth - SCROLL_EPSILON_PX;
}

/** Scrolls the center deck island into view if horizontal overflow pushed it off-screen. */
function ensureCenterVisible(smooth: boolean): void {
  const el = scrollEl.value;
  const center = centerEl.value;
  if (!el || !center) {
    return;
  }
  const elRect = el.getBoundingClientRect();
  const centerRect = center.getBoundingClientRect();
  const isVisible =
    centerRect.left >= elRect.left + SCROLL_EPSILON_PX &&
    centerRect.right <= elRect.right - SCROLL_EPSILON_PX;
  if (isVisible) {
    return;
  }
  const delta = centerRect.left + centerRect.width / 2 - (elRect.left + elRect.width / 2);
  el.scrollBy({ left: delta, behavior: smooth ? 'smooth' : 'auto' });
}

/** Smoothly scrolls the entire table surface left or right by one step. */
function scrollByStep(direction: -1 | 1): void {
  const el = scrollEl.value;
  if (!el) {
    return;
  }
  el.scrollBy({ left: direction * SCROLL_STEP_PX, behavior: 'smooth' });
}

/** Translates vertical mouse-wheel scrolling into horizontal scrolling across the table. */
function handleWheelScroll(event: WheelEvent): void {
  const el = scrollEl.value;
  if (!el || (!canScrollLeft.value && !canScrollRight.value)) {
    return;
  }
  if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) {
    return;
  }
  event.preventDefault();
  el.scrollLeft += event.deltaY;
}

/** Routes clicking a highlighted meld to Joker recovery or direct card attachment. */
function handleMeldAction(meld: Meld, canAttach: boolean, replaceableJokerId: number | null): void {
  if (!props.canInteract || !props.selectedCard) {
    return;
  }
  if (replaceableJokerId !== null) {
    emit('replaceJoker', meld.id, replaceableJokerId);
    return;
  }
  if (canAttach) {
    emit('attachToMeld', meld.id);
  }
}

watch(
  () => props.melds.length,
  async (len) => {
    await nextTick();
    if (len === 0 && scrollEl.value) {
      scrollEl.value.scrollLeft = 0;
    }
    updateScrollState();
  },
);

watch(
  () => props.melds,
  async () => {
    await nextTick();
    updateScrollState();
  },
  { deep: true },
);

watch(
  () => props.focusCenter,
  async (shouldFocus) => {
    if (shouldFocus) {
      await nextTick();
      ensureCenterVisible(true);
    }
  },
);

onMounted(() => {
  updateScrollState();
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      updateScrollState();
    });
    if (scrollEl.value) {
      resizeObserver.observe(scrollEl.value);
    }
    if (rowEl.value) {
      resizeObserver.observe(rowEl.value);
    }
  }
});

onBeforeUnmount(() => {
  if (resizeObserver) {
    resizeObserver.disconnect();
    resizeObserver = null;
  }
});
</script>

<template>
  <div class="relative w-full flex-1 min-h-0 flex items-center">
    <p
      v-if="hasAttachTarget || hasJokerTarget"
      class="pointer-events-none absolute top-1.5 left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded-full bg-[#15241b]/95 border border-[#81b64c]/60 text-[11px] sm:text-xs font-bold text-[#d7f0ba] text-center shadow whitespace-nowrap"
    >
      {{ hasAttachTarget ? t.game.attachHint : t.game.swapJokerHint }}
    </p>

    <div
      v-if="canScrollLeft"
      class="pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-[#1b3124] to-transparent z-20 rounded-l-xl"
      aria-hidden="true"
    />
    <button
      v-if="canScrollLeft"
      type="button"
      :aria-label="t.game.scrollMeldsLeft"
      class="absolute left-1.5 top-1/2 -translate-y-1/2 z-30 w-8 h-8 rounded-full bg-[#1a1917]/90 hover:bg-[#2a2825] border border-white/20 text-white shadow-lg flex items-center justify-center cursor-pointer transition-colors"
      @click="scrollByStep(-1)"
    >
      <UiIcon name="chevron-left" :size="18" />
    </button>

    <div
      ref="scrollEl"
      class="w-full h-full overflow-x-auto overflow-y-hidden no-scrollbar overscroll-x-contain flex items-center"
      @scroll="updateScrollState"
      @wheel="handleWheelScroll"
    >
      <div
        ref="rowEl"
        class="w-max min-w-full h-full grid grid-cols-[minmax(max-content,1fr)_auto_minmax(max-content,1fr)] items-center gap-3 sm:gap-5 px-3 py-2 sm:px-5 sm:py-3"
      >
        <div
          v-for="(wing, wingIdx) in [leftMeldStates, null, rightMeldStates]"
          :key="wingIdx"
          :ref="(el) => { if (wingIdx === 1) centerEl = el as HTMLElement | null; }"
          :class="
            wing === null
              ? 'shrink-0 flex items-center justify-center'
              : 'flex flex-nowrap items-center justify-center gap-2 sm:gap-3 h-full'
          "
        >
          <slot v-if="wing === null" />
          <template v-else>
            <div
              v-for="{ meld, canAttach, replaceableJokerId } in wing"
              :key="meld.id"
              :role="canAttach || replaceableJokerId !== null ? 'button' : undefined"
              :tabindex="canAttach || replaceableJokerId !== null ? 0 : undefined"
              :class="[
                'relative shrink-0 rounded-lg p-1 pt-1.5 sm:p-1.5 transition-all duration-150',
                replaceableJokerId !== null
                  ? 'ring-2 ring-[#e5a93c] bg-[#e5a93c]/18 hover:bg-[#e5a93c]/28 scale-[1.03] cursor-pointer z-20'
                  : canAttach
                    ? 'ring-2 ring-[#81b64c] bg-[#81b64c]/18 hover:bg-[#81b64c]/28 scale-[1.03] cursor-pointer z-20'
                    : isFilteringTargets
                      ? 'bg-black/15 opacity-45'
                      : 'bg-black/15',
              ]"
              @click="handleMeldAction(meld, canAttach, replaceableJokerId)"
              @keydown.enter.prevent="handleMeldAction(meld, canAttach, replaceableJokerId)"
              @keydown.space.prevent="handleMeldAction(meld, canAttach, replaceableJokerId)"
            >
              <span
                v-if="replaceableJokerId !== null"
                class="pointer-events-none absolute -top-3 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-[#f0b429] text-[#241905] text-[10px] font-extrabold leading-tight shadow whitespace-nowrap z-30"
              >
                {{ t.game.swapJokerBadge }}
              </span>
              <span
                v-else-if="canAttach"
                class="pointer-events-none absolute -top-3 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-[#81b64c] text-[#11200a] text-[10px] font-extrabold leading-tight shadow whitespace-nowrap z-30"
              >
                {{ t.game.attachBadge }}
              </span>

              <div class="flex flex-col items-center pointer-events-none">
                <PlayingCard
                  v-for="(card, cardIdx) in meld.cards"
                  :key="card.id"
                  :card="card"
                  compact
                  :highlighted="replaceableJokerId !== null && card.id === replaceableJokerId"
                  :class="cardIdx > 0 ? cardOverlapClass(meld.cards.length) : ''"
                />
              </div>
            </div>
          </template>
        </div>
      </div>
    </div>

    <div
      v-if="canScrollRight"
      class="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-[#1b3124] to-transparent z-20 rounded-r-xl"
      aria-hidden="true"
    />
    <button
      v-if="canScrollRight"
      type="button"
      :aria-label="t.game.scrollMeldsRight"
      class="absolute right-1.5 top-1/2 -translate-y-1/2 z-30 w-8 h-8 rounded-full bg-[#1a1917]/90 hover:bg-[#2a2825] border border-white/20 text-white shadow-lg flex items-center justify-center cursor-pointer transition-colors"
      @click="scrollByStep(1)"
    >
      <UiIcon name="chevron-right" :size="18" />
    </button>
  </div>
</template>
