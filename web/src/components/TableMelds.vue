<script setup lang="ts">
import type { Card, Meld } from '../types/scala40';
import PlayingCard from './PlayingCard.vue';

const props = defineProps<{
  melds: Meld[];
  canInteract: boolean;
  hasSingleSelectedCard: boolean;
}>();

const emit = defineEmits<{
  attachToMeld: [meldId: number];
  replaceJoker: [meldId: number, jokerId: number];
}>();

/** Routes clicking a card in a table meld to Joker replacement or meld attachment. */
function handleMeldCardClick(meld: Meld, card: Card): void {
  if (!props.canInteract || !props.hasSingleSelectedCard) {
    return;
  }
  if (card.kind.type === 'joker') {
    emit('replaceJoker', meld.id, card.id);
    return;
  }
  emit('attachToMeld', meld.id);
}
</script>

<template>
  <div class="w-full flex-1 min-h-0 overflow-y-auto flex flex-col items-center justify-center py-1">
    <div
      v-if="melds.length > 0"
      class="flex flex-wrap gap-x-3 gap-y-2 sm:gap-x-5 sm:gap-y-3 justify-center items-start px-1 py-1"
    >
      <div
        v-for="meld in melds"
        :key="meld.id"
        :class="[
          'rounded-lg p-1 sm:p-1.5 transition-colors',
          canInteract && hasSingleSelectedCard
            ? 'bg-black/25 ring-1 ring-[#81b64c]/70 hover:bg-black/35'
            : 'bg-black/15',
        ]"
      >
        <div class="flex -space-x-2 sm:-space-x-2.5">
          <PlayingCard
            v-for="card in meld.cards"
            :key="card.id"
            :card="card"
            compact
            :clickable="canInteract && hasSingleSelectedCard"
            :highlighted="canInteract && hasSingleSelectedCard && card.kind.type === 'joker'"
            @click="handleMeldCardClick(meld, card)"
          />
        </div>
      </div>
    </div>
  </div>
</template>
