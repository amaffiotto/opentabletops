<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { Card } from '../types/scala40';
import { formatCardShort, sortHand, type HandSortMode } from '../utils/cards';
import PlayingCard from './PlayingCard.vue';

const props = defineProps<{
  hand: Card[];
  selectedIds: number[];
  stagedGroups: number[][];
  hasOpened: boolean;
  canPlay: boolean;
  mustUseJokerId: number | null;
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

watch(
  () => props.hand,
  (nextHand) => {
    syncCustomOrder(nextHand);
  },
  { immediate: true },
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

/** Reorders the manual hand sequence by suit or rank on demand. */
function applySort(mode: HandSortMode): void {
  customOrder.value = sortHand(props.hand, mode).map((card) => card.id);
}

/** Begins dragging a card to reposition it inside the hand. */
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
  draggingId.value = null;
  dragOverId.value = null;

  if (sourceId === null || sourceId === targetId) {
    return;
  }

  const nextOrder = customOrder.value.filter((id) => id !== sourceId);
  const targetIndex = nextOrder.indexOf(targetId);
  if (targetIndex === -1) {
    return;
  }
  nextOrder.splice(targetIndex, 0, sourceId);
  customOrder.value = nextOrder;
}

/** Clears drag state when a drag operation ends or is cancelled. */
function handleDragEnd(): void {
  draggingId.value = null;
  dragOverId.value = null;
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
  <section class="flex flex-col gap-2 pt-1">
    <div
      v-if="mustUseJokerId !== null"
      class="text-xs sm:text-sm bg-[#3a311f] border border-[#e5a93c]/50 text-[#f3d18c] rounded-md px-3 py-2"
    >
      Usa il Jolly raccolto dal tavolo in una combinazione o attaccalo prima di scartare.
    </div>

    <div
      v-if="stagedGroups.length > 0"
      class="flex flex-wrap items-center justify-between gap-2 bg-[#262421] rounded-md px-3 py-2 text-xs"
    >
      <div class="flex flex-wrap items-center gap-2">
        <span class="text-white/60 font-semibold">Gruppi per l'apertura:</span>
        <span
          v-for="(label, idx) in stagedGroupLabels"
          :key="idx"
          class="px-2 py-0.5 rounded bg-[#34322e] text-white font-semibold"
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

    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-1.5">
        <button
          type="button"
          class="btn-secondary px-2.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer"
          @click="applySort('suit')"
        >
          Ordina seme
        </button>
        <button
          type="button"
          class="btn-secondary px-2.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer"
          @click="applySort('rank')"
        >
          Ordina valore
        </button>
        <button
          v-if="selectedIds.length > 0"
          type="button"
          class="px-2 py-1.5 rounded-md text-xs font-medium text-white/65 hover:text-white cursor-pointer"
          @click="emit('clearSelection')"
        >
          Deseleziona ({{ selectedIds.length }})
        </button>
      </div>

      <div class="flex items-center gap-2">
        <button
          v-if="!hasOpened && selectedIds.length >= 3 && canPlay"
          type="button"
          class="btn-secondary px-3 py-1.5 rounded-md text-xs sm:text-sm font-semibold cursor-pointer"
          @click="emit('stageGroup')"
        >
          Aggiungi gruppo
        </button>

        <button
          v-if="!hasOpened"
          type="button"
          :disabled="!canOpen"
          class="btn-play px-4 py-1.5 rounded-md text-xs sm:text-sm font-bold cursor-pointer"
          @click="emit('confirmOpen')"
        >
          Apri (40+)
        </button>

        <button
          v-else
          type="button"
          :disabled="!canPlayMeld"
          class="btn-play px-4 py-1.5 rounded-md text-xs sm:text-sm font-bold cursor-pointer"
          @click="emit('playMeld')"
        >
          Cala combinazione
        </button>

        <button
          type="button"
          :disabled="!canDiscard"
          class="btn-discard px-4 py-1.5 rounded-md text-xs sm:text-sm font-bold cursor-pointer"
          @click="emit('discardSelected')"
        >
          Scarta
        </button>
      </div>
    </div>

    <div
      ref="scrollContainer"
      class="hand-scroll w-full overflow-x-auto pt-5 pb-2.5"
      @wheel="handleWheelScroll"
    >
      <div class="flex items-end gap-1.5 w-max mx-auto px-2">
        <div
          v-for="card in visibleHand"
          :key="card.id"
          draggable="true"
          :class="[
            'relative rounded-[8px] transition-opacity duration-150',
            draggingId === card.id ? 'opacity-40' : 'opacity-100',
            dragOverId === card.id ? 'pl-2 border-l-3 border-[#81b64c]' : '',
          ]"
          @dragstart="handleDragStart(card.id, $event)"
          @dragover.prevent="handleDragOver(card.id)"
          @drop.prevent="handleDrop(card.id)"
          @dragend="handleDragEnd"
        >
          <PlayingCard
            :card="card"
            clickable
            :selected="selectedIds.includes(card.id)"
            :highlighted="mustUseJokerId === card.id"
            @click="handleCardClick"
          />
        </div>
      </div>
    </div>
  </section>
</template>
