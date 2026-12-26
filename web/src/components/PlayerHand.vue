<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import type { Card } from '../types/scala40';
import { formatCardShort, sortHand, type HandSortMode } from '../utils/cards';
import PlayingCard from './PlayingCard.vue';

const props = defineProps<{
  hand: Card[];
  roundNumber: number;
  selectedIds: number[];
  stagedGroups: number[][];
  hasOpened: boolean;
  canPlay: boolean;
  mustUseJokerId: number | null;
  newlyDrawnCardId: number | null;
  concealCardId: number | null;
}>();

const emit = defineEmits<{
  toggleCard: [cardId: number];
  clearSelection: [];
  stageGroup: [];
  clearStagedGroups: [];
  confirmOpen: [];
  playMeld: [];
  discardSelected: [];
}>();

const customOrder = ref<number[]>([]);
const draggingId = ref<number | null>(null);
const dragOverId = ref<number | null>(null);
const scrollContainer = ref<HTMLElement | null>(null);
let touchDragTimer: ReturnType<typeof setTimeout> | null = null;
let touchDraggingActive = false;

watch(
  () => props.roundNumber,
  () => {
    customOrder.value = sortHand(props.hand, 'suit').map((card) => card.id);
  },
);

watch(
  () => props.hand,
  (nextHand) => {
    syncCustomOrder(nextHand);
  },
  { immediate: true },
);

watch(
  () => props.concealCardId,
  (cardId) => {
    if (cardId !== null) {
      void scrollToHandEnd();
    }
  },
);

const stagedIdSet = computed(() => new Set(props.stagedGroups.flat()));

const visibleHand = computed(() => {
  const byId = new Map(props.hand.map((card) => [card.id, card]));
  const ordered: Card[] = [];

  for (const id of customOrder.value) {
    if (stagedIdSet.value.has(id)) {
      continue;
    }
    const card = byId.get(id);
    if (card) {
      ordered.push(card);
    }
  }
  return ordered;
});

const stagedGroupLabels = computed(() => {
  const byId = new Map(props.hand.map((card) => [card.id, card]));
  return props.stagedGroups.map((group) =>
    group
      .map((id) => byId.get(id))
      .filter((card): card is Card => card !== undefined)
      .map(formatCardShort)
      .join(' '),
  );
});

const singleSelectedId = computed(() =>
  props.selectedIds.length === 1 ? (props.selectedIds[0] ?? null) : null,
);

const canMoveLeft = computed(() => {
  if (singleSelectedId.value === null) {
    return false;
  }
  return visibleHand.value.findIndex((c) => c.id === singleSelectedId.value) > 0;
});

const canMoveRight = computed(() => {
  if (singleSelectedId.value === null) {
    return false;
  }
  const idx = visibleHand.value.findIndex((c) => c.id === singleSelectedId.value);
  return idx !== -1 && idx < visibleHand.value.length - 1;
});

const canOpen = computed(
  () =>
    props.canPlay &&
    !props.hasOpened &&
    (props.stagedGroups.length > 0 || props.selectedIds.length >= 3),
);

const canPlayMeld = computed(
  () => props.canPlay && props.hasOpened && props.selectedIds.length >= 3,
);

const canDiscard = computed(
  () =>
    props.canPlay &&
    props.selectedIds.length === 1 &&
    props.stagedGroups.length === 0 &&
    props.mustUseJokerId === null,
);

/** Preserves manual card ordering while removing spent cards and appending newly drawn ones. */
function syncCustomOrder(nextHand: Card[]): void {
  const nextIds = new Set(nextHand.map((card) => card.id));
  const retained = customOrder.value.filter((id) => nextIds.has(id));
  const retainedSet = new Set(retained);
  const added = nextHand.filter((card) => !retainedSet.has(card.id)).map((card) => card.id);

  if (retained.length === 0) {
    customOrder.value = sortHand(nextHand, 'suit').map((card) => card.id);
    return;
  }
  customOrder.value = [...retained, ...added];
}

/** Smoothly scrolls the hand strip to reveal a newly drawn card arriving at the end. */
async function scrollToHandEnd(): Promise<void> {
  await nextTick();
  const container = scrollContainer.value;
  if (container && container.scrollWidth > container.clientWidth) {
    container.scrollTo({ left: container.scrollWidth, behavior: 'smooth' });
  }
}

/** Reorders the manual hand sequence by suit or rank on demand. */
function applySort(mode: HandSortMode): void {
  customOrder.value = sortHand(props.hand, mode).map((card) => card.id);
}

/** Moves the single selected card one slot left or right for effortless mobile reordering. */
function nudgeSelected(direction: -1 | 1): void {
  const cardId = singleSelectedId.value;
  if (cardId === null) {
    return;
  }
  const list = visibleHand.value.map((card) => card.id);
  const idx = list.indexOf(cardId);
  const targetIdx = idx + direction;
  if (idx === -1 || targetIdx < 0 || targetIdx >= list.length) {
    return;
  }
  const targetId = list[targetIdx];
  if (targetId === undefined) {
    return;
  }
  moveCardBeforeOrAfter(cardId, targetId, direction > 0);
}

/** Repositions `sourceId` relative to `targetId` inside `customOrder`. */
function moveCardBeforeOrAfter(sourceId: number, targetId: number, insertAfter: boolean): void {
  const nextOrder = customOrder.value.filter((id) => id !== sourceId);
  const targetIndex = nextOrder.indexOf(targetId);
  if (targetIndex === -1) {
    return;
  }
  nextOrder.splice(insertAfter ? targetIndex + 1 : targetIndex, 0, sourceId);
  customOrder.value = nextOrder;
}

/** Begins desktop drag-and-drop reordering for a card in hand. */
function handleDragStart(cardId: number, event: DragEvent): void {
  draggingId.value = cardId;
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(cardId));
  }
}

/** Highlights the target slot while dragging another card over it. */
function handleDragOver(targetId: number): void {
  if (draggingId.value !== null && draggingId.value !== targetId) {
    dragOverId.value = targetId;
  }
}

/** Moves the dragged card to the drop target's index in `customOrder`. */
function handleDrop(targetId: number): void {
  const sourceId = draggingId.value;
  handleDragEnd();
  if (sourceId === null || sourceId === targetId) {
    return;
  }
  moveCardBeforeOrAfter(sourceId, targetId, false);
}

/** Clears desktop and touch drag states safely. */
function handleDragEnd(): void {
  draggingId.value = null;
  dragOverId.value = null;
  touchDraggingActive = false;
  if (touchDragTimer) {
    clearTimeout(touchDragTimer);
    touchDragTimer = null;
  }
}

/** Starts a long-press timer to enable touch reordering without blocking horizontal swipe scroll. */
function handleTouchStart(cardId: number): void {
  if (touchDragTimer) {
    clearTimeout(touchDragTimer);
  }
  touchDraggingActive = false;
  touchDragTimer = setTimeout(() => {
    touchDraggingActive = true;
    draggingId.value = cardId;
  }, 220);
}

/** Tracks touch drag targets via elementFromPoint once long-press drag mode activates. */
function handleTouchMove(event: TouchEvent): void {
  if (!touchDraggingActive) {
    if (touchDragTimer) {
      clearTimeout(touchDragTimer);
      touchDragTimer = null;
    }
    return;
  }
  const touch = event.touches[0];
  if (!touch) {
    return;
  }
  event.preventDefault();
  const hit = document.elementFromPoint(touch.clientX, touch.clientY)?.closest('[data-card-id]');
  const rawId = hit?.getAttribute('data-card-id');
  const parsed = rawId ? Number(rawId) : NaN;
  if (!Number.isNaN(parsed) && parsed !== draggingId.value) {
    dragOverId.value = parsed;
  }
}

/** Commits a touch-dragged card move on release. */
function handleTouchEnd(): void {
  const sourceId = draggingId.value;
  const targetId = dragOverId.value;
  const wasDragging = touchDraggingActive;
  handleDragEnd();

  if (wasDragging && sourceId !== null && targetId !== null && sourceId !== targetId) {
    moveCardBeforeOrAfter(sourceId, targetId, false);
  }
}

/** Translates vertical mouse wheel ticks into smooth horizontal scrolling on the hand strip. */
function handleWheelScroll(event: WheelEvent): void {
  const container = scrollContainer.value;
  if (!container || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) {
    return;
  }
  if (container.scrollWidth > container.clientWidth) {
    event.preventDefault();
    container.scrollLeft += event.deltaY;
  }
}

/** Toggles selection for a card clicked in the hand. */
function handleCardClick(card: Card): void {
  emit('toggleCard', card.id);
}
</script>

<template>
  <section class="flex flex-col gap-1.5 pt-0.5 shrink-0">
    <div
      v-if="mustUseJokerId !== null"
      class="text-[11px] sm:text-xs bg-[#3a311f] border border-[#e5a93c]/50 text-[#f3d18c] rounded-md px-2.5 py-1.5"
    >
      Usa il Jolly raccolto dal tavolo in una combinazione o attaccalo prima di scartare.
    </div>

    <div
      v-if="stagedGroups.length > 0"
      class="flex flex-wrap items-center justify-between gap-1.5 bg-[#262421] rounded-md px-2.5 py-1.5 text-[11px] sm:text-xs"
    >
      <div class="flex flex-wrap items-center gap-1.5">
        <span class="text-white/60 font-semibold">Apertura:</span>
        <span
          v-for="(label, idx) in stagedGroupLabels"
          :key="idx"
          class="px-1.5 py-0.5 rounded bg-[#34322e] text-white font-semibold"
        >
          {{ label }}
        </span>
      </div>
      <button
        type="button"
        class="text-red-300 hover:text-red-200 font-semibold cursor-pointer"
        @click="emit('clearStagedGroups')"
      >
        Annulla
      </button>
    </div>

    <div class="flex items-center justify-between gap-1.5 overflow-x-auto no-scrollbar py-0.5">
      <div class="flex items-center gap-1 shrink-0">
        <button
          type="button"
          class="btn-secondary px-2 py-1.5 rounded-md text-[11px] sm:text-xs font-semibold cursor-pointer whitespace-nowrap"
          @click="applySort('suit')"
        >
          Seme
        </button>
        <button
          type="button"
          class="btn-secondary px-2 py-1.5 rounded-md text-[11px] sm:text-xs font-semibold cursor-pointer whitespace-nowrap"
          @click="applySort('rank')"
        >
          Valore
        </button>

        <template v-if="singleSelectedId !== null">
          <button
            type="button"
            :disabled="!canMoveLeft"
            aria-label="Sposta carta a sinistra"
            class="btn-secondary px-2 py-1.5 rounded-md text-[11px] sm:text-xs font-bold cursor-pointer"
            @click="nudgeSelected(-1)"
          >
            ←
          </button>
          <button
            type="button"
            :disabled="!canMoveRight"
            aria-label="Sposta carta a destra"
            class="btn-secondary px-2 py-1.5 rounded-md text-[11px] sm:text-xs font-bold cursor-pointer"
            @click="nudgeSelected(1)"
          >
            →
          </button>
        </template>

        <button
          v-if="selectedIds.length > 0"
          type="button"
          class="px-1.5 py-1 rounded-md text-[11px] font-medium text-white/60 hover:text-white cursor-pointer whitespace-nowrap"
          @click="emit('clearSelection')"
        >
          × ({{ selectedIds.length }})
        </button>
      </div>

      <div class="flex items-center gap-1.5 shrink-0">
        <button
          v-if="!hasOpened && selectedIds.length >= 3 && canPlay"
          type="button"
          class="btn-secondary px-2.5 py-1.5 rounded-md text-[11px] sm:text-xs font-semibold cursor-pointer whitespace-nowrap"
          @click="emit('stageGroup')"
        >
          + Gruppo
        </button>

        <button
          v-if="!hasOpened"
          type="button"
          :disabled="!canOpen"
          class="btn-play px-3 py-1.5 rounded-md text-xs sm:text-sm font-bold cursor-pointer whitespace-nowrap"
          @click="emit('confirmOpen')"
        >
          Apri 40+
        </button>

        <button
          v-else
          type="button"
          :disabled="!canPlayMeld"
          class="btn-play px-3 py-1.5 rounded-md text-xs sm:text-sm font-bold cursor-pointer whitespace-nowrap"
          @click="emit('playMeld')"
        >
          Cala
        </button>

        <button
          type="button"
          :disabled="!canDiscard"
          class="btn-discard px-3 py-1.5 rounded-md text-xs sm:text-sm font-bold cursor-pointer whitespace-nowrap"
          @click="emit('discardSelected')"
        >
          Scarta
        </button>
      </div>
    </div>

    <div
      ref="scrollContainer"
      class="hand-scroll w-full overflow-x-auto pt-4 pb-1.5"
      @wheel="handleWheelScroll"
    >
      <div class="flex items-end gap-1 sm:gap-1.5 w-max mx-auto px-1.5">
        <div
          v-for="card in visibleHand"
          :key="card.id"
          :data-card-id="card.id"
          draggable="true"
          :class="[
            'relative rounded-[8px] transition-all duration-300',
            concealCardId === card.id ? 'opacity-0 scale-90' : 'opacity-100 scale-100',
            draggingId === card.id ? 'opacity-45' : '',
            dragOverId === card.id ? 'pl-2 border-l-3 border-[#81b64c]' : '',
          ]"
          @dragstart="handleDragStart(card.id, $event)"
          @dragover.prevent="handleDragOver(card.id)"
          @drop.prevent="handleDrop(card.id)"
          @dragend="handleDragEnd"
          @touchstart.passive="handleTouchStart(card.id)"
          @touchmove="handleTouchMove"
          @touchend="handleTouchEnd"
          @touchcancel="handleDragEnd"
        >
          <span
            v-if="newlyDrawnCardId === card.id && concealCardId !== card.id"
            class="pointer-events-none absolute -top-3.5 left-1/2 -translate-x-1/2 px-1.5 py-0 rounded-full bg-[#63c795] text-[#11241a] text-[9px] font-extrabold leading-tight shadow z-30 whitespace-nowrap"
          >
            Nuova
          </span>
          <PlayingCard
            :card="card"
            clickable
            :selected="selectedIds.includes(card.id)"
            :highlighted="mustUseJokerId === card.id"
            :newly-drawn="newlyDrawnCardId === card.id && concealCardId !== card.id"
            @click="handleCardClick"
          />
        </div>
      </div>
    </div>
  </section>
</template>
