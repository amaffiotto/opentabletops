<script setup lang="ts">
defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  cancel: [];
  forfeitStay: [];
  forfeitLeave: [];
}>();
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
    @click.self="emit('cancel')"
  >
    <div class="w-full max-w-sm bg-[#262421] border border-[#3d3a36] rounded-2xl p-6 shadow-2xl">
      <h2 class="text-lg font-extrabold text-white tracking-tight">
        Uscire dalla partita?
      </h2>
      <p class="text-sm text-white/75 mt-2 leading-relaxed">
        Se esci mentre la mano è in corso perderai automaticamente e la vittoria verrà assegnata all’altro giocatore.
      </p>

      <div class="mt-5 flex flex-col gap-2.5">
        <button
          type="button"
          class="btn-play w-full py-2.5 rounded-lg text-sm font-bold cursor-pointer"
          @click="emit('cancel')"
        >
          Continua a giocare
        </button>

        <button
          type="button"
          class="btn-secondary w-full py-2.5 rounded-lg text-sm font-bold cursor-pointer"
          @click="emit('forfeitStay')"
        >
          Arrenditi e resta nella stanza
        </button>

        <button
          type="button"
          class="btn-discard w-full py-2.5 rounded-lg text-sm font-bold cursor-pointer"
          @click="emit('forfeitLeave')"
        >
          Esci alla home (sconfitta)
        </button>
      </div>
    </div>
  </div>
</template>
