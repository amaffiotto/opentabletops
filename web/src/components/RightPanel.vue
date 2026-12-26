<script setup lang="ts">
import { computed, ref } from 'vue';
import type { PlayerView } from '../types/scala40';

const props = defineProps<{
  view: PlayerView;
  mode: 'local' | 'online-game';
  isHost: boolean;
  roomCode: string | null;
  hasDirectP2p: boolean;
  autoFollowTurn: boolean;
  errorMessage: string | null;
}>();

const emit = defineEmits<{
  toggleAutoFollow: [];
  startNewRound: [];
  clearError: [];
}>();

const copied = ref(false);

const statusHeadline = computed(() => {
  if (props.view.winner_id) {
    const winner = props.view.players.find((p) => p.id === props.view.winner_id);
    return `Ha vinto ${winner?.name ?? props.view.winner_id}`;
  }
  const active = props.view.players.find((p) => p.id === props.view.current_turn_player_id);
  const action = props.view.phase === 'draw' ? 'pesca una carta' : 'cala o scarta';
  return `${active?.name ?? ''} ${action}`;
});

/** Copies the active online room link so players can quickly rejoin or invite others. */
async function copyRoomLink(): Promise<void> {
  if (!props.roomCode) {
    return;
  }
  try {
    await navigator.clipboard.writeText(`${window.location.origin}/?room=${props.roomCode}`);
    copied.value = true;
    setTimeout(() => {
      copied.value = false;
    }, 2000);
  } catch {
    copied.value = false;
  }
}
</script>

<template>
  <aside class="w-full lg:w-[300px] shrink-0 bg-[#262421] border-t lg:border-t-0 lg:border-l border-[#3a3733] flex flex-col">
    <div class="px-4 py-3.5 border-b border-[#3a3733]">
      <p class="text-xs font-semibold text-white/50 tabular-nums">
        Partita {{ view.round_number }}
      </p>
      <p class="text-sm font-bold text-white truncate mt-0.5">
        {{ statusHeadline }}
      </p>
    </div>

    <div
      v-if="errorMessage"
      class="mx-3 mt-3 text-xs bg-red-900/40 border border-red-400/40 text-red-100 rounded-md px-3 py-2 flex items-start justify-between gap-2"
    >
      <span>{{ errorMessage }}</span>
      <button
        type="button"
        class="font-bold text-red-200 hover:text-white cursor-pointer shrink-0"
        @click="emit('clearError')"
      >
        ×
      </button>
    </div>

    <div v-if="view.phase === 'game_over'" class="p-4 border-b border-[#3a3733]">
      <button
        v-if="mode === 'local' || isHost"
        type="button"
        class="btn-play w-full py-3 rounded-lg text-sm font-extrabold cursor-pointer"
        @click="emit('startNewRound')"
      >
        Nuova partita
      </button>
      <p v-else class="text-xs text-center text-white/65 py-1">
        In attesa che l’host avvii la nuova partita…
      </p>
    </div>

    <div class="flex-1 flex flex-col min-h-[180px] overflow-hidden">
      <div class="px-4 py-2 text-xs font-semibold text-white/50 border-b border-[#3a3733]">
        Mosse
      </div>
      <ol class="flex-1 overflow-y-auto text-xs divide-y divide-white/[0.03] max-h-60 lg:max-h-none">
        <li
          v-for="(event, idx) in view.recent_events"
          :key="idx"
          :class="[
            'px-4 py-2 flex items-baseline gap-3',
            idx % 2 === 0 ? 'bg-[#262421]' : 'bg-[#2b2926]',
          ]"
        >
          <span class="text-white/35 tabular-nums w-5 shrink-0 text-right">
            {{ idx + 1 }}.
          </span>
          <span class="text-white/85 leading-snug">{{ event }}</span>
        </li>
      </ol>
    </div>

    <div
      v-if="mode === 'online-game' && roomCode"
      class="p-3 border-t border-[#3a3733] bg-[#21201d] flex items-center justify-between gap-2"
    >
      <div class="min-w-0 leading-tight">
        <p class="text-xs font-bold text-white tabular-nums">
          Stanza {{ roomCode }}
        </p>
        <p class="text-[11px] text-white/50">
          {{ hasDirectP2p ? 'Connessione diretta' : 'Connesso' }}
        </p>
      </div>
      <button
        type="button"
        class="btn-secondary px-2.5 py-1.5 rounded text-xs font-semibold cursor-pointer shrink-0"
        @click="copyRoomLink"
      >
        {{ copied ? 'Copiato' : 'Copia link' }}
      </button>
    </div>

    <div
      v-else
      class="p-3 border-t border-[#3a3733] bg-[#21201d] flex items-center justify-between gap-2"
    >
      <span class="text-xs text-white/55">Cambio vista automatico</span>
      <button
        type="button"
        :class="[
          'px-2.5 py-1 rounded text-xs font-semibold transition-colors cursor-pointer',
          autoFollowTurn
            ? 'bg-[#81b64c]/25 text-[#a9da78]'
            : 'bg-[#34322e] text-white/60 hover:text-white',
        ]"
        @click="emit('toggleAutoFollow')"
      >
        {{ autoFollowTurn ? 'Attivo' : 'Manuale' }}
      </button>
    </div>
  </aside>
</template>
