<script setup lang="ts">
import { computed, ref } from 'vue';
import AvatarSelector from './AvatarSelector.vue';

const props = defineProps<{
  inviteRoomCode: string | null;
  initialName: string;
  initialAvatar: string;
  connecting: boolean;
  onlineEnabled: boolean;
  errorMessage: string | null;
}>();

const emit = defineEmits<{
  createRoom: [name: string, avatar: string];
  joinRoom: [roomCode: string, name: string, avatar: string];
  clearInvite: [];
}>();

const name = ref(props.initialName);
const avatar = ref(props.initialAvatar);
const manualCode = ref('');

const normalizedManualCode = computed(() =>
  manualCode.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4),
);

const cleanName = computed(() => name.value.trim() || 'Giocatore');

/** Handles the primary action button: join invite room or create a brand-new room. */
function handlePrimarySubmit(): void {
  if (props.inviteRoomCode) {
    emit('joinRoom', props.inviteRoomCode, cleanName.value, avatar.value);
    return;
  }
  emit('createRoom', cleanName.value, avatar.value);
}

/** Joins a room using a manually typed 4-character code. */
function handleManualJoin(): void {
  if (normalizedManualCode.value.length !== 4) {
    return;
  }
  emit('joinRoom', normalizedManualCode.value, cleanName.value, avatar.value);
}
</script>

<template>
  <div class="w-full max-w-[440px] mx-auto bg-[#262421] border border-[#3d3a36] rounded-2xl p-6 sm:p-8 shadow-2xl">
    <div class="text-center mb-6">
      <h1 class="text-2xl font-extrabold text-white tracking-tight">
        {{ inviteRoomCode ? 'Sei stato invitato al tavolo' : 'Scala 40 con gli amici' }}
      </h1>
      <p class="text-sm text-white/60 mt-1.5">
        <template v-if="inviteRoomCode">
          Scegli nome e immagine profilo per entrare nella stanza
          <strong class="text-white font-bold">{{ inviteRoomCode }}</strong>.
        </template>
        <template v-else>
          Crea una stanza e manda il link agli altri giocatori.
        </template>
      </p>
    </div>

    <form class="space-y-5" @submit.prevent="handlePrimarySubmit">
      <AvatarSelector v-model="avatar" />

      <div>
        <label for="player-name-input" class="block text-xs font-semibold text-white/75 mb-1.5">
          Il tuo nome
        </label>
        <input
          id="player-name-input"
          v-model="name"
          type="text"
          maxlength="20"
          autocomplete="nickname"
          placeholder="Scrivi il tuo nome"
          class="w-full px-3.5 py-2.5 rounded-lg bg-[#302e2b] border border-[#45423d] focus:border-[#81b64c] focus:outline-none text-sm font-medium text-white placeholder:text-white/35"
        />
      </div>

      <p
        v-if="errorMessage"
        class="text-xs text-red-200 bg-red-950/60 border border-red-500/45 rounded-lg px-3 py-2"
      >
        {{ errorMessage }}
      </p>

      <p
        v-if="!onlineEnabled"
        class="text-xs text-amber-200 bg-amber-950/50 border border-amber-500/40 rounded-lg px-3 py-2"
      >
        Modalità online non configurata in questa build. Usa «Allenamento locale» a sinistra.
      </p>

      <button
        type="submit"
        :disabled="connecting || !onlineEnabled"
        class="btn-play w-full py-3.5 rounded-lg text-base font-extrabold cursor-pointer"
      >
        <template v-if="connecting">Connessione in corso…</template>
        <template v-else-if="inviteRoomCode">Entra nella stanza</template>
        <template v-else>Crea stanza</template>
      </button>
    </form>

    <div v-if="inviteRoomCode" class="mt-4 text-center">
      <button
        type="button"
        class="text-xs font-medium text-white/55 hover:text-white underline underline-offset-2 cursor-pointer"
        @click="emit('clearInvite')"
      >
        Oppure crea una nuova stanza
      </button>
    </div>

    <div v-else-if="onlineEnabled" class="mt-6 pt-5 border-t border-[#3a3733]">
      <label for="room-code-input" class="block text-xs font-semibold text-white/60 mb-2">
        Hai già un codice stanza?
      </label>
      <div class="flex gap-2">
        <input
          id="room-code-input"
          v-model="manualCode"
          type="text"
          maxlength="4"
          placeholder="Es. K7P2"
          class="flex-1 px-3 py-2 rounded-lg bg-[#302e2b] border border-[#45423d] focus:border-[#81b64c] focus:outline-none text-sm font-bold uppercase tracking-widest text-white placeholder:text-white/30 placeholder:tracking-normal placeholder:font-normal"
          @keydown.enter.prevent="handleManualJoin"
        />
        <button
          type="button"
          :disabled="connecting || normalizedManualCode.length !== 4"
          class="btn-secondary px-4 py-2 rounded-lg text-sm font-bold cursor-pointer"
          @click="handleManualJoin"
        >
          Entra
        </button>
      </div>
    </div>
  </div>
</template>
