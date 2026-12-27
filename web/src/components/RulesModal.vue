<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from '../i18n';
import { buildBugReportMailto } from '../utils/bugReport';
import UiIcon from './UiIcon.vue';

const props = withDefaults(
  defineProps<{
    open: boolean;
    gameType?: 'scala40' | 'blackjack';
    bugContext?: string;
  }>(),
  {
    gameType: 'scala40',
    bugContext: 'in-game',
  },
);

const emit = defineEmits<{
  close: [];
}>();

const { t } = useI18n();
const selectedGame = ref<'scala40' | 'blackjack'>(props.gameType);

watch(
  () => [props.open, props.gameType] as const,
  ([isOpen, nextGame]) => {
    if (isOpen) {
      selectedGame.value = nextGame;
    }
  },
);

const isBlackjack = computed(() => selectedGame.value === 'blackjack');

const bugMailto = computed(() =>
  buildBugReportMailto(t.value.footer.bugSubject, t.value.footer.bugBody(props.bugContext)),
);
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
    @click.self="emit('close')"
  >
    <div class="w-full max-w-md bg-[#262421] border border-[#3d3a36] rounded-xl p-6 shadow-2xl">
      <div class="flex items-center justify-between mb-3">
        <h2 class="text-lg font-extrabold text-white">
          {{ isBlackjack ? t.rulesModal.blackjack.title : t.rulesModal.title }}
        </h2>
        <button
          type="button"
          :aria-label="t.rulesModal.close"
          class="text-white/60 hover:text-white p-1.5 rounded-md hover:bg-white/5 cursor-pointer"
          @click="emit('close')"
        >
          <UiIcon name="x" :size="16" />
        </button>
      </div>

      <div
        role="tablist"
        class="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#1d1b18] border border-white/[0.06] mb-4"
      >
        <button
          type="button"
          role="tab"
          :aria-selected="!isBlackjack"
          :class="[
            'py-1.5 px-3 rounded-md text-xs font-bold transition-colors cursor-pointer',
            !isBlackjack
              ? 'bg-[#302e2b] text-white shadow'
              : 'text-white/55 hover:text-white',
          ]"
          @click="selectedGame = 'scala40'"
        >
          {{ t.rulesModal.tabScala40 }}
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="isBlackjack"
          :class="[
            'py-1.5 px-3 rounded-md text-xs font-bold transition-colors cursor-pointer',
            isBlackjack
              ? 'bg-[#302e2b] text-white shadow'
              : 'text-white/55 hover:text-white',
          ]"
          @click="selectedGame = 'blackjack'"
        >
          {{ t.rulesModal.tabBlackjack }}
        </button>
      </div>

      <div v-if="isBlackjack" class="space-y-3 text-sm text-white/80 leading-relaxed">
        <p>{{ t.rulesModal.blackjack.p1 }}</p>
        <p>
          <strong class="text-white">{{ t.rulesModal.blackjack.valuesLabel }}</strong>
          {{ t.rulesModal.blackjack.p2 }}
        </p>
        <p>
          <strong class="text-white">{{ t.rulesModal.blackjack.actionsLabel }}</strong>
          {{ t.rulesModal.blackjack.p3 }}
        </p>
        <p>
          <strong class="text-white">{{ t.rulesModal.blackjack.tableLabel }}</strong>
          {{ t.rulesModal.blackjack.p4 }}
        </p>
      </div>

      <div v-else class="space-y-3 text-sm text-white/80 leading-relaxed">
        <p>{{ t.rulesModal.p1 }}</p>
        <p>
          <strong class="text-white">{{ t.rulesModal.openingLabel }}</strong> {{ t.rulesModal.p2 }}
        </p>
        <p>
          <strong class="text-white">{{ t.rulesModal.valuesLabel }}</strong> {{ t.rulesModal.p3 }}
        </p>
        <p>
          <strong class="text-white">{{ t.rulesModal.afterLabel }}</strong> {{ t.rulesModal.p4 }}
        </p>
      </div>

      <button
        type="button"
        class="btn-secondary w-full mt-5 py-2.5 rounded-lg text-sm font-bold cursor-pointer"
        @click="emit('close')"
      >
        {{ t.rulesModal.close }}
      </button>

      <div class="mt-4 pt-3 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/45">
        <span>
          {{ t.footer.madeByPrefix }}<a
            href="https://amaffiotto.dev"
            target="_blank"
            rel="noopener noreferrer"
            class="font-semibold text-white/65 hover:text-white transition-colors"
          >amaffiotto.dev</a>{{ t.footer.madeBySuffix }}
        </span>
        <div class="flex items-center gap-3">
          <a
            :href="bugMailto"
            class="hover:text-white/80 underline underline-offset-2 transition-colors"
          >
            {{ t.footer.reportBug }}
          </a>
          <a
            href="https://github.com/amaffiotto/opentabletops"
            target="_blank"
            rel="noopener noreferrer"
            class="hover:text-white/80 transition-colors"
          >
            {{ t.footer.github }}
          </a>
        </div>
      </div>
    </div>
  </div>
</template>
