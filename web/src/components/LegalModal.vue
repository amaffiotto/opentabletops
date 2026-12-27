<script setup lang="ts">
import { useI18n } from '../i18n';

export type LegalTab = 'privacy' | 'terms';

defineProps<{
  open: boolean;
  activeTab: LegalTab;
}>();

const emit = defineEmits<{
  close: [];
  'update:activeTab': [tab: LegalTab];
}>();

const { t } = useI18n();
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
    @click.self="emit('close')"
  >
    <div class="w-full max-w-lg bg-[#23211e] border border-[#383530] rounded-xl p-5 sm:p-6 shadow-xl flex flex-col max-h-[82vh]">
      <div class="flex items-center justify-between gap-2 mb-3 shrink-0">
        <div class="flex items-center gap-1.5" role="tablist">
          <button
            type="button"
            role="tab"
            :aria-selected="activeTab === 'privacy'"
            :class="[
              'px-3 py-1.5 rounded-md text-xs sm:text-sm font-bold cursor-pointer transition-colors',
              activeTab === 'privacy'
                ? 'bg-[#34312d] text-white'
                : 'text-white/55 hover:text-white',
            ]"
            @click="emit('update:activeTab', 'privacy')"
          >
            {{ t.legal.privacyTab }}
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="activeTab === 'terms'"
            :class="[
              'px-3 py-1.5 rounded-md text-xs sm:text-sm font-bold cursor-pointer transition-colors',
              activeTab === 'terms'
                ? 'bg-[#34312d] text-white'
                : 'text-white/55 hover:text-white',
            ]"
            @click="emit('update:activeTab', 'terms')"
          >
            {{ t.legal.termsTab }}
          </button>
        </div>
        <button
          type="button"
          class="text-white/60 hover:text-white text-lg font-bold px-2 cursor-pointer"
          @click="emit('close')"
        >
          ×
        </button>
      </div>

      <div class="overflow-y-auto pr-1 space-y-3 text-xs sm:text-sm text-white/78 leading-relaxed hand-scroll">
        <template v-if="activeTab === 'privacy'">
          <p class="text-white/55 text-xs">{{ t.legal.updatedAt }}</p>
          <section v-for="item in t.legal.privacySections" :key="item.heading" class="space-y-1">
            <h3 class="text-sm font-bold text-white">{{ item.heading }}</h3>
            <p>{{ item.body }}</p>
          </section>
        </template>

        <template v-else>
          <p class="text-white/55 text-xs">{{ t.legal.updatedAt }}</p>
          <section v-for="item in t.legal.termsSections" :key="item.heading" class="space-y-1">
            <h3 class="text-sm font-bold text-white">{{ item.heading }}</h3>
            <p>{{ item.body }}</p>
          </section>
        </template>
      </div>

      <button
        type="button"
        class="btn-secondary w-full mt-4 py-2.5 rounded-lg text-sm font-bold cursor-pointer shrink-0"
        @click="emit('close')"
      >
        {{ t.rulesModal.close }}
      </button>
    </div>
  </div>
</template>
