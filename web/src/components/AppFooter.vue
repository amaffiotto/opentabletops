<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from '../i18n';
import { buildBugReportMailto } from '../utils/bugReport';
import type { LegalTab } from './LegalModal.vue';

const props = withDefaults(
  defineProps<{
    context?: string;
  }>(),
  {
    context: 'home',
  },
);

const emit = defineEmits<{
  openLegal: [tab: LegalTab];
}>();

const { t } = useI18n();

const bugMailto = computed(() =>
  buildBugReportMailto(t.value.footer.bugSubject, t.value.footer.bugBody(props.context)),
);
</script>

<template>
  <footer
    class="w-full max-w-[920px] mx-auto shrink-0 home-footer border-t border-white/[0.06] flex flex-wrap items-center justify-center gap-x-3 sm:gap-x-4 gap-y-1 text-[11px] sm:text-xs text-white/45"
  >
    <span>
      {{ t.footer.madeByPrefix }}<a
        href="https://amaffiotto.dev"
        target="_blank"
        rel="noopener noreferrer"
        class="font-semibold text-white/70 hover:text-white transition-colors"
      >amaffiotto.dev</a>{{ t.footer.madeBySuffix }}
    </span>
    <a
      href="https://www.instagram.com/ninaconlaennee/"
      target="_blank"
      rel="noopener noreferrer"
      class="hover:text-white/80 transition-colors"
    >
      {{ t.footer.artworkBy }}
    </a>
    <a
      :href="bugMailto"
      class="hover:text-white/80 underline underline-offset-2 transition-colors"
    >
      {{ t.footer.reportBug }}
    </a>
    <button
      type="button"
      class="hover:text-white/80 transition-colors cursor-pointer"
      @click="emit('openLegal', 'privacy')"
    >
      {{ t.legal.privacyLink }}
    </button>
    <button
      type="button"
      class="hover:text-white/80 transition-colors cursor-pointer"
      @click="emit('openLegal', 'terms')"
    >
      {{ t.legal.termsLink }}
    </button>
    <a
      href="https://github.com/amaffiotto/opentabletops"
      target="_blank"
      rel="noopener noreferrer"
      class="hover:text-white/80 transition-colors"
    >
      {{ t.footer.github }}
    </a>
  </footer>
</template>
