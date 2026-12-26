<script setup lang="ts">
import { computed } from 'vue';
import type { PublicPlayerState } from '../types/scala40';
import { resolveAvatarSrc } from '../utils/avatars';

const props = withDefaults(
  defineProps<{
    player: PublicPlayerState;
    isCurrentTurn: boolean;
    isViewing: boolean;
    clickable?: boolean;
  }>(),
  {
    clickable: false,
  },
);

const emit = defineEmits<{
  select: [playerId: string];
}>();

const avatarSrc = computed(() => resolveAvatarSrc(props.player.avatar));

/** Emits player selection when the strip is interactive. */
function handleClick(): void {
  if (props.clickable) {
    emit('select', props.player.id);
  }
}
</script>

<template>
  <button
    type="button"
    :disabled="!clickable"
    :class="[
      'flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-md transition-colors text-left',
      isCurrentTurn ? 'bg-[#262421]' : 'bg-transparent',
      clickable ? 'cursor-pointer hover:bg-[#262421]/80' : 'cursor-default',
    ]"
    @click="handleClick"
  >
    <div class="flex items-center gap-2.5 min-w-0">
      <img
        :src="avatarSrc"
        :alt="player.name"
        :class="[
          'w-9 h-9 rounded-md object-cover shrink-0 select-none bg-[#262421]',
          isCurrentTurn ? 'ring-2 ring-[#81b64c]' : 'ring-1 ring-white/10',
        ]"
      />

      <div class="flex flex-col min-w-0 leading-tight">
        <div class="flex items-center gap-2">
          <span class="text-sm font-bold text-white truncate">{{ player.name }}</span>
          <span
            v-if="player.has_opened"
            class="text-[11px] font-semibold text-[#95c95e]"
          >
            Aperto
          </span>
        </div>
        <span class="text-xs text-white/50 tabular-nums">
          {{ player.wins === 1 ? '1 vittoria' : `${player.wins} vittorie` }}
          <template v-if="isViewing"> (tu)</template>
        </span>
      </div>
    </div>

    <div
      :class="[
        'px-2.5 py-1 rounded text-sm font-bold tabular-nums shrink-0',
        isCurrentTurn
          ? 'bg-[#e8e6e1] text-[#262421]'
          : 'bg-[#262421] text-white/75',
      ]"
    >
      {{ player.hand_count }} {{ player.hand_count === 1 ? 'carta' : 'carte' }}
    </div>
  </button>
</template>
