<script setup lang="ts">
defineProps<{
  visible: boolean;
  title: string;
  subtitle: string;
}>();
</script>

<template>
  <Transition name="turn-banner">
    <div
      v-if="visible"
      role="status"
      aria-live="polite"
      class="pointer-events-none absolute inset-x-0 top-3 sm:top-5 z-30 flex justify-center px-3"
    >
      <div
        class="bg-[#1b2a17]/95 border-2 border-[#81b64c] rounded-xl px-5 py-2.5 text-center shadow-[0_10px_28px_rgba(0,0,0,0.55),0_0_24px_rgba(129,182,76,0.55)]"
      >
        <p class="text-base sm:text-lg font-extrabold text-white tracking-tight leading-tight">
          {{ title }}
        </p>
        <p class="text-xs font-semibold text-[#c9eba4] mt-0.5">
          {{ subtitle }}
        </p>
      </div>
    </div>
  </Transition>
</template>
