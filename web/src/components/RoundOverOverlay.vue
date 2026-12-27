<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from '../i18n';
import type { PresenceStatus, RematchVote } from '../network/protocol';
import type { PublicPlayerState } from '../types/scala40';
import { resolveAvatarSrc } from '../utils/avatars';

const props = withDefaults(
  defineProps<{
    players: PublicPlayerState[];
    winnerId: string | null;
    matchWinnerId?: string | null;
    forfeitedPlayerId: string | null;
    scoringEnabled?: boolean;
    pointLimit?: number | null;
    rematchVotes?: Record<string, RematchVote>;
    presenceByPlayerId?: Record<string, PresenceStatus>;
    myPeerId: string;
  }>(),
  {
    matchWinnerId: null,
    scoringEnabled: false,
    pointLimit: null,
    rematchVotes: () => ({}),
    presenceByPlayerId: () => ({}),
  },
);

const emit = defineEmits<{
  voteRematch: [status: RematchVote | 'cancel'];
  goHome: [];
}>();

const { t } = useI18n();

const headlineWinnerId = computed(() => props.matchWinnerId ?? props.winnerId);
const didIWin = computed(() => headlineWinnerId.value === props.myPeerId);

const winnerName = computed(
  () => props.players.find((p) => p.id === headlineWinnerId.value)?.name ?? t.value.game.playerFallback,
);

const forfeiterName = computed(
  () => props.players.find((p) => p.id === props.forfeitedPlayerId)?.name ?? null,
);

const headline = computed(() => {
  if (props.matchWinnerId) {
    return didIWin.value ? t.value.roundOver.matchYouWon : t.value.roundOver.matchOtherWon(winnerName.value);
  }
  return didIWin.value ? t.value.roundOver.youWon : t.value.roundOver.otherWon(winnerName.value);
});

const sortedPlayers = computed(() =>
  [...props.players].sort((a, b) => {
    if (props.scoringEnabled) {
      return a.total_points - b.total_points || b.wins - a.wins;
    }
    return b.wins - a.wins || a.losses - b.losses;
  }),
);

const myVote = computed<RematchVote | null>(() => props.rematchVotes[props.myPeerId] ?? null);

const acceptedCount = computed(
  () => props.players.filter((p) => props.rematchVotes[p.id] === 'accepted').length,
);

const incomingRequester = computed(
  () =>
    props.players.find((p) => p.id !== props.myPeerId && props.rematchVotes[p.id] === 'accepted') ??
    null,
);

const decliner = computed(
  () => props.players.find((p) => props.rematchVotes[p.id] === 'declined') ?? null,
);

/** Returns the status badge text for a player's rematch vote. */
function voteLabel(playerId: string): string {
  const vote = props.rematchVotes[playerId];
  if (vote === 'accepted') {
    return t.value.roundOver.voteAccepted;
  }
  if (vote === 'declined') {
    return t.value.roundOver.voteDeclined;
  }
  return t.value.roundOver.votePending;
}

/** Returns the color class for a player's presence indicator dot. */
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
</script>

<template>
  <div class="fixed inset-0 z-50 bg-black/65 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
    <div class="my-auto w-full max-w-sm max-h-[calc(100dvh-1.5rem)] overflow-y-auto bg-[#23211e] border border-[#383530] rounded-xl p-4 sm:p-5 shadow-2xl">
      <div class="text-center mb-3">
        <h2 class="font-display text-xl sm:text-2xl font-bold text-white tracking-tight">
          {{ headline }}
        </h2>
        <p v-if="forfeiterName" class="text-xs text-white/60 mt-1">
          {{ t.roundOver.forfeited(forfeiterName) }}
        </p>
      </div>

      <ul class="space-y-1.5 mb-3">
        <li
          v-for="player in sortedPlayers"
          :key="player.id"
          :class="[
            'flex items-center justify-between gap-2 px-3 py-2 rounded-xl border',
            player.id === headlineWinnerId
              ? 'bg-[#2a3822] border-[#81b64c]/70'
              : 'bg-[#2e2c29] border-white/[0.06]',
          ]"
        >
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="relative shrink-0">
              <img
                :src="resolveAvatarSrc(player.avatar)"
                :alt="player.name"
                class="w-9 h-9 rounded-md object-cover bg-[#1f1d1b] ring-1 ring-white/10"
              />
              <span
                :class="[
                  'absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[#262421]',
                  presenceDotClass(player.id),
                ]"
              />
            </div>
            <div class="min-w-0 leading-tight">
              <p class="text-sm font-bold text-white truncate">
                {{ player.name }}
                <span v-if="player.id === myPeerId" class="text-[11px] font-medium text-white/50">
                  {{ t.roundOver.you }}
                </span>
                <span
                  v-if="player.eliminated"
                  class="ml-1 text-[10px] font-semibold px-1.5 py-0 rounded bg-red-950/70 text-red-300"
                >
                  {{ t.roundOver.eliminatedBadge }}
                </span>
              </p>
              <p class="text-[11px] font-semibold mt-0.5 tabular-nums flex items-center gap-1.5">
                <span
                  :class="
                    rematchVotes[player.id] === 'accepted'
                      ? 'text-[#a9da78]'
                      : rematchVotes[player.id] === 'declined'
                        ? 'text-red-300'
                        : 'text-white/45'
                  "
                >
                  {{ voteLabel(player.id) }}
                </span>
                <span class="text-white/30">•</span>
                <span class="text-white/55">{{ t.roundOver.score(player.wins, player.losses) }}</span>
              </p>
            </div>
          </div>

          <div v-if="scoringEnabled" class="text-right tabular-nums shrink-0 leading-tight">
            <p class="text-xs font-extrabold text-white">
              {{ t.roundOver.totalPoints(player.total_points, pointLimit) }}
            </p>
            <p
              :class="[
                'text-[10px] font-semibold mt-0.5',
                player.last_round_points === 0 ? 'text-[#a9da78]' : 'text-white/55',
              ]"
            >
              {{ t.roundOver.roundPoints(player.last_round_points) }}
            </p>
          </div>
          <div v-else class="text-right tabular-nums shrink-0 leading-tight">
            <p
              :class="[
                'text-[11px] font-semibold',
                player.streak >= 2
                  ? 'text-[#a9da78]'
                  : player.streak <= -2
                    ? 'text-red-300'
                    : 'text-white/55',
              ]"
            >
              {{ t.roundOver.streakLabel(player.streak) }}
            </p>
          </div>
        </li>
      </ul>

      <div
        v-if="decliner"
        class="mb-3 px-3 py-2 rounded-lg bg-red-950/60 border border-red-500/45 text-center text-xs font-semibold text-red-200"
      >
        {{ t.roundOver.rematchDeclined(decliner.name) }}
      </div>
      <div
        v-else-if="incomingRequester && myVote !== 'accepted'"
        class="mb-3 px-3 py-2 rounded-lg bg-[#2a3822] border border-[#81b64c]/60 text-center text-xs font-bold text-[#d7f0ba]"
      >
        {{ t.roundOver.rematchIncoming(incomingRequester.name) }}
      </div>

      <div class="flex flex-col gap-2">
        <template v-if="myVote === 'accepted'">
          <div class="w-full py-2.5 px-3 rounded-lg bg-[#302e2b] border border-[#45423d] text-center text-xs font-bold text-white/80 tabular-nums">
            {{ t.roundOver.rematchWaiting(acceptedCount, players.length) }}
          </div>
          <button
            type="button"
            class="btn-secondary w-full py-2 rounded-lg text-xs font-bold cursor-pointer"
            @click="emit('voteRematch', 'cancel')"
          >
            {{ t.roundOver.cancelRematch }}
          </button>
        </template>

        <template v-else-if="incomingRequester">
          <div class="flex gap-2">
            <button
              type="button"
              class="btn-play flex-1 py-3 rounded-lg text-sm font-extrabold cursor-pointer"
              @click="emit('voteRematch', 'accepted')"
            >
              {{ t.roundOver.acceptRematch }}
            </button>
            <button
              type="button"
              class="btn-secondary px-4 py-3 rounded-lg text-sm font-bold cursor-pointer"
              @click="emit('voteRematch', 'declined')"
            >
              {{ t.roundOver.declineRematch }}
            </button>
          </div>
        </template>

        <button
          v-else
          type="button"
          class="btn-play w-full py-3 rounded-lg text-base font-extrabold cursor-pointer"
          @click="emit('voteRematch', 'accepted')"
        >
          {{ t.roundOver.requestRematch }}
        </button>

        <button
          type="button"
          class="w-full py-1.5 text-xs font-medium text-white/60 hover:text-white cursor-pointer"
          @click="emit('goHome')"
        >
          {{ t.roundOver.goHome }}
        </button>
      </div>
    </div>
  </div>
</template>
