<script setup lang="ts">
defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  close: [];
}>();
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
    @click.self="emit('close')"
  >
    <div class="w-full max-w-md bg-[#262421] border border-[#3d3a36] rounded-xl p-6 shadow-2xl">
      <div class="flex items-center justify-between mb-4">
        <h2 class="text-lg font-extrabold text-white">Regole della Scala 40</h2>
        <button
          type="button"
          class="text-white/60 hover:text-white text-lg font-bold px-2 cursor-pointer"
          @click="emit('close')"
        >
          ×
        </button>
      </div>

      <div class="space-y-3 text-sm text-white/80 leading-relaxed">
        <p>
          Si gioca con 2 mazzi francesi e 4 Jolly (108 carte). Ogni giocatore riceve 13 carte; chi scarta l'ultima carta vince il round.
        </p>
        <p>
          <strong class="text-white">Apertura:</strong> per calare la prima volta devi totalizzare almeno 40 punti con uno o più gruppi validi (tris/poker di semi diversi o scale dello stesso seme).
        </p>
        <p>
          <strong class="text-white">Valori:</strong> le figure valgono 10, l'Asso vale 11 nei tris e in Q-K-A oppure 1 in A-2-3. Il Jolly assume il valore della carta che sostituisce.
        </p>
        <p>
          <strong class="text-white">Dopo l'apertura:</strong> puoi pescare dagli scarti, attaccare carte alle combinazioni sul tavolo e recuperare un Jolly sostituendolo con la carta esatta (da rigiocare nello stesso turno).
        </p>
      </div>

      <button
        type="button"
        class="btn-secondary w-full mt-5 py-2.5 rounded-lg text-sm font-bold cursor-pointer"
        @click="emit('close')"
      >
        Chiudi
      </button>
    </div>
  </div>
</template>
