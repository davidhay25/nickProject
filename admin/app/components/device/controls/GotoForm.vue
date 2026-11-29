<script setup lang="ts">
import { shallowRef } from 'vue'

defineProps<{ disabled: boolean }>()
const emit = defineEmits<{
  submit: [angle: number]
}>()

const value = shallowRef('')
const error = shallowRef('')

function submit(): void {
  const text = String(value.value ?? '').trim()
  if (!text) {
    error.value = 'Enter an angle from 0 to 359.9.'
    return
  }
  const angle = Number(text)
  if (!Number.isFinite(angle) || angle < 0 || angle > 359.9) {
    error.value = 'Angle must be between 0 and 359.9 degrees.'
    return
  }
  error.value = ''
  emit('submit', angle)
}
</script>

<template>
  <form class="control-form" @submit.prevent="submit">
    <label>
      <span>Move to angle</span>
      <input v-model="value" type="number" min="0" max="359.9" step="0.1" placeholder="angle (0 = top)" :disabled="disabled">
    </label>
    <button type="submit" :disabled="disabled">Move to angle</button>
    <small v-if="error" class="form-error">{{ error }}</small>
  </form>
</template>