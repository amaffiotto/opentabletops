<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from '../i18n';
import type { Card, Meld } from '../types/scala40';
import { canAttachCardToMeld, findReplaceableJokerId } from '../utils/meldPoints';
import PlayingCard from './PlayingCard.vue';

const props = defineProps<{
  melds: Meld[];
  canInteract: boolean;
  selectedCard: Card | null;
}>();

const emit = defineEmits<{
  attachToMeld: [meldId: number];
  replaceJoker: [meldId: number, jokerId: number];
}>();

const { t } = useI18n();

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

const hasAttachTarget = computed(() => meldStates.value.some((entry) => entry.canAttach));
const hasJokerTarget = computed(() =>
  meldStates.value.some((entry) => entry.replaceableJokerId !== null),
);
const isFilteringTargets = computed(
  () => props.canInteract && props.selectedCard !== null && (hasAttachTarget.value || hasJokerTarget.value),
);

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
</script>

<template>
  <div class="melds-scroll w-full flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col items-center px-1 sm:px-2">
    <p
      v-if="hasAttachTarget || hasJokerTarget"
      class="sticky top-0 z-30 shrink-0 mt-1 mb-1 px-3 py-1 rounded-full bg-[#15241b]/95 border border-[#81b64c]/60 text-[11px] sm:text-xs font-bold text-[#d7f0ba] text-center shadow"
    >
      {{ hasAttachTarget ? t.game.attachHint : t.game.swapJokerHint }}
    </p>

    <div
      v-if="meldStates.length > 0"
      class="my-auto w-full flex flex-wrap gap-x-2.5 gap-y-3.5 sm:gap-x-4 sm:gap-y-4 justify-center items-start px-1 pt-3.5 pb-2"
    >
      <div
        v-for="{ meld, canAttach, replaceableJokerId } in meldStates"
        :key="meld.id"
        :role="canAttach || replaceableJokerId !== null ? 'button' : undefined"
        :tabindex="canAttach || replaceableJokerId !== null ? 0 : undefined"
        :class="[
          'relative rounded-lg p-1 sm:p-1.5 transition-all duration-150',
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

        <div class="flex -space-x-2 sm:-space-x-2.5 pointer-events-none">
          <PlayingCard
            v-for="card in meld.cards"
            :key="card.id"
            :card="card"
            compact
            :highlighted="replaceableJokerId !== null && card.id === replaceableJokerId"
          />
        </div>
      </div>
    </div>
  </div>
</template>
