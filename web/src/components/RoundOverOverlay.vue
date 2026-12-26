<script setup lang="ts">
import { computed } from 'vue';
import type { PublicPlayerState } from '../types/scala40';
import { resolveAvatarSrc } from '../utils/avatars';

const props = defineProps<{
  players: PublicPlayerState[];
  winnerId: string | null;
  forfeitedPlayerId: string | null;
  myPeerId: string;
}>();

const emit = defineEmits<{
  playAgain: [];
  goHome: [];
}>();

const didIWin = computed(() => props.winnerId === props.myPeerId);

const winnerName = computed(
  () => props.players.find((p) => p.id === props.winnerId)?.name ?? 'Giocatore',
);

const forfeiterName = computed(
  () => props.players.find((p) => p.id === props.forfeitedPlayerId)?.name ?? null,
);

const headline = computed(() =>
  didIWin.value ? 'Hai vinto la mano!' : `Ha vinto ${winnerName.value}`,
);

const sortedPlayers = computed(() =>
  [...props.players].sort((a, b) => b.wins - a.wins || a.losses - b.losses),
);

/** Formats a player's consecutive session streak into a concise Italian label. */
function formatStreakLabel(streak: number): string {
  if (streak >= 2) {
    return `${streak} vittorie di fila`;
  }
  if (streak === 1) {
    return '1 vittoria di fila';
  }
  if (streak <= -2) {
    return `${Math.abs(streak)} sconfitte di fila`;
  }
  if (streak === -1) {
    return '1 sconfitta';
  }
  return '—';
}
</script>

<template>
  <div class="absolute inset-0 z-40 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4 rounded-xl">
    <div class="w-full max-w-sm bg-[#262421] border border-[#3d3a36] rounded-2xl p-5 sm:p-6 shadow-2xl">
      <div class="text-center mb-4">
        <h2 class="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
          {{ headline }}
        </h2>
        <p v-if="forfeiterName" class="text-xs text-white/60 mt-1">
          {{ forfeiterName }} ha abbandonato la mano.
        </p>
      </div>

      <ul class="space-y-2 mb-5">
        <li
          v-for="player in sortedPlayers"
          :key="player.id"
          :class="[
            'flex items-center justify-between gap-2 px-3 py-2 rounded-xl border',
            player.id === winnerId
              ? 'bg-[#2a3822] border-[#81b64c]/70'
              : 'bg-[#2e2c29] border-white/[0.06]',
          ]"
        >
          <div class="flex items-center gap-2.5 min-w-0">
            <img
              :src="resolveAvatarSrc(player.avatar)"
              :alt="player.name"
              class="w-9 h-9 rounded-md object-cover shrink-0 bg-[#1f1d1b] ring-1 ring-white/10"
            />
            <div class="min-w-0 leading-tight">
              <p class="text-sm font-bold text-white truncate">
                {{ player.name }}
                <span v-if="player.id === myPeerId" class="text-[11px] font-medium text-white/50">
                  (tu)
                </span>
              </p>
              <p
                :class="[
                  'text-[11px] font-semibold mt-0.5 tabular-nums',
                  player.streak >= 2
                    ? 'text-[#a9da78]'
                    : player.streak <= -2
                      ? 'text-red-300'
                      : 'text-white/55',
                ]"
              >
                {{ formatStreakLabel(player.streak) }}
              </p>
            </div>
          </div>

          <div class="text-right tabular-nums shrink-0 leading-tight">
            <p class="text-xs font-extrabold text-white">
              {{ player.wins }}V - {{ player.losses }}S
            </p>
          </div>
        </li>
      </ul>

      <div class="flex flex-col gap-2">
        <button
          type="button"
          class="btn-play w-full py-3 rounded-lg text-base font-extrabold cursor-pointer"
          @click="emit('playAgain')"
        >
          Gioca ancora
        </button>
        <button
          type="button"
          class="w-full py-1.5 text-xs font-medium text-white/60 hover:text-white cursor-pointer"
          @click="emit('goHome')"
        >
          Torna alla home
        </button>
      </div>
    </div>
  </div>
</template>
