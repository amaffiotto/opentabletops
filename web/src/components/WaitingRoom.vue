<script setup lang="ts">
import { computed, ref } from 'vue';
import { translateErrorMessage, useI18n } from '../i18n';
import type { GameType, LobbyPlayer, PresenceStatus } from '../network/protocol';
import type { BlackjackSettings } from '../types/blackjack';
import type { MatchSettings } from '../types/scala40';
import { resolveAvatarSrc } from '../utils/avatars';
import AvatarSelector from './AvatarSelector.vue';

const LIMIT_OPTIONS: Array<number | null> = [null, 101, 201];
const BJ_BALANCE_PRESETS = [500, 1000, 2500, 5000] as const;
const BJ_TARGET_PRESETS: Array<number | null> = [null, 2000, 5000, 10000];

const props = withDefaults(
  defineProps<{
    roomCode: string;
    gameType?: GameType;
    players: LobbyPlayer[];
    myPeerId: string;
    myAvatar: string;
    isHost: boolean;
    matchSettings: MatchSettings;
    blackjackSettings?: BlackjackSettings;
    presenceByPlayerId: Record<string, PresenceStatus>;
    errorMessage: string | null;
  }>(),
  {
    gameType: 'scala40',
    blackjackSettings: () => ({ starting_balance: 1000, winning_target: null }),
  },
);

const emit = defineEmits<{
  startMatch: [];
  updateAvatar: [avatarId: string];
  updateSettings: [partial: Partial<MatchSettings>];
  updateBlackjackSettings: [partial: Partial<BlackjackSettings>];
  addBot: [];
  removeBot: [botId: string];
  leaveRoom: [];
}>();

const { locale, t } = useI18n();
const copied = ref(false);
const editingAvatar = ref(false);

const isBlackjack = computed(() => props.gameType === 'blackjack');
const maxSlots = computed(() => (isBlackjack.value ? 3 : 4));
const isLocalBotRoom = computed(() => props.roomCode === 'BOTS');
const isLocalSoloRoom = computed(() => props.roomCode === 'SOLO');
const inviteUrl = computed(() => `${window.location.origin}/?room=${props.roomCode}`);
const emptySlots = computed(() => Math.max(0, maxSlots.value - props.players.length));
const canStart = computed(
  () => props.isHost && (isBlackjack.value ? props.players.length >= 1 : props.players.length >= 2),
);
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
      title: isBlackjack.value ? 'Blackjack — opentabletops.com' : 'Scala 40 — opentabletops.com',
      text: isBlackjack.value
        ? t.value.waiting.bjShareText(props.roomCode)
        : t.value.waiting.shareText(props.roomCode),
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

/** Toggles whether automatic >= 40 opening suggestions are shown during the match. */
function toggleOpeningHint(event: Event): void {
  const checked = (event.target as HTMLInputElement).checked;
  emit('updateSettings', { opening_hint_enabled: checked });
}

/** Selects the optional point elimination limit (`null`, `101`, or `201`). */
function selectPointLimit(limit: number | null): void {
  emit('updateSettings', { point_limit: limit });
}

/** Updates the Blackjack starting chip balance from a preset or manual input. */
function setBjStartingBalance(amount: number): void {
  const clean = Math.max(10, Math.min(1_000_000, Math.floor(Number(amount) || 1000)));
  emit('updateBlackjackSettings', { starting_balance: clean });
}

/** Updates the optional Blackjack winning chip target (`null` disables it). */
function setBjTarget(target: number | null): void {
  if (target === null) {
    emit('updateBlackjackSettings', { winning_target: null });
    return;
  }
  const minTarget = props.blackjackSettings.starting_balance + 1;
  const clean = Math.max(minTarget, Math.min(10_000_000, Math.floor(Number(target) || minTarget)));
  emit('updateBlackjackSettings', { winning_target: clean });
}
</script>

<template>
  <div class="w-full max-w-[780px] mx-auto bg-[#23211e] border border-[#383530] rounded-xl overflow-hidden shadow-lg grid grid-cols-1 md:grid-cols-[1.15fr_1fr]">
    <section class="p-4 sm:p-5 border-b md:border-b-0 md:border-r border-[#3a3733] flex flex-col gap-3.5 sm:gap-4">
      <div class="flex items-center justify-between">
        <h2 class="font-display text-lg font-bold text-white tracking-tight">
          {{ t.waiting.players(players.length, maxSlots) }}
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
                <template v-else-if="player.is_bot">{{ t.waiting.botLabel }}</template>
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
          <div v-else-if="player.is_bot" class="flex items-center gap-1.5 shrink-0">
            <span class="text-[11px] font-semibold px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-200">
              {{ t.waiting.botBadge }}
            </span>
            <button
              v-if="isHost"
              type="button"
              :title="t.waiting.removeBot"
              :aria-label="t.waiting.removeBot"
              class="w-6 h-6 rounded-md bg-white/5 hover:bg-red-500/25 text-white/60 hover:text-red-200 text-sm font-bold leading-none flex items-center justify-center cursor-pointer transition-colors"
              @click="emit('removeBot', player.id)"
            >
              ×
            </button>
          </div>
        </li>

        <li
          v-for="slot in emptySlots"
          :key="`empty-${slot}`"
          class="flex items-center justify-between gap-3 px-3 py-2 rounded-xl border border-dashed border-white/15 bg-black/10"
        >
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-[#302e2b]/70 shrink-0" />
            <span class="text-sm text-white/35">{{ t.waiting.openSeat }}</span>
          </div>
          <button
            v-if="isHost && !isBlackjack && slot === 1"
            type="button"
            class="btn-secondary px-2.5 py-1 rounded-md text-xs font-bold text-[#a9da78] hover:text-white cursor-pointer shrink-0"
            @click="emit('addBot')"
          >
            {{ t.waiting.addBot }}
          </button>
        </li>
      </ul>
    </section>

    <section class="p-4 sm:p-5 flex flex-col justify-between gap-3.5 sm:gap-4 bg-[#23211e]">
      <div class="space-y-3">
        <div v-if="isLocalSoloRoom">
          <h1 class="text-lg font-extrabold text-white tracking-tight">
            {{ t.waiting.bjSoloRoomTitle }}
          </h1>
          <p class="text-xs text-white/60 mt-1">
            {{ t.waiting.bjSoloRoomSubtitle }}
          </p>
        </div>

        <div v-else-if="isLocalBotRoom">
          <h1 class="text-lg font-extrabold text-white tracking-tight">
            {{ t.waiting.localRoomTitle }}
          </h1>
          <p class="text-xs text-white/60 mt-1">
            {{ t.waiting.localRoomSubtitle }}
          </p>
        </div>

        <template v-else>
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
        </template>

        <div
          v-if="isBlackjack"
          class="p-3 rounded-xl bg-[#2c2a27] border border-[#3f3c37] space-y-2.5"
        >
          <h3 class="text-xs font-extrabold text-white tracking-tight">
            {{ t.waiting.bjSettingsHeading }}
          </h3>

          <template v-if="isHost">
            <div class="space-y-1.5">
              <label for="bj-start-input" class="block text-[11px] font-semibold text-white/70">
                {{ t.waiting.bjStartingLabel }}
              </label>
              <div class="flex flex-wrap gap-1">
                <button
                  v-for="preset in BJ_BALANCE_PRESETS"
                  :key="preset"
                  type="button"
                  :class="[
                    'px-2 py-1 rounded text-[11px] font-bold tabular-nums cursor-pointer transition-colors',
                    blackjackSettings.starting_balance === preset
                      ? 'bg-[#81b64c] text-[#11200a]'
                      : 'bg-[#1f1d1b] text-white/70 hover:text-white',
                  ]"
                  @click="setBjStartingBalance(preset)"
                >
                  {{ preset.toLocaleString() }}
                </button>
              </div>
              <input
                id="bj-start-input"
                type="number"
                min="10"
                max="1000000"
                :value="blackjackSettings.starting_balance"
                class="w-full px-2.5 py-1.5 rounded-lg bg-[#1f1d1b] border border-white/10 focus:border-[#81b64c] focus:outline-none text-base sm:text-xs font-bold text-white tabular-nums"
                @change="setBjStartingBalance(Number(($event.target as HTMLInputElement).value))"
              />
            </div>

            <div class="space-y-1.5 pt-2 border-t border-white/[0.06]">
              <label for="bj-target-input" class="block text-[11px] font-semibold text-white/70">
                {{ t.waiting.bjTargetLabel }}
              </label>
              <div class="flex flex-wrap gap-1">
                <button
                  v-for="target in BJ_TARGET_PRESETS"
                  :key="String(target)"
                  type="button"
                  :class="[
                    'px-2 py-1 rounded text-[11px] font-bold tabular-nums cursor-pointer transition-colors',
                    blackjackSettings.winning_target === target
                      ? 'bg-[#e5a93c] text-[#241905]'
                      : 'bg-[#1f1d1b] text-white/70 hover:text-white',
                  ]"
                  @click="setBjTarget(target)"
                >
                  {{ target === null ? t.waiting.bjTargetNone : target.toLocaleString() }}
                </button>
              </div>
              <input
                v-if="blackjackSettings.winning_target !== null"
                id="bj-target-input"
                type="number"
                :min="blackjackSettings.starting_balance + 1"
                max="10000000"
                :value="blackjackSettings.winning_target"
                class="w-full px-2.5 py-1.5 rounded-lg bg-[#1f1d1b] border border-white/10 focus:border-[#e5a93c] focus:outline-none text-base sm:text-xs font-bold text-white tabular-nums"
                @change="setBjTarget(Number(($event.target as HTMLInputElement).value))"
              />
            </div>
          </template>

          <div v-else class="space-y-1 text-xs text-white/80 tabular-nums">
            <p>{{ t.waiting.bjSummaryStart(blackjackSettings.starting_balance) }}</p>
            <p class="text-[#e5a93c]">{{ t.waiting.bjSummaryTarget(blackjackSettings.winning_target) }}</p>
          </div>

          <p class="text-[11px] text-white/45 leading-snug">
            {{ t.waiting.bjNoPersistNote }}
          </p>
        </div>

        <div v-else class="p-3 rounded-xl bg-[#2c2a27] border border-[#3f3c37] space-y-2">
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

          <div class="pt-2 border-t border-white/[0.06]">
            <label
              v-if="isHost"
              class="flex items-start gap-2.5 cursor-pointer select-none"
            >
              <input
                type="checkbox"
                :checked="matchSettings.opening_hint_enabled"
                class="mt-0.5 w-4 h-4 accent-[#81b64c] rounded cursor-pointer shrink-0"
                @change="toggleOpeningHint"
              />
              <span class="leading-tight">
                <span class="block text-xs font-bold text-white">{{ t.waiting.openingHintToggle }}</span>
                <span class="block text-[11px] text-white/55 mt-0.5">{{ t.waiting.openingHintHelp }}</span>
              </span>
            </label>
            <p v-else class="text-[11px] text-white/60">
              {{
                matchSettings.opening_hint_enabled
                  ? t.waiting.openingHintOnBadge
                  : t.waiting.openingHintOffBadge
              }}
            </p>
          </div>
        </div>

        <div v-if="!isBlackjack" class="text-xs text-white/55 space-y-1">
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
            {{ isBlackjack ? t.waiting.bjStartMatch : t.waiting.startMatch }}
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
