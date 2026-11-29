<script setup lang="ts">
defineProps<{
  direction: 'cw' | 'ccw'
  disabled: boolean
}>()
const emit = defineEmits<{
  change: [direction: 'cw' | 'ccw']
}>()
</script>

<template>
  <div class="control-row toggle-row" aria-label="Direction">
    <button type="button" :class="{ on: direction === 'cw' }" :disabled="disabled" @click="emit('change', 'cw')">
      Forward
    </button>
    <button type="button" :class="{ on: direction === 'ccw' }" :disabled="disabled" @click="emit('change', 'ccw')">
      Backward
    </button>
  </div>
</template>