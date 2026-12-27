<script setup lang="ts">
import { computed, ref } from 'vue';
import { translateErrorMessage, useI18n } from '../i18n';
import AvatarSelector from './AvatarSelector.vue';
import HowToPlayPanel from './HowToPlayPanel.vue';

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
  openRules: [];
}>();

const { locale, t } = useI18n();
const name = ref(props.initialName);
const avatar = ref(props.initialAvatar);
const manualCode = ref('');

const normalizedManualCode = computed(() =>
  manualCode.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4),
);

const cleanName = computed(() => name.value.trim() || t.value.game.playerFallback);

const displayError = computed(() =>
  props.errorMessage ? translateErrorMessage(props.errorMessage, locale.value) : null,
);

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
  <div class="w-full max-w-[860px] mx-auto bg-[#23211e] border border-[#383530] rounded-xl shadow-lg overflow-hidden grid grid-cols-1 md:grid-cols-[1.08fr_1fr]">
    <div class="p-5 sm:p-7">
      <div class="text-center mb-5">
        <img
          src="/logo-crab-dark.png"
          :alt="t.lobby.mascotAlt"
          class="w-44 sm:w-52 h-auto mx-auto mb-2 object-contain select-none"
        />
        <h1 class="font-display text-2xl sm:text-[26px] font-bold text-white tracking-tight leading-tight">
          {{ inviteRoomCode ? t.lobby.invitedTitle : t.lobby.homeTitle }}
        </h1>
        <p class="text-xs sm:text-sm text-white/60 mt-1">
          <template v-if="inviteRoomCode">
            {{ t.lobby.invitedPrefix }}
            <strong class="text-white font-bold">{{ inviteRoomCode }}</strong>.
          </template>
          <template v-else>
            {{ t.lobby.homeSubtitle }}
          </template>
        </p>
      </div>

      <form class="space-y-4" @submit.prevent="handlePrimarySubmit">
        <AvatarSelector v-model="avatar" />

        <div>
          <label for="player-name-input" class="block text-xs font-semibold text-white/75 mb-1.5">
            {{ t.lobby.yourName }}
          </label>
          <input
            id="player-name-input"
            v-model="name"
            type="text"
            maxlength="20"
            autocomplete="nickname"
            :placeholder="t.lobby.namePlaceholder"
            class="w-full px-3.5 py-2.5 rounded-lg bg-[#302e2b] border border-[#45423d] focus:border-[#81b64c] focus:outline-none text-base sm:text-sm font-medium text-white placeholder:text-white/35"
          />
        </div>

        <p
          v-if="displayError"
          class="text-xs text-red-200 bg-red-950/60 border border-red-500/45 rounded-lg px-3 py-2"
        >
          {{ displayError }}
        </p>

        <p
          v-if="!onlineEnabled"
          class="text-xs text-amber-200 bg-amber-950/50 border border-amber-500/40 rounded-lg px-3 py-2"
        >
          {{ t.lobby.offlineNotice }}
        </p>

        <button
          type="submit"
          :disabled="connecting || !onlineEnabled"
          class="btn-play w-full py-3.5 rounded-lg text-base font-extrabold cursor-pointer"
        >
          <template v-if="connecting">{{ t.lobby.connecting }}</template>
          <template v-else-if="inviteRoomCode">{{ t.lobby.joinRoom }}</template>
          <template v-else>{{ t.lobby.createRoom }}</template>
        </button>
      </form>

      <div v-if="inviteRoomCode" class="mt-4 text-center">
        <button
          type="button"
          class="text-xs font-medium text-white/55 hover:text-white underline underline-offset-2 cursor-pointer"
          @click="emit('clearInvite')"
        >
          {{ t.lobby.orCreateNew }}
        </button>
      </div>

      <div v-else-if="onlineEnabled" class="mt-5 pt-4 border-t border-[#3a3733]">
        <label for="room-code-input" class="block text-xs font-semibold text-white/60 mb-2">
          {{ t.lobby.haveCode }}
        </label>
        <div class="flex gap-2">
          <input
            id="room-code-input"
            v-model="manualCode"
            type="text"
            maxlength="4"
            :placeholder="t.lobby.codePlaceholder"
            class="flex-1 px-3 py-2 rounded-lg bg-[#302e2b] border border-[#45423d] focus:border-[#81b64c] focus:outline-none text-base sm:text-sm font-bold uppercase tracking-widest text-white placeholder:text-white/30 placeholder:tracking-normal placeholder:font-normal"
            @keydown.enter.prevent="handleManualJoin"
          />
          <button
            type="button"
            :disabled="connecting || normalizedManualCode.length !== 4"
            class="btn-secondary px-4 py-2 rounded-lg text-sm font-bold cursor-pointer"
            @click="handleManualJoin"
          >
            {{ t.lobby.joinShort }}
          </button>
        </div>
      </div>
    </div>

    <div class="bg-[#1c1a18] border-t md:border-t-0 md:border-l border-[#33302c] p-5 sm:p-7 flex flex-col justify-between">
      <HowToPlayPanel @open-rules="emit('openRules')" />
    </div>
  </div>
</template>
