<script setup lang="ts">
import { computed, ref } from 'vue';
import { translateErrorMessage, useI18n } from '../i18n';
import type { LobbyPlayer, PresenceStatus } from '../network/protocol';
import type { MatchSettings } from '../types/scala40';
import { resolveAvatarSrc } from '../utils/avatars';
import AvatarSelector from './AvatarSelector.vue';

const MAX_SLOTS = 4;
const LIMIT_OPTIONS: Array<number | null> = [null, 101, 201];

const props = defineProps<{
  roomCode: string;
  players: LobbyPlayer[];
  myPeerId: string;
  myAvatar: string;
  isHost: boolean;
  matchSettings: MatchSettings;
  presenceByPlayerId: Record<string, PresenceStatus>;
  errorMessage: string | null;
}>();

const emit = defineEmits<{
  startMatch: [];
  updateAvatar: [avatarId: string];
  updateSettings: [partial: Partial<MatchSettings>];
  leaveRoom: [];
}>();

const { locale, t } = useI18n();
const copied = ref(false);
const editingAvatar = ref(false);

const inviteUrl = computed(() => `${window.location.origin}/?room=${props.roomCode}`);
const emptySlots = computed(() => Math.max(0, MAX_SLOTS - props.players.length));
const canStart = computed(() => props.isHost && props.players.length >= 2);
const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

const displayError = computed(() =>
  props.errorMessage ? translateErrorMessage(props.errorMessage, locale.value) : null,
);

/** Copies the invite URL to the clipboard with brief visual confirmation. */
async function copyInviteLink(): Promise<void> {
  try {
    await navigator.clipboard.writeText(inviteUrl.value);
    copied.value = true;
    setTimeout(() => {
      copied.value = false;
    }, 2400);
  } catch {
    copied.value = false;
  }
}

/** Opens the mobile OS native share sheet so the Host never has to close the browser. */
async function shareInviteLink(): Promise<void> {
  if (!canNativeShare) {
    await copyInviteLink();
    return;
  }
  try {
    await navigator.share({
      title: 'Scala 40 — opentabletops.com',
      text: t.value.waiting.shareText(props.roomCode),
      url: inviteUrl.value,
    });
  } catch {
    // User cancelled the native share sheet.
  }
}

/** Applies a newly picked avatar and collapses the compact avatar chooser. */
function handleAvatarChange(avatarId: string): void {
  emit('updateAvatar', avatarId);
  editingAvatar.value = false;
}

/** Returns the CSS color class for a lobby player's live presence dot. */
function presenceDotClass(playerId: string): string {
  const status = props.presenceByPlayerId[playerId] ?? 'online';
  if (status === 'away') {
    return 'bg-[#e5a93c]';
  }
  if (status === 'offline') {
    return 'bg-[#d65a4a]';
  }
  return 'bg-[#81b64c]';
}

/** Toggles whether end-of-round Scala 40 points are tracked for this match. */
function toggleScoring(event: Event): void {
  const checked = (event.target as HTMLInputElement).checked;
  emit('updateSettings', { scoring_enabled: checked });
}

/** Selects the optional point elimination limit (`null`, `101`, or `201`). */
function selectPointLimit(limit: number | null): void {
  emit('updateSettings', { point_limit: limit });
}
</script>

<template>
  <div class="w-full max-w-[780px] mx-auto bg-[#23211e] border border-[#383530] rounded-xl overflow-hidden shadow-lg grid grid-cols-1 md:grid-cols-[1.15fr_1fr]">
    <section class="p-4 sm:p-5 border-b md:border-b-0 md:border-r border-[#3a3733] flex flex-col gap-3.5 sm:gap-4">
      <div class="flex items-center justify-between">
        <h2 class="font-display text-lg font-bold text-white tracking-tight">
          {{ t.waiting.players(players.length, MAX_SLOTS) }}
        </h2>
        <button
          type="button"
          class="text-xs font-medium text-white/55 hover:text-white cursor-pointer"
          @click="editingAvatar = !editingAvatar"
        >
          {{ editingAvatar ? t.waiting.close : t.waiting.changeAvatar }}
        </button>
      </div>

      <div
        v-if="editingAvatar"
        class="p-3 rounded-lg bg-[#302e2b] border border-[#45423d]"
      >
        <AvatarSelector
          :model-value="myAvatar"
          compact
          @update:model-value="handleAvatarChange"
        />
      </div>

      <ul class="space-y-2">
        <li
          v-for="player in players"
          :key="player.id"
          :class="[
            'flex items-center justify-between gap-3 px-3 py-2 rounded-xl border',
            player.id === myPeerId
              ? 'bg-[#302e2b] border-[#81b64c]/60'
              : 'bg-[#2b2926] border-white/[0.06]',
          ]"
        >
          <div class="flex items-center gap-3 min-w-0">
            <div class="relative shrink-0">
              <img
                :src="resolveAvatarSrc(player.avatar)"
                :alt="player.name"
                class="w-9 h-9 sm:w-10 sm:h-10 rounded-lg object-cover bg-[#1f1d1b] ring-1 ring-white/10"
              />
              <span
                :class="[
                  'absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full ring-2 ring-[#262421]',
                  presenceDotClass(player.id),
                ]"
              />
            </div>
            <div class="min-w-0 leading-tight">
              <p class="text-sm font-bold text-white truncate">
                {{ player.name }}
                <span v-if="player.id === myPeerId" class="text-xs font-medium text-white/50">
                  {{ t.waiting.you }}
                </span>
              </p>
              <p class="text-xs text-white/50 mt-0.5">
                <template v-if="player.is_host">{{ t.waiting.organizer }}</template>
                <template v-else-if="player.transport === 'p2p'">{{ t.waiting.directP2p }}</template>
                <template v-else>{{ t.waiting.connected }}</template>
              </p>
            </div>
          </div>

          <span
            v-if="player.is_host"
            class="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#81b64c]/20 text-[#a9da78] shrink-0"
          >
            {{ t.waiting.hostBadge }}
          </span>
        </li>

        <li
          v-for="slot in emptySlots"
          :key="`empty-${slot}`"
          class="flex items-center gap-3 px-3 py-2 rounded-xl border border-dashed border-white/15 bg-black/10"
        >
          <div class="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-[#302e2b]/70 shrink-0" />
          <span class="text-sm text-white/35">{{ t.waiting.openSeat }}</span>
        </li>
      </ul>
    </section>

    <section class="p-4 sm:p-5 flex flex-col justify-between gap-3.5 sm:gap-4 bg-[#23211e]">
      <div class="space-y-3">
        <div>
          <h1 class="text-lg font-extrabold text-white tracking-tight">
            {{ t.waiting.inviteHeading }}
          </h1>
          <p class="text-xs text-white/60 mt-1">
            {{ t.waiting.inviteSubtitle }}
          </p>
        </div>

        <div class="p-3 rounded-xl bg-[#2c2a27] border border-[#3f3c37] space-y-2">
          <div class="flex items-center justify-between text-xs">
            <span class="text-white/55">{{ t.waiting.roomCode }}</span>
            <span class="font-extrabold text-base tracking-widest text-white tabular-nums">
              {{ roomCode }}
            </span>
          </div>
          <div class="text-xs text-white/65 truncate bg-[#1f1d1b] rounded-md px-2.5 py-2 border border-white/5">
            {{ inviteUrl }}
          </div>
          <div class="flex gap-2">
            <button
              v-if="canNativeShare"
              type="button"
              class="btn-play flex-1 py-2 rounded-lg text-sm font-bold cursor-pointer"
              @click="shareInviteLink"
            >
              {{ t.waiting.shareLink }}
            </button>
            <button
              type="button"
              :class="[
                'btn-secondary py-2 rounded-lg text-sm font-bold cursor-pointer',
                canNativeShare ? 'px-3.5' : 'w-full',
              ]"
              @click="copyInviteLink"
            >
              {{ copied ? t.waiting.copied : canNativeShare ? t.waiting.copy : t.waiting.copyInvite }}
            </button>
          </div>
        </div>

        <div class="p-3 rounded-xl bg-[#2c2a27] border border-[#3f3c37] space-y-2">
          <div class="flex items-center justify-between gap-2">
            <h3 class="text-xs font-extrabold text-white tracking-tight">
              {{ t.waiting.settingsHeading }}
            </h3>
            <span
              v-if="!isHost"
              :class="[
                'text-[11px] font-semibold px-2 py-0.5 rounded',
                matchSettings.scoring_enabled
                  ? 'bg-[#81b64c]/20 text-[#a9da78]'
                  : 'bg-[#1f1d1b] text-white/55',
              ]"
            >
              {{
                matchSettings.scoring_enabled
                  ? t.waiting.scoringOnBadge(matchSettings.point_limit)
                  : t.waiting.scoringOffBadge
              }}
            </span>
          </div>

          <label
            v-if="isHost"
            class="flex items-start gap-2.5 cursor-pointer select-none"
          >
            <input
              type="checkbox"
              :checked="matchSettings.scoring_enabled"
              class="mt-0.5 w-4 h-4 accent-[#81b64c] rounded cursor-pointer shrink-0"
              @change="toggleScoring"
            />
            <span class="leading-tight">
              <span class="block text-xs font-bold text-white">{{ t.waiting.scoringToggle }}</span>
              <span class="block text-[11px] text-white/55 mt-0.5">{{ t.waiting.scoringHelp }}</span>
            </span>
          </label>
          <p v-else-if="matchSettings.scoring_enabled" class="text-[11px] text-white/55">
            {{ t.waiting.scoringHelp }}
          </p>

          <div
            v-if="isHost && matchSettings.scoring_enabled"
            class="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2 flex-wrap"
          >
            <span class="text-[11px] font-semibold text-white/65">{{ t.waiting.limitLabel }}</span>
            <div class="flex items-center gap-1">
              <button
                v-for="limit in LIMIT_OPTIONS"
                :key="String(limit)"
                type="button"
                :class="[
                  'px-2 py-1 rounded text-[11px] font-bold cursor-pointer transition-colors tabular-nums',
                  matchSettings.point_limit === limit
                    ? 'bg-[#81b64c] text-[#11200a]'
                    : 'bg-[#1f1d1b] text-white/70 hover:text-white',
                ]"
                @click="selectPointLimit(limit)"
              >
                {{ limit === null ? t.waiting.limitNone : t.waiting.limitPts(limit) }}
              </button>
            </div>
          </div>
        </div>

        <div class="text-xs text-white/55 space-y-1">
          <p>{{ t.waiting.tipOpen }}</p>
          <p>{{ t.waiting.tipWin }}</p>
          <p>{{ t.waiting.tipDeck }}</p>
        </div>

        <p
          v-if="displayError"
          class="text-xs text-red-200 bg-red-950/60 border border-red-500/45 rounded-lg px-3 py-2"
        >
          {{ displayError }}
        </p>
      </div>

      <div class="space-y-2">
        <template v-if="isHost">
          <button
            type="button"
            :disabled="!canStart"
            class="btn-play w-full py-2.5 sm:py-3 rounded-lg text-sm sm:text-base font-extrabold cursor-pointer"
            @click="emit('startMatch')"
          >
            {{ t.waiting.startMatch }}
          </button>
          <p v-if="!canStart" class="text-center text-xs text-white/50">
            {{ t.waiting.needTwoPlayers }}
          </p>
        </template>
        <p
          v-else
          class="text-center text-sm font-semibold text-white/75 py-2.5 px-4 rounded-lg bg-[#2c2a27] border border-white/10"
        >
          {{ t.waiting.waitingHost }}
        </p>

        <button
          type="button"
          class="w-full py-1.5 text-xs font-medium text-white/50 hover:text-white cursor-pointer"
          @click="emit('leaveRoom')"
        >
          {{ t.waiting.leaveRoom }}
        </button>
      </div>
    </section>
  </div>
</template>
