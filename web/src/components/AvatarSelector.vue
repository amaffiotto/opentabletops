<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from '../i18n';
import { AVATAR_CATALOG, nextAvatarId, resolveAvatarSrc } from '../utils/avatars';

const props = defineProps<{
  modelValue: string;
  compact?: boolean;
}>();

const emit = defineEmits<{
  'update:modelValue': [avatarId: string];
}>();

const { t } = useI18n();

const currentSrc = computed(() => resolveAvatarSrc(props.modelValue));
const currentLabel = computed(
  () => AVATAR_CATALOG.find((item) => item.id === props.modelValue)?.label ?? 'Avatar',
);

/** Selects a specific avatar from the placeholder catalog. */
function selectAvatar(id: string): void {
  emit('update:modelValue', id);
}

/** Cycles forward to the next avatar in the catalog. */
function cycleAvatar(): void {
  emit('update:modelValue', nextAvatarId(props.modelValue));
}
</script>

<template>
  <div class="flex flex-col items-center gap-3.5">
    <div v-if="!compact" class="relative">
      <img
        :src="currentSrc"
        :alt="currentLabel"
        class="w-24 h-24 rounded-2xl object-cover ring-3 ring-[#81b64c] shadow-lg bg-[#262421]"
      />
      <button
        type="button"
        :title="t.lobby.changeAvatar"
        :aria-label="t.lobby.changeAvatar"
        class="absolute -bottom-1.5 -right-1.5 w-8 h-8 rounded-full bg-[#3c3a37] hover:bg-[#4e4b47] border-2 border-[#262421] text-white flex items-center justify-center shadow cursor-pointer transition-colors"
        @click="cycleAvatar"
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M21 12a9 9 0 1 1-2.64-6.36" />
          <polyline points="21 3 21 9 15 9" />
        </svg>
      </button>
    </div>

    <div
      :class="[
        'grid gap-2',
        compact ? 'grid-cols-6' : 'grid-cols-6 w-full max-w-[300px]',
      ]"
    >
      <button
        v-for="option in AVATAR_CATALOG"
        :key="option.id"
        type="button"
        :title="option.label"
        :aria-label="option.label"
        :aria-pressed="modelValue === option.id"
        :class="[
          'rounded-lg overflow-hidden transition-transform cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#81b64c]',
          modelValue === option.id
            ? 'ring-2 ring-[#81b64c] scale-105'
            : 'ring-1 ring-white/10 opacity-75 hover:opacity-100',
        ]"
        @click="selectAvatar(option.id)"
      >
        <img
          :src="option.src"
          :alt="option.label"
          class="w-full aspect-square object-cover block"
        />
      </button>
    </div>
  </div>
</template>
