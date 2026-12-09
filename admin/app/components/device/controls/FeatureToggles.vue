<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  supported: string[]
  features: Record<string, boolean>
  disabled: boolean
}>()
const emit = defineEmits<{
  change: [name: string, enabled: boolean]
}>()

// Notes are always on; older firmware still reports it as a switchable feature.
const toggleable = computed(() => props.supported.filter(name => name !== 'notes'))

function toggle(name: string, event: Event): void {
  const enabled = (event.target as HTMLInputElement).checked
  if (window.confirm(`${enabled ? 'Enable' : 'Disable'} "${name}"? The device will reboot.`)) {
    emit('change', name, enabled)
  } else {
    (event.target as HTMLInputElement).checked = props.features[name] ?? false
  }
}
</script>

<template>
  <div class="control-form feature-toggles">
    <span class="feature-title">Features (changing reboots the device)</span>
    <label v-for="name in toggleable" :key="name" class="feature-option">
      <input type="checkbox" :checked="features[name] ?? false" :disabled="disabled" @change="toggle(name, $event)">
      <span>{{ name }}</span>
    </label>
  </div>
</template>
