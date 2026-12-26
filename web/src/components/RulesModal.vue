<script setup lang="ts">
import { useI18n } from '../i18n';

defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  close: [];
}>();

const { t } = useI18n();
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
    </div>
  </div>
</template>
