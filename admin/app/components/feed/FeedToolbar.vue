<script setup lang="ts">
defineProps<{
  title: string
  paused: boolean
}>()
const emit = defineEmits<{
  clear: []
  download: []
  'update:paused': [paused: boolean]
}>()

function updatePaused(event: Event): void {
  emit('update:paused', (event.target as HTMLInputElement).checked)
}
</script>

<template>
  <header class="feed-toolbar">
    <h2>{{ title }}</h2>
    <button type="button" @click="emit('clear')">Clear</button>
    <button type="button" @click="emit('download')">Download JSON</button>
    <label>
      <input type="checkbox" :checked="paused" @change="updatePaused">
      Pause
    </label>
  </header>
</template>