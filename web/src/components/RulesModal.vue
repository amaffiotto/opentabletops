<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from '../i18n';
import { buildBugReportMailto } from '../utils/bugReport';

const props = withDefaults(
  defineProps<{
    open: boolean;
    bugContext?: string;
  }>(),
  {
    bugContext: 'in-game',
  },
);

const emit = defineEmits<{
  close: [];
}>();

const { t } = useI18n();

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
      <div class="flex items-center justify-between mb-4">
        <h2 class="text-lg font-extrabold text-white">{{ t.rulesModal.title }}</h2>
        <button
          type="button"
          class="text-white/60 hover:text-white text-lg font-bold px-2 cursor-pointer"
          @click="emit('close')"
        >
          ×
        </button>
      </div>

      <div class="space-y-3 text-sm text-white/80 leading-relaxed">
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
