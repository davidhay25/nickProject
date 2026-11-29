<script setup lang="ts">
import { shallowRef, watch } from 'vue'

const props = defineProps<{
  speed: number
  max: number
  disabled: boolean
}>()
const emit = defineEmits<{
  commit: [value: number]
}>()

const value = shallowRef(props.speed)
const dragging = shallowRef(false)

watch(() => props.speed, (speed) => {
  if (!dragging.value) {
    value.value = speed
  }
})

function update(event: Event): void {
  dragging.value = true
  value.value = Number((event.target as HTMLInputElement).value)
}

function commit(event: Event): void {
  const speed = Number((event.target as HTMLInputElement).value)
  dragging.value = false
  value.value = speed
  emit('commit', speed)
}
</script>

<template>
  <label class="control-row speed-control">
    <span>Speed</span>
    <input
      type="range"
      min="0"
      :max="max"
      step="0.5"
      :value="value"
      :disabled="disabled"
      aria-label="Speed in RPM"
      @input="update"
      @change="commit"
    >
    <output>{{ value }}</output>
    <span>rpm</span>
  </label>
</template>