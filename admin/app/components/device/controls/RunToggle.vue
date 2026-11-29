<script setup lang="ts">
defineProps<{
  running: boolean
  disabled: boolean
}>()
const emit = defineEmits<{
  change: [command: 'start' | 'stop']
}>()
</script>

<template>
  <div class="control-row toggle-row" aria-label="Motor run state">
    <button type="button" :class="{ on: running }" :disabled="disabled" @click="emit('change', 'start')">
      Start
    </button>
    <button type="button" :class="{ on: !running }" :disabled="disabled" @click="emit('change', 'stop')">
      Stop
    </button>
  </div>
</template>