<script setup lang="ts">
import type { Suit } from '../types/scala40';

defineProps<{
  suit: Suit | 'joker';
  size?: number;
}>();
</script>

<template>
  <svg
    :width="size ?? 16"
    :height="size ?? 16"
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
  >
    <!-- Classic French playing-card heart -->
    <path
      v-if="suit === 'hearts'"
      d="M12 21.1C11.4 20.5 4 14.3 2.5 9.6C1.5 6.3 3.7 3.2 7.1 3.2C9.1 3.2 10.9 4.3 12 6.1C13.1 4.3 14.9 3.2 16.9 3.2C20.3 3.2 22.5 6.3 21.5 9.6C20 14.3 12.6 20.5 12 21.1Z"
    />
    <!-- Tapered classic playing-card diamond -->
    <path
      v-else-if="suit === 'diamonds'"
      d="M12 1.8C13.9 5.5 16.8 9.2 20.6 12C16.8 14.8 13.9 18.5 12 22.2C10.1 18.5 7.2 14.8 3.4 12C7.2 9.2 10.1 5.5 12 1.8Z"
    />
    <!-- Sculpted classic playing-card spade -->
    <path
      v-else-if="suit === 'spades'"
      d="M12 1.8C10.5 4.9 4.3 9.2 3.3 13.1C2.7 15.6 4.4 18 7.1 18C9 18 10.6 17 11.3 15.6C11.1 17.8 10.1 20 8.2 21.2V22.2H15.8V21.2C13.9 20 12.9 17.8 12.7 15.6C13.4 17 15 18 16.9 18C19.6 18 21.3 15.6 20.7 13.1C19.7 9.2 13.5 4.9 12 1.8Z"
    />
    <!-- Traditional trefoil playing-card club -->
    <path
      v-else-if="suit === 'clubs'"
      d="M12 2.2C9.5 2.2 7.5 4.2 7.5 6.7C7.5 7.7 7.8 8.6 8.4 9.3C7.8 9 7.1 8.8 6.4 8.8C3.9 8.8 1.9 10.8 1.9 13.2C1.9 15.6 3.9 17.5 6.4 17.5C8.5 17.5 10.3 16.2 11.1 14.5C11.1 17.1 10.2 19.8 8.2 21.2V22.2H15.8V21.2C13.8 19.8 12.9 17.1 12.9 14.5C13.7 16.2 15.5 17.5 17.6 17.5C20.1 17.5 22.1 15.6 22.1 13.2C22.1 10.8 20.1 8.8 17.6 8.8C16.9 8.8 16.2 9 15.6 9.3C16.2 8.6 16.5 7.7 16.5 6.7C16.5 4.2 14.5 2.2 12 2.2Z"
    />
    <!-- Authentic three-point jester cap emblem for Joker -->
    <g v-else>
      <circle cx="3.2" cy="7.2" r="1.9" />
      <circle cx="12" cy="4.2" r="2" />
      <circle cx="20.8" cy="7.2" r="1.9" />
      <path d="M5.2 18.2L4.2 9.4C6.6 10.2 8.5 11.8 9.8 14L12 6.8L14.2 14C15.5 11.8 17.4 10.2 19.8 9.4L18.8 18.2H5.2Z" />
      <rect x="4.5" y="19.3" width="15" height="2.4" rx="1.2" />
    </g>
  </svg>
</template>
