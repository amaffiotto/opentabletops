<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import { useI18n } from '../i18n';
import type { ChatMessage } from '../network/protocol';

const props = defineProps<{
  open: boolean;
  messages: ChatMessage[];
  myPeerId: string;
}>();

const emit = defineEmits<{
  send: [text: string];
  close: [];
}>();

const { t } = useI18n();
const draft = ref('');
const listEl = ref<HTMLElement | null>(null);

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
      void scrollToBottom();
    }
  },
);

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

/** Submits the current draft message and clears the input field. */
function handleSubmit(): void {
  const text = draft.value.trim();
  if (!text) {
    return;
  }
  emit('send', text);
  draft.value = '';
}

/** Sends a quick-reaction chip immediately with one tap. */
function handleQuickChip(chip: string): void {
  emit('send', chip);
}
</script>

<template>
  <div
    v-if="open"
    class="xl:hidden fixed inset-0 bg-black/45 z-40"
    @click="emit('close')"
  />

  <aside
    v-if="open"
    :aria-label="t.chat.title"
    class="fixed inset-y-0 right-0 w-[300px] max-w-[88vw] z-50 xl:static xl:z-auto xl:w-[270px] xl:h-dvh shrink-0 bg-[#262421] border-l border-[#3a3733] flex flex-col shadow-2xl xl:shadow-none"
  >
    <header class="h-11 px-3 border-b border-[#3a3733] flex items-center justify-between shrink-0">
      <h2 class="text-sm font-extrabold text-white tracking-tight">{{ t.chat.title }}</h2>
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

    <div class="shrink-0 p-2.5 border-t border-[#3a3733] space-y-2 bg-[#23211e]">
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
          v-model="draft"
          type="text"
          maxlength="200"
          :placeholder="t.chat.placeholder"
          class="flex-1 min-w-0 px-2.5 py-2 rounded-md bg-[#302e2b] border border-[#45423d] focus:border-[#81b64c] focus:outline-none text-xs text-white placeholder:text-white/35"
        />
        <button
          type="submit"
          :disabled="!draft.trim()"
          class="btn-play px-3 py-2 rounded-md text-xs font-bold cursor-pointer shrink-0"
        >
          {{ t.chat.send }}
        </button>
      </form>
    </div>
  </aside>
</template>
