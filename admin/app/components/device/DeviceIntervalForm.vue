<script setup lang="ts">
import { computed, ref, watch } from 'vue'

const props = defineProps<{ interval?: number; disabled?: boolean }>()
const emit = defineEmits<{ (e: 'interval', seconds: number): void }>()

const draft = ref(String(props.interval ?? 5))
watch(() => props.interval, (v) => {
  if (v !== undefined) {
    draft.value = String(v)
  }
})
const draftValid = computed(() => {
  const n = Number(draft.value)
  return Number.isInteger(n) && n >= 1 && n <= 86400
})

function submit(): void {
  if (draftValid.value) {
    emit('interval', Number(draft.value))
  }
}
</script>

<template>
  <form class="control-form" style="flex: 0 0 auto" @submit.prevent="submit">
    <label>
      Measurement interval (seconds)
      <input v-model="draft" type="number" min="1" max="86400" step="1" :disabled="disabled">
    </label>
    <button type="submit" :disabled="disabled || !draftValid">Set</button>
  </form>
</template>
