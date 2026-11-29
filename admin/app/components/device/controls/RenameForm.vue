<script setup lang="ts">
import { shallowRef } from 'vue'

defineProps<{ disabled: boolean }>()
const emit = defineEmits<{
  submit: [name: string]
}>()

const value = shallowRef('')
const error = shallowRef('')

function submit(): void {
  const name = value.value.trim()
  if (!name) {
    error.value = 'Enter a device name.'
    return
  }
  if ([...name].some(character => '/+#'.includes(character) || /\s/.test(character) || character === '\x7f')) {
    error.value = 'Name cannot contain /, +, # or whitespace.'
    return
  }
  error.value = ''
  emit('submit', name)
}
</script>

<template>
  <form class="control-form" @submit.prevent="submit">
    <label>
      <span>Rename device</span>
      <input v-model="value" type="text" placeholder="new device name" autocapitalize="off" :disabled="disabled">
    </label>
    <button type="submit" :disabled="disabled">Rename</button>
    <small v-if="error" class="form-error">{{ error }}</small>
  </form>
</template>