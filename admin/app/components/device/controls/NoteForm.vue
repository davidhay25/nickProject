<script setup lang="ts">
import { shallowRef, watch } from 'vue'

const props = defineProps<{ note: string | undefined; disabled: boolean }>()
const emit = defineEmits<{
  save: [note: string]
}>()

const value = shallowRef(props.note ?? '')
const dirty = shallowRef(false)

watch(() => props.note, (next) => {
  if (!dirty.value) {
    value.value = next ?? ''
  }
})

function onInput(): void {
  dirty.value = true
}

function save(): void {
  emit('save', value.value)
  dirty.value = false
}
</script>

<template>
  <form class="control-form" @submit.prevent="save">
    <label>
      <span>Notes</span>
      <textarea v-model="value" rows="5" maxlength="1024" :disabled="disabled" @input="onInput" />
    </label>
    <div class="note-save">
      <a href="#" :aria-disabled="disabled" @click.prevent="!disabled && save()">Save note</a>
    </div>
  </form>
</template>
