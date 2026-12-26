<script setup lang="ts">
import { ref } from 'vue';
import SuitIcon from './SuitIcon.vue';

const props = defineProps<{
  inRoomOrGame: boolean;
  roomCode: string | null;
  hasDirectP2p: boolean;
  soundMuted: boolean;
}>();

const emit = defineEmits<{
  requestHome: [];
  openRules: [];
  toggleMute: [];
}>();

const copied = ref(false);

/** Copies the active invite link for quick sharing or rejoining. */
async function copyRoomLink(): Promise<void> {
  if (!props.roomCode) {
    return;
  }
  try {
    await navigator.clipboard.writeText(`${window.location.origin}/?room=${props.roomCode}`);
    copied.value = true;
    setTimeout(() => {
      copied.value = false;
    }, 1800);
  } catch {
    copied.value = false;
  }
}
</script>

<template>
  <nav
    class="bg-[#262421] border-b lg:border-b-0 lg:border-r border-[#3a3733] h-11 lg:h-auto lg:w-[168px] shrink-0 flex lg:flex-col items-center lg:items-stretch justify-between px-2.5 lg:py-4 lg:px-2.5 gap-2"
  >
    <div class="flex lg:flex-col items-center lg:items-stretch gap-2 lg:gap-5 min-w-0">
      <button
        type="button"
        class="flex items-center gap-2 px-1 py-1 rounded text-left hover:bg-white/5 cursor-pointer shrink-0"
        @click="emit('requestHome')"
      >
        <span class="w-6 h-6 lg:w-7 lg:h-7 rounded-md bg-[#81b64c] text-white flex items-center justify-center shrink-0 shadow-sm">
          <SuitIcon suit="spades" :size="14" />
        </span>
        <span class="font-extrabold text-sm lg:text-[15px] tracking-tight text-white leading-tight truncate">
          opentabletop.gg
        </span>
      </button>

      <div class="hidden lg:flex flex-col gap-1">
        <div class="flex items-center justify-between px-2.5 py-2 rounded-md bg-[#302e2b] text-white text-sm font-semibold">
          <span>Scala 40</span>
          <span class="w-2 h-2 rounded-full bg-[#81b64c]" />
        </div>
        <div class="flex items-center justify-between px-2.5 py-2 rounded-md text-white/35 text-sm font-medium select-none">
          <span>Poker</span>
          <span class="text-[11px] text-white/30">Presto</span>
        </div>
        <div class="flex items-center justify-between px-2.5 py-2 rounded-md text-white/35 text-sm font-medium select-none">
          <span>Scopa</span>
          <span class="text-[11px] text-white/30">Presto</span>
        </div>
      </div>

      <div
        v-if="inRoomOrGame && roomCode"
        class="hidden lg:flex flex-col gap-1.5 p-2.5 rounded-lg bg-[#201e1c] border border-[#3a3733]"
      >
        <div class="flex items-center justify-between text-xs">
          <span class="text-white/55">Stanza</span>
          <span class="font-extrabold text-white tracking-wider tabular-nums">{{ roomCode }}</span>
        </div>
        <span class="text-[11px] text-white/50">
          {{ hasDirectP2p ? 'Connessione diretta' : 'Connesso' }}
        </span>
        <button
          type="button"
          class="btn-secondary mt-0.5 py-1.5 px-2 rounded text-xs font-semibold cursor-pointer"
          @click="copyRoomLink"
        >
          {{ copied ? 'Copiato' : 'Copia link' }}
        </button>
      </div>
    </div>

    <div class="flex lg:flex-col items-center lg:items-stretch gap-1 shrink-0">
      <button
        v-if="inRoomOrGame && roomCode"
        type="button"
        class="lg:hidden px-2 py-1 rounded bg-[#302e2b] border border-white/10 text-[11px] font-bold text-white tabular-nums cursor-pointer"
        @click="copyRoomLink"
      >
        {{ copied ? 'Copiato' : roomCode }}
      </button>

      <button
        type="button"
        :title="soundMuted ? 'Attiva suoni' : 'Disattiva suoni'"
        :aria-label="soundMuted ? 'Attiva suoni' : 'Disattiva suoni'"
        class="px-2 lg:px-2.5 py-1.5 rounded-md text-xs lg:text-sm font-medium text-white/75 hover:text-white hover:bg-white/5 flex items-center gap-2 cursor-pointer"
        @click="emit('toggleMute')"
      >
        <svg
          v-if="!soundMuted"
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
          <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
          <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
        </svg>
        <svg
          v-else
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
          <line x1="23" y1="9" x2="17" y2="15" />
          <line x1="17" y1="9" x2="23" y2="15" />
        </svg>
        <span class="hidden lg:inline">{{ soundMuted ? 'Audio spento' : 'Audio attivo' }}</span>
      </button>

      <button
        type="button"
        class="px-2 lg:px-2.5 py-1.5 rounded-md text-xs lg:text-sm font-medium text-white/75 hover:text-white hover:bg-white/5 text-left whitespace-nowrap cursor-pointer"
        @click="emit('openRules')"
      >
        <span class="lg:hidden font-bold">?</span>
        <span class="hidden lg:inline">Regole</span>
      </button>

      <button
        v-if="inRoomOrGame"
        type="button"
        class="hidden lg:block px-2.5 py-1.5 rounded-md text-sm font-medium text-white/60 hover:text-red-300 hover:bg-white/5 text-left whitespace-nowrap cursor-pointer"
        @click="emit('requestHome')"
      >
        Esci dal tavolo
      </button>
    </div>
  </nav>
</template>
