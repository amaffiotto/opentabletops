<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useI18n } from '../i18n';
import { MAX_CHAT_LENGTH, type ChatMessage } from '../network/protocol';

const props = withDefaults(
  defineProps<{
    open: boolean;
    messages: ChatMessage[];
    myPeerId: string;
    unreadCount?: number;
  }>(),
  {
    unreadCount: 0,
  },
);

const emit = defineEmits<{
  send: [text: string];
  close: [];
  toggle: [];
}>();

const { t } = useI18n();
const draft = ref('');
const listEl = ref<HTMLElement | null>(null);
const inputEl = ref<HTMLInputElement | null>(null);

const charCountClass = computed(() => {
  if (draft.value.length >= MAX_CHAT_LENGTH) {
    return 'text-red-300 font-bold';
  }
  if (draft.value.length >= MAX_CHAT_LENGTH - 25) {
    return 'text-[#f3d492] font-semibold';
  }
  return 'text-white/40';
});

watch(
  () => props.messages.length,
  () => {
    void scrollToBottom();
  },
);

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      void focusAndScroll();
    }
  },
);

/** Scrolls to the newest message and focuses the input on desktop when the sidebar opens. */
async function focusAndScroll(): Promise<void> {
  await scrollToBottom();
  if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
    inputEl.value?.focus();
  }
}

/** Scrolls the chat transcript smoothly to the most recent message. */
async function scrollToBottom(): Promise<void> {
  await nextTick();
  if (listEl.value) {
    listEl.value.scrollTop = listEl.value.scrollHeight;
  }
}

/** Formats a Unix timestamp in milliseconds as `HH:MM`. */
function formatTime(ts: number): string {
  const date = new Date(ts);
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/** Submits the current draft message capped at `MAX_CHAT_LENGTH` and clears the input. */
function handleSubmit(): void {
  const text = draft.value.trim().slice(0, MAX_CHAT_LENGTH);
  if (!text) {
    return;
  }
  emit('send', text);
  draft.value = '';
}

/** Sends a quick-reaction chip immediately with one tap. */
function handleQuickChip(chip: string): void {
  emit('send', chip.slice(0, MAX_CHAT_LENGTH));
}
</script>

<template>
  <button
    v-if="!open"
    type="button"
    :title="t.chat.openChat"
    :aria-label="t.chat.openChat"
    class="hidden sm:flex fixed right-0 top-1/2 -translate-y-1/2 z-30 flex-col items-center gap-1.5 py-3 px-1.5 rounded-l-xl bg-[#262421]/95 hover:bg-[#302e2b] border border-r-0 border-[#3f3c37] text-white/75 hover:text-white shadow-lg cursor-pointer transition-colors"
    @click="emit('toggle')"
  >
    <span class="relative">
      <svg
        width="16"
        height="16"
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
      <span
        v-if="unreadCount > 0"
        class="absolute -top-2 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-[#81b64c] text-[#11200a] text-[9px] font-extrabold leading-4 text-center tabular-nums"
      >
        {{ unreadCount > 9 ? '9+' : unreadCount }}
      </span>
    </span>
    <kbd class="px-1 py-0.5 rounded bg-black/35 border border-white/15 text-[9px] font-bold text-white/60 leading-none">
      C
    </kbd>
  </button>

  <div
    v-if="open"
    class="xl:hidden fixed inset-0 bg-black/45 z-40"
    @click="emit('close')"
  />

  <aside
    v-if="open"
    :aria-label="t.chat.title"
    class="fixed inset-y-0 right-0 w-[300px] max-w-[88vw] z-50 xl:static xl:z-auto xl:w-[276px] xl:h-dvh shrink-0 bg-[#262421] border-l border-[#3a3733] flex flex-col shadow-2xl xl:shadow-none"
  >
    <header class="h-11 px-3 border-b border-[#3a3733] flex items-center justify-between gap-2 shrink-0">
      <div class="flex items-center gap-2 min-w-0">
        <h2 class="text-sm font-extrabold text-white tracking-tight">{{ t.chat.title }}</h2>
        <kbd class="hidden sm:inline-block px-1.5 py-0.5 rounded bg-black/30 border border-white/10 text-[9px] font-bold text-white/45 leading-none">
          C / Esc
        </kbd>
      </div>
      <button
        type="button"
        :aria-label="t.chat.close"
        class="px-2 py-1 rounded text-xs font-bold text-white/60 hover:text-white hover:bg-white/5 cursor-pointer"
        @click="emit('close')"
      >
        ×
      </button>
    </header>

    <div
      ref="listEl"
      class="flex-1 min-h-0 overflow-y-auto px-3 py-2.5 space-y-2 hand-scroll"
    >
      <p
        v-if="messages.length === 0"
        class="text-xs text-white/40 text-center pt-6 px-2 leading-relaxed"
      >
        {{ t.chat.empty }}
      </p>

      <div
        v-for="msg in messages"
        :key="msg.id"
        class="flex items-start justify-between gap-2 text-xs leading-snug break-words"
      >
        <p class="min-w-0">
          <span
            :class="[
              'font-bold mr-1',
              msg.sender_id === myPeerId ? 'text-[#a9da78]' : 'text-white',
            ]"
          >
            {{ msg.sender_name }}:
          </span>
          <span class="text-white/80">{{ msg.text }}</span>
        </p>
        <span class="text-[10px] text-white/30 tabular-nums shrink-0 mt-0.5">
          {{ formatTime(msg.timestamp) }}
        </span>
      </div>
    </div>

    <div class="shrink-0 p-2.5 border-t border-[#3a3733] space-y-1.5 bg-[#23211e]">
      <div class="flex items-center gap-1 overflow-x-auto no-scrollbar">
        <button
          v-for="chip in t.chat.quickChips"
          :key="chip"
          type="button"
          class="px-2 py-1 rounded-md bg-[#302e2b] hover:bg-[#3d3a36] border border-[#3d3a36] text-[11px] font-semibold text-white/85 whitespace-nowrap cursor-pointer"
          @click="handleQuickChip(chip)"
        >
          {{ chip }}
        </button>
      </div>

      <form class="flex gap-1.5" @submit.prevent="handleSubmit">
        <input
          ref="inputEl"
          v-model="draft"
          type="text"
          :maxlength="MAX_CHAT_LENGTH"
          :placeholder="t.chat.placeholder"
          class="flex-1 min-w-0 px-2.5 py-2 rounded-md bg-[#302e2b] border border-[#45423d] focus:border-[#81b64c] focus:outline-none text-base sm:text-xs text-white placeholder:text-white/35"
          @keydown.esc.stop="emit('close')"
        />
        <button
          type="submit"
          :disabled="!draft.trim()"
          class="btn-play px-3 py-2 rounded-md text-xs font-bold cursor-pointer shrink-0"
        >
          {{ t.chat.send }}
        </button>
      </form>

      <div class="flex items-center justify-between text-[10px] px-0.5">
        <span class="hidden sm:inline text-white/30">{{ t.chat.shortcutHint }}</span>
        <span :class="['tabular-nums ml-auto', charCountClass]">
          {{ draft.length }}/{{ MAX_CHAT_LENGTH }}
        </span>
      </div>
    </div>
  </aside>
</template>
