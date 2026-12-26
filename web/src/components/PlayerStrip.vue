<script setup lang="ts">
import { computed } from 'vue';
import type { PublicPlayerState } from '../types/scala40';
import { resolveAvatarSrc } from '../utils/avatars';

const props = defineProps<{
  player: PublicPlayerState;
  isCurrentTurn: boolean;
  isViewing: boolean;
}>();

const avatarSrc = computed(() => resolveAvatarSrc(props.player.avatar));

const streakBadge = computed(() => {
  if (props.player.streak >= 2) {
    return `${props.player.streak} di fila`;
  }
  if (props.player.streak <= -2) {
    return `${Math.abs(props.player.streak)} perse`;
  }
  return null;
});
</script>

<template>
  <div
    :class="[
      'flex items-center justify-between gap-2.5 px-2.5 py-1.5 rounded-lg transition-colors',
      isCurrentTurn ? 'bg-[#262421] ring-1 ring-[#81b64c]/40' : 'bg-[#262421]/50',
    ]"
  >
    <div class="flex items-center gap-2 min-w-0">
      <img
        :src="avatarSrc"
        :alt="player.name"
        :class="[
          'w-8 h-8 sm:w-9 sm:h-9 rounded-md object-cover shrink-0 select-none bg-[#1f1d1b]',
          isCurrentTurn ? 'ring-2 ring-[#81b64c]' : 'ring-1 ring-white/10',
        ]"
      />

      <div class="flex flex-col min-w-0 leading-tight">
        <div class="flex items-center gap-1.5 min-w-0">
          <span class="text-xs sm:text-sm font-bold text-white truncate">{{ player.name }}</span>
          <span v-if="isViewing" class="text-[10px] sm:text-[11px] font-medium text-white/45 shrink-0">
            (tu)
          </span>
          <span
            v-if="player.has_opened"
            class="text-[10px] sm:text-[11px] font-semibold text-[#95c95e] shrink-0"
          >
            Aperto
          </span>
        </div>

        <div class="flex items-center gap-2 text-[10px] sm:text-xs text-white/50 tabular-nums">
          <span>{{ player.wins }}V {{ player.losses }}S</span>
          <span
            v-if="streakBadge"
            :class="[
              'font-semibold',
              player.streak >= 2 ? 'text-[#a9da78]' : 'text-red-300',
            ]"
          >
            {{ streakBadge }}
          </span>
        </div>
      </div>
    </div>

    <div
      :class="[
        'px-2 py-0.5 sm:px-2.5 sm:py-1 rounded text-xs sm:text-sm font-bold tabular-nums shrink-0',
        isCurrentTurn ? 'bg-[#e8e6e1] text-[#262421]' : 'bg-[#1f1d1b] text-white/75',
      ]"
    >
      {{ player.hand_count }} {{ player.hand_count === 1 ? 'carta' : 'carte' }}
    </div>
  </div>
</template>
