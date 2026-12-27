<script setup lang="ts">
import { computed, ref } from 'vue';
import { translateErrorMessage, useI18n } from '../i18n';
import type { GameType } from '../network/protocol';
import AvatarSelector from './AvatarSelector.vue';
import HowToPlayPanel from './HowToPlayPanel.vue';

const props = withDefaults(
  defineProps<{
    gameType?: GameType;
    inviteRoomCode: string | null;
    initialName: string;
    initialAvatar: string;
    connecting: boolean;
    onlineEnabled: boolean;
    errorMessage: string | null;
  }>(),
  {
    gameType: 'scala40',
  },
);

const emit = defineEmits<{
  createRoom: [name: string, avatar: string];
  playLocalBots: [name: string, avatar: string];
  playSoloBlackjack: [name: string, avatar: string];
  joinRoom: [roomCode: string, name: string, avatar: string];
  clearInvite: [];
  openRules: [];
}>();

const { locale, t } = useI18n();
const name = ref(props.initialName);
const avatar = ref(props.initialAvatar);
const manualCode = ref('');
const activeTab = ref<'create' | 'join'>('create');

const normalizedManualCode = computed(() =>
  manualCode.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4),
);

const cleanName = computed(() => name.value.trim() || t.value.game.playerFallback);

const isJoinAction = computed(() => Boolean(props.inviteRoomCode) || activeTab.value === 'join');

const primaryDisabled = computed(
  () =>
    props.connecting ||
    (props.onlineEnabled &&
      !props.inviteRoomCode &&
      activeTab.value === 'join' &&
      normalizedManualCode.value.length !== 4),
);

const displayError = computed(() =>
  props.errorMessage ? translateErrorMessage(props.errorMessage, locale.value) : null,
);

/** Handles the primary action button: join an invite/code room, create online, or start solo/bots. */
function handlePrimarySubmit(): void {
  if (!props.onlineEnabled) {
    if (props.gameType === 'blackjack') {
      emit('playSoloBlackjack', cleanName.value, avatar.value);
      return;
    }
    emit('playLocalBots', cleanName.value, avatar.value);
    return;
  }
  if (props.inviteRoomCode) {
    emit('joinRoom', props.inviteRoomCode, cleanName.value, avatar.value);
    return;
  }
  if (activeTab.value === 'join') {
    if (normalizedManualCode.value.length !== 4) {
      return;
    }
    emit('joinRoom', normalizedManualCode.value, cleanName.value, avatar.value);
    return;
  }
  emit('createRoom', cleanName.value, avatar.value);
}
</script>

<template>
  <div class="w-full max-w-[920px] mx-auto bg-[#23211e]/90 border border-[#383530] rounded-2xl shadow-xl home-stage home-grid">
    <header class="home-area-brand text-center flex flex-col items-center justify-center">
      <img
        src="/logo-crab-dark.png"
        :alt="t.lobby.mascotAlt"
        class="home-logo object-contain select-none"
      />
      <h1 class="font-display home-title font-bold text-white tracking-tight mt-1">
        {{
          inviteRoomCode
            ? t.lobby.invitedTitle
            : gameType === 'blackjack'
              ? t.lobby.bjHomeTitle
              : t.lobby.homeTitle
        }}
      </h1>
      <p
        :class="[
          'text-xs sm:text-sm text-white/60 mt-0.5',
          inviteRoomCode ? 'block' : 'home-subtitle-optional',
        ]"
      >
        <template v-if="inviteRoomCode">
          {{ t.lobby.invitedPrefix }}
          <strong class="text-white font-bold">{{ inviteRoomCode }}</strong>.
        </template>
        <template v-else-if="gameType === 'blackjack'">
          {{ t.lobby.bjHomeSubtitle }}
        </template>
        <template v-else>
          {{ t.lobby.homeSubtitle }}
        </template>
      </p>
    </header>

    <div class="home-area-setup bg-[#2d2b27] border border-[#4a4640] rounded-xl shadow-lg overflow-hidden flex flex-col">
      <div
        v-if="!inviteRoomCode && onlineEnabled"
        role="tablist"
        class="grid grid-cols-2 bg-[#1f1d1b]"
      >
        <button
          type="button"
          role="tab"
          :aria-selected="activeTab === 'create'"
          :class="[
            'home-tab-btn py-1.5 sm:py-2 px-2 text-xs sm:text-sm font-extrabold tracking-tight transition-colors cursor-pointer',
            activeTab === 'create'
              ? 'bg-[#2d2b27] text-[#92c55d] shadow-[inset_0_2px_0_0_#81b64c]'
              : 'bg-[#1f1d1b] text-white/50 hover:text-white/80 border-b border-[#4a4640]',
          ]"
          @click="activeTab = 'create'"
        >
          {{ t.lobby.tabCreate }}
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="activeTab === 'join'"
          :class="[
            'home-tab-btn py-1.5 sm:py-2 px-2 text-xs sm:text-sm font-extrabold tracking-tight transition-colors cursor-pointer border-l border-[#4a4640]',
            activeTab === 'join'
              ? 'bg-[#2d2b27] text-[#92c55d] shadow-[inset_0_2px_0_0_#81b64c]'
              : 'bg-[#1f1d1b] text-white/50 hover:text-white/80 border-b border-[#4a4640]',
          ]"
          @click="activeTab = 'join'"
        >
          {{ t.lobby.tabJoin }}
        </button>
      </div>

      <div
        v-else-if="inviteRoomCode"
        class="px-3 sm:px-4 py-2 bg-[#1f1d1b] border-b border-[#4a4640] flex items-center justify-between gap-2 text-xs"
      >
        <span class="font-bold text-white/85 tabular-nums">
          {{ t.rail.room }} <strong class="text-[#92c55d] tracking-wider">{{ inviteRoomCode }}</strong>
        </span>
        <button
          type="button"
          class="text-xs font-medium text-white/55 hover:text-white underline underline-offset-2 cursor-pointer"
          @click="emit('clearInvite')"
        >
          {{ t.lobby.orCreateNew }}
        </button>
      </div>

      <form class="home-panel-body flex-1 flex flex-col justify-between" @submit.prevent="handlePrimarySubmit">
        <div class="home-profile-layout my-auto">
          <div class="home-profile-avatar">
            <AvatarSelector v-model="avatar" preview-only />
          </div>
          <div class="home-profile-fields">
            <div>
              <label for="player-name-input" class="block text-xs font-semibold text-white/75 mb-1">
                {{ t.lobby.yourName }}
              </label>
              <input
                id="player-name-input"
                v-model="name"
                type="text"
                maxlength="20"
                autocomplete="nickname"
                :placeholder="t.lobby.namePlaceholder"
                class="w-full px-3 py-2 rounded-lg bg-[#1d1b18] border border-[#4c4842] focus:border-[#81b64c] focus:outline-none text-base sm:text-sm font-medium text-white placeholder:text-white/35"
              />
            </div>
            <div class="home-profile-avatars">
              <AvatarSelector v-model="avatar" compact />
            </div>
          </div>
        </div>

        <div v-if="!inviteRoomCode && onlineEnabled && activeTab === 'join'">
          <label for="room-code-input" class="block text-xs font-semibold text-white/75 mb-1">
            {{ t.lobby.roomCodeLabel }}
          </label>
          <input
            id="room-code-input"
            v-model="manualCode"
            type="text"
            maxlength="4"
            :placeholder="t.lobby.codePlaceholder"
            class="w-full px-3 py-2 rounded-lg bg-[#1d1b18] border border-[#4c4842] focus:border-[#81b64c] focus:outline-none text-base sm:text-sm font-bold uppercase tracking-widest text-white placeholder:text-white/30 placeholder:tracking-normal placeholder:font-normal"
          />
        </div>

        <p
          v-if="displayError"
          class="text-xs text-red-200 bg-red-950/60 border border-red-500/45 rounded-lg px-2.5 py-1.5"
        >
          {{ displayError }}
        </p>

        <p
          v-if="!onlineEnabled"
          class="text-xs text-sky-200 bg-sky-950/45 border border-sky-500/35 rounded-lg px-2.5 py-1.5"
        >
          {{ t.lobby.localBotsNotice }}
        </p>

        <button
          type="submit"
          :disabled="primaryDisabled"
          class="btn-play home-cta-btn w-full py-2.5 sm:py-3 rounded-lg text-sm sm:text-base font-extrabold cursor-pointer"
        >
          <template v-if="connecting">{{ t.lobby.connecting }}</template>
          <template v-else-if="!onlineEnabled && gameType === 'blackjack'">{{ t.lobby.bjSoloBtn }}</template>
          <template v-else-if="!onlineEnabled">{{ t.lobby.playVsBots }}</template>
          <template v-else-if="isJoinAction">{{ t.lobby.joinRoom }}</template>
          <template v-else>{{ t.lobby.createRoom }}</template>
        </button>

        <button
          v-if="onlineEnabled && gameType === 'blackjack' && !inviteRoomCode"
          type="button"
          class="btn-secondary w-full py-2 rounded-lg text-xs sm:text-sm font-bold cursor-pointer"
          @click="emit('playSoloBlackjack', cleanName, avatar)"
        >
          {{ t.lobby.bjSoloBtn }}
        </button>
      </form>
    </div>

    <div class="home-area-howto bg-[#1c1a17] border border-[#34312d] rounded-xl home-panel-body flex flex-col justify-between">
      <div
        v-if="gameType === 'blackjack'"
        class="flex flex-col justify-between h-full gap-3"
      >
        <div class="bj-table-felt rounded-lg p-3.5 sm:p-4 border border-white/[0.06] space-y-2.5">
          <div class="flex items-center justify-between">
            <span class="text-xs font-extrabold text-[#4ade80] tracking-wider uppercase">
              {{ t.rail.blackjack }}
            </span>
            <span class="px-2 py-0.5 rounded-full bg-[#00e701]/15 border border-[#00e701]/40 text-[10px] font-bold text-[#86efac]">
              3:2
            </span>
          </div>
          <ul class="space-y-1.5 text-xs text-white/80">
            <li class="flex items-center gap-2">
              <span class="w-1.5 h-1.5 rounded-full bg-[#00e701]" />
              {{ t.lobby.bjFeaturePayout }}
            </li>
            <li class="flex items-center gap-2">
              <span class="w-1.5 h-1.5 rounded-full bg-[#38bdf8]" />
              {{ t.lobby.bjFeatureDealer }}
            </li>
            <li class="flex items-center gap-2">
              <span class="w-1.5 h-1.5 rounded-full bg-[#818cf8]" />
              {{ t.lobby.bjFeatureActions }}
            </li>
            <li class="flex items-center gap-2">
              <span class="w-1.5 h-1.5 rounded-full bg-[#eab308]" />
              {{ t.lobby.bjFeatureChips }}
            </li>
          </ul>
        </div>
        <p class="text-[11px] text-white/45 text-center">
          {{ t.blackjack.virtualNote }}
        </p>
      </div>
      <HowToPlayPanel v-else @open-rules="emit('openRules')" />
    </div>
  </div>
</template>
