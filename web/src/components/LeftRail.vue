<script setup lang="ts">
import SuitIcon from './SuitIcon.vue';

defineProps<{
  inRoomOrGame: boolean;
}>();

const emit = defineEmits<{
  openRules: [];
  startLocalPractice: [];
  leaveTable: [];
}>();
</script>

<template>
  <nav
    class="bg-[#262421] border-b lg:border-b-0 lg:border-r border-[#3a3733] lg:w-[172px] shrink-0 flex lg:flex-col items-center lg:items-stretch justify-between px-3 py-2.5 lg:py-4 lg:px-2.5 gap-2"
  >
    <div class="flex lg:flex-col items-center lg:items-stretch gap-3 lg:gap-5">
      <button
        type="button"
        class="flex items-center gap-2 px-1.5 py-1 rounded text-left hover:bg-white/5 cursor-pointer"
        @click="inRoomOrGame ? emit('leaveTable') : undefined"
      >
        <span class="w-7 h-7 rounded-md bg-[#81b64c] text-white flex items-center justify-center shrink-0 shadow-sm">
          <SuitIcon suit="spades" :size="16" />
        </span>
        <span class="font-extrabold text-[15px] tracking-tight text-white leading-tight">
          opentabletop.gg
        </span>
      </button>

      <div class="hidden lg:flex flex-col gap-1">
        <div class="flex items-center justify-between px-2.5 py-2 rounded-md bg-[#302e2b] text-white text-sm font-semibold">
          <span>Scala 40</span>
          <span class="w-2 h-2 rounded-full bg-[#81b64c]" />
        </div>
        <div class="flex items-center justify-between px-2.5 py-2 rounded-md text-white/35 text-sm font-medium select-none">
          <span>Poker</span>
          <span class="text-[11px] text-white/30">Presto</span>
        </div>
        <div class="flex items-center justify-between px-2.5 py-2 rounded-md text-white/35 text-sm font-medium select-none">
          <span>Scopa</span>
          <span class="text-[11px] text-white/30">Presto</span>
        </div>
      </div>
    </div>

    <div class="flex lg:flex-col items-center lg:items-stretch gap-1.5">
      <button
        v-if="!inRoomOrGame"
        type="button"
        class="px-2.5 py-1.5 rounded-md text-xs lg:text-sm font-medium text-white/70 hover:text-white hover:bg-white/5 text-left whitespace-nowrap cursor-pointer"
        @click="emit('startLocalPractice')"
      >
        Prova locale
      </button>
      <button
        type="button"
        class="px-2.5 py-1.5 rounded-md text-xs lg:text-sm font-medium text-white/70 hover:text-white hover:bg-white/5 text-left whitespace-nowrap cursor-pointer"
        @click="emit('openRules')"
      >
        Regole
      </button>
      <button
        v-if="inRoomOrGame"
        type="button"
        class="px-2.5 py-1.5 rounded-md text-xs lg:text-sm font-medium text-white/60 hover:text-red-300 hover:bg-white/5 text-left whitespace-nowrap cursor-pointer"
        @click="emit('leaveTable')"
      >
        Esci dal tavolo
      </button>
    </div>
  </nav>
</template>
