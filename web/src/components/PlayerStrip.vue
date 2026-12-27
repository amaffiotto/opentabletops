<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from '../i18n';
import type { PresenceStatus } from '../network/protocol';
import type { PublicPlayerState } from '../types/scala40';
import { resolveAvatarSrc } from '../utils/avatars';

const props = withDefaults(
  defineProps<{
    player: PublicPlayerState;
    isCurrentTurn: boolean;
    isViewing: boolean;
    presence?: PresenceStatus;
    scoringEnabled?: boolean;
    pointLimit?: number | null;
  }>(),
  {
    presence: 'online',
    scoringEnabled: false,
    pointLimit: null,
  },
);

const { t } = useI18n();
const avatarSrc = computed(() => resolveAvatarSrc(props.player.avatar));

const presenceLabel = computed(() => {
  if (props.presence === 'away') {
    return t.value.strip.away;
  }
  if (props.presence === 'offline') {
    return t.value.strip.offline;
  }
  return t.value.strip.online;
});

const presenceDotClass = computed(() => {
  if (props.presence === 'away') {
    return 'bg-[#e5a93c]';
  }
  if (props.presence === 'offline') {
    return 'bg-[#d65a4a]';
  }
  return 'bg-[#81b64c]';
});

const streakBadge = computed(() => {
  if (props.player.streak >= 2) {
    return t.value.strip.winStreak(props.player.streak);
  }
  if (props.player.streak <= -2) {
    return t.value.strip.lossStreak(Math.abs(props.player.streak));
  }
  return null;
});
</script>

<template>
  <div
    :class="[
      'flex items-center justify-between gap-2.5 px-2.5 py-1.5 rounded-lg transition-colors',
      isCurrentTurn ? 'bg-[#262421] ring-1 ring-[#81b64c]/40' : 'bg-[#262421]/50',
      player.eliminated ? 'opacity-65' : '',
    ]"
  >
    <div class="flex items-center gap-2 min-w-0">
      <div class="relative shrink-0">
        <img
          :src="avatarSrc"
          :alt="player.name"
          :class="[
            'w-8 h-8 sm:w-9 sm:h-9 rounded-md object-cover select-none bg-[#1f1d1b]',
            isCurrentTurn ? 'ring-2 ring-[#81b64c]' : 'ring-1 ring-white/10',
          ]"
        />
        <span
          :title="presenceLabel"
          :aria-label="presenceLabel"
          :class="[
            'absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[#262421]',
            presenceDotClass,
          ]"
        />
      </div>

      <div class="flex flex-col min-w-0 leading-tight">
        <div class="flex items-center gap-1.5 min-w-0">
          <span class="text-xs sm:text-sm font-bold text-white truncate">{{ player.name }}</span>
          <span v-if="isViewing" class="text-[10px] sm:text-[11px] font-medium text-white/45 shrink-0">
            {{ t.strip.you }}
          </span>
          <span
            v-if="!isViewing && presence === 'offline'"
            class="text-[10px] font-semibold px-1.5 py-0 rounded bg-red-950/70 text-red-300 border border-red-500/40 shrink-0"
          >
            {{ t.strip.offline }}
          </span>
          <span
            v-else-if="!isViewing && presence === 'away'"
            class="text-[10px] font-semibold px-1.5 py-0 rounded bg-amber-950/70 text-amber-200 border border-amber-500/40 shrink-0"
          >
            {{ t.strip.away }}
          </span>
          <span
            v-if="player.eliminated"
            class="text-[10px] font-semibold px-1.5 py-0 rounded bg-red-950/70 text-red-300 shrink-0"
          >
            {{ t.strip.eliminated }}
          </span>
          <span
            v-else-if="player.has_opened"
            class="text-[10px] sm:text-[11px] font-semibold text-[#95c95e] shrink-0"
          >
            {{ t.strip.opened }}
          </span>
        </div>

        <div class="flex items-center gap-2 text-[10px] sm:text-xs text-white/50 tabular-nums">
          <span>{{ t.strip.winLoss(player.wins, player.losses) }}</span>
          <span
            v-if="scoringEnabled"
            :class="[
              'font-semibold',
              player.eliminated ? 'text-red-300' : 'text-white/75',
            ]"
          >
            {{ t.strip.points(player.total_points, pointLimit) }}
          </span>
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
      {{ t.strip.cardCount(player.hand_count) }}
    </div>
  </div>
</template>
