<script setup lang="ts">
defineProps<{
  motors: string[]
  selected: string
}>()
const emit = defineEmits<{ select: [motor: string] }>()
</script>

<template>
  <div v-if="motors.length > 1" class="device-tabs motor-selector" role="tablist" aria-label="Motor">
    <button
      v-for="name in motors"
      :key="name"
      type="button"
      role="tab"
      :aria-selected="selected === name"
      :class="{ active: selected === name }"
      @click="emit('select', name)"
    >
      {{ name }}
    </button>
  </div>
</template>
