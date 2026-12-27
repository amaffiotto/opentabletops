<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from '../i18n';

const props = defineProps<{
  activeGame: 'scala40' | 'blackjack';
  inRoomOrGame: boolean;
  roomCode: string | null;
  hasDirectP2p: boolean;
  soundMuted: boolean;
  chatOpen: boolean;
  unreadChatCount: number;
}>();

const emit = defineEmits<{
  selectGame: [game: 'scala40' | 'blackjack'];
  requestHome: [];
  openRules: [];
  toggleMute: [];
  toggleChat: [];
}>();

const { locale, t, toggleLocale } = useI18n();
const copied = ref(false);

/** Copies the active invite link for quick sharing or rejoining. */
async function copyRoomLink(): Promise<void> {
  if (!props.roomCode || props.roomCode === 'BOTS') {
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
    class="bg-[#262421] border-b lg:border-b-0 lg:border-r border-[#3a3733] h-10 lg:h-auto lg:w-[168px] shrink-0 flex lg:flex-col items-center lg:items-stretch justify-between px-2.5 lg:py-4 lg:px-2.5 gap-2"
  >
    <div class="flex lg:flex-col items-center lg:items-stretch gap-1.5 sm:gap-2 lg:gap-5 min-w-0">
      <button
        type="button"
        class="flex lg:flex-col items-center justify-center gap-1.5 lg:gap-1 px-1 py-1 rounded text-left lg:text-center hover:bg-white/5 cursor-pointer shrink-0"
        @click="emit('requestHome')"
      >
        <img
          src="/logo-crab-icon.png"
          alt=""
          class="w-7 h-5 lg:w-11 lg:h-8 object-contain shrink-0 select-none"
        />
        <span class="hidden sm:inline font-extrabold text-xs sm:text-sm lg:text-[13px] tracking-tight text-white leading-tight whitespace-nowrap">
          OpenTableTops
        </span>
      </button>

      <div class="flex lg:hidden items-center gap-0.5 bg-[#1b1a18] border border-[#3a3733] p-0.5 rounded-md shrink-0">
        <button
          type="button"
          :class="[
            'px-2 py-0.5 rounded text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap',
            activeGame === 'scala40'
              ? 'bg-[#302e2b] text-white'
              : 'text-white/50 hover:text-white',
          ]"
          @click="emit('selectGame', 'scala40')"
        >
          Scala 40
        </button>
        <button
          type="button"
          :class="[
            'px-2 py-0.5 rounded text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap',
            activeGame === 'blackjack'
              ? 'bg-[#173026] text-[#4ade80]'
              : 'text-white/50 hover:text-white',
          ]"
          @click="emit('selectGame', 'blackjack')"
        >
          {{ t.rail.blackjack }}
        </button>
      </div>

      <div class="hidden lg:flex flex-col gap-1">
        <button
          type="button"
          :class="[
            'flex items-center justify-between px-2.5 py-2 rounded-md text-sm font-semibold cursor-pointer transition-colors',
            activeGame === 'scala40'
              ? 'bg-[#302e2b] text-white'
              : 'text-white/65 hover:text-white hover:bg-white/5',
          ]"
          @click="emit('selectGame', 'scala40')"
        >
          <span>Scala 40</span>
          <span
            v-if="activeGame === 'scala40'"
            class="w-2 h-2 rounded-full bg-[#81b64c]"
          />
        </button>
        <button
          type="button"
          :class="[
            'flex items-center justify-between px-2.5 py-2 rounded-md text-sm font-semibold cursor-pointer transition-colors',
            activeGame === 'blackjack'
              ? 'bg-[#142a22] text-[#4ade80]'
              : 'text-white/65 hover:text-white hover:bg-white/5',
          ]"
          @click="emit('selectGame', 'blackjack')"
        >
          <span>{{ t.rail.blackjack }}</span>
          <span
            v-if="activeGame === 'blackjack'"
            class="w-2 h-2 rounded-full bg-[#22c55e]"
          />
        </button>
        <div class="flex items-center justify-between px-2.5 py-2 rounded-md text-white/35 text-sm font-medium select-none">
          <span>Poker</span>
          <span class="text-[11px] text-white/30">{{ t.rail.soon }}</span>
        </div>
        <div class="flex items-center justify-between px-2.5 py-2 rounded-md text-white/35 text-sm font-medium select-none">
          <span>Scopa</span>
          <span class="text-[11px] text-white/30">{{ t.rail.soon }}</span>
        </div>
      </div>

      <div
        v-if="activeGame === 'scala40' && inRoomOrGame && roomCode && roomCode !== 'BOTS'"
        class="hidden lg:flex flex-col gap-1.5 p-2.5 rounded-lg bg-[#201e1c] border border-[#3a3733]"
      >
        <div class="flex items-center justify-between text-xs">
          <span class="text-white/55">{{ t.rail.room }}</span>
          <span class="font-extrabold text-white tracking-wider tabular-nums">{{ roomCode }}</span>
        </div>
        <span class="text-[11px] text-white/50">
          {{ hasDirectP2p ? t.rail.directP2p : t.rail.connected }}
        </span>
        <button
          type="button"
          class="btn-secondary mt-0.5 py-1.5 px-2 rounded text-xs font-semibold cursor-pointer"
          @click="copyRoomLink"
        >
          {{ copied ? t.rail.copied : t.rail.copyLink }}
        </button>
      </div>
    </div>

    <div class="flex lg:flex-col items-center lg:items-stretch gap-1 shrink-0">
      <button
        v-if="activeGame === 'scala40' && inRoomOrGame && roomCode && roomCode !== 'BOTS'"
        type="button"
        class="lg:hidden px-2 py-1 rounded bg-[#302e2b] border border-white/10 text-[11px] font-bold text-white tabular-nums cursor-pointer"
        @click="copyRoomLink"
      >
        {{ copied ? t.rail.copied : roomCode }}
      </button>

      <button
        v-if="inRoomOrGame && roomCode !== 'SOLO' && roomCode !== 'BOTS'"
        type="button"
        :title="t.chat.openChat"
        :aria-label="t.chat.openChat"
        :aria-pressed="chatOpen"
        :class="[
          'relative px-2 lg:px-2.5 py-1.5 rounded-md text-xs lg:text-sm font-medium flex items-center gap-2 cursor-pointer transition-colors',
          chatOpen
            ? 'bg-[#302e2b] text-white'
            : 'text-white/75 hover:text-white hover:bg-white/5',
        ]"
        @click="emit('toggleChat')"
      >
        <svg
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
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
        <span class="hidden lg:inline">{{ t.rail.chat }}</span>
        <span
          v-if="unreadChatCount > 0 && !chatOpen"
          class="ml-auto min-w-[16px] h-4 px-1 rounded-full bg-[#81b64c] text-[#11200a] text-[10px] font-extrabold leading-4 text-center tabular-nums"
        >
          {{ unreadChatCount > 9 ? '9+' : unreadChatCount }}
        </span>
        <kbd
          v-else
          class="hidden lg:inline-flex ml-auto px-1 py-0.5 rounded bg-black/30 border border-white/10 text-[9px] font-bold text-white/45 leading-none"
        >
          C
        </kbd>
      </button>

      <button
        type="button"
        :title="t.rail.switchLangTitle"
        :aria-label="t.rail.switchLangTitle"
        class="px-2 lg:px-2.5 py-1.5 rounded-md text-xs lg:text-sm font-bold text-white/75 hover:text-white hover:bg-white/5 flex items-center gap-2 cursor-pointer"
        @click="toggleLocale"
      >
        <span class="tabular-nums">{{ locale === 'it' ? 'EN' : 'IT' }}</span>
        <span class="hidden lg:inline font-medium text-white/55 text-xs">
          {{ locale === 'it' ? 'English' : 'Italiano' }}
        </span>
      </button>

      <button
        type="button"
        :title="soundMuted ? t.rail.enableSound : t.rail.disableSound"
        :aria-label="soundMuted ? t.rail.enableSound : t.rail.disableSound"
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
        <span class="hidden lg:inline">{{ soundMuted ? t.rail.soundOff : t.rail.soundOn }}</span>
      </button>

      <button
        type="button"
        class="px-2 lg:px-2.5 py-1.5 rounded-md text-xs lg:text-sm font-medium text-white/75 hover:text-white hover:bg-white/5 text-left whitespace-nowrap cursor-pointer"
        @click="emit('openRules')"
      >
        <span class="md:hidden font-bold">?</span>
        <span class="hidden md:inline">{{ t.rail.rules }}</span>
      </button>

      <button
        v-if="inRoomOrGame"
        type="button"
        class="hidden lg:block px-2.5 py-1.5 rounded-md text-sm font-medium text-white/60 hover:text-red-300 hover:bg-white/5 text-left whitespace-nowrap cursor-pointer"
        @click="emit('requestHome')"
      >
        {{ t.rail.leaveTable }}
      </button>
    </div>
  </nav>
</template>
