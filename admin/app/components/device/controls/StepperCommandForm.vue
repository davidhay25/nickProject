<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import type { StepperCommandBody } from '../../../../shared/commands'
import type { StepperResponse } from '../../../../shared/types/fleet'

const props = defineProps<{ deviceName: string; disabled: boolean; response?: StepperResponse; responseAt?: number }>()
const emit = defineEmits<{
  send: [command: StepperCommandBody]
  setZero: []
}>()

function newId(): string {
  return Math.random().toString(36).slice(2, 10)
}

const id = shallowRef(newId())
const identifier = shallowRef('0')
const direction = shallowRef<'cw' | 'ccw'>('cw')
const speed = shallowRef('10')
const degrees = shallowRef('90')
const position = shallowRef('0')
const error = shallowRef('')

const commandPreview = computed(() => {
  const numeric = identifier.value.trim() !== '' && Number.isFinite(Number(identifier.value))
  return {
    device: props.deviceName,
    id: id.value.trim(),
    identifier: numeric ? Number(identifier.value) : identifier.value,
    direction: direction.value,
    speed: Number(speed.value),
    degrees: Number(degrees.value || 0),
    position: Number(position.value || 0),
  }
})

function submit(): void {
  const speedValue = Number(speed.value)
  const degreesValue = Number(degrees.value || 0)
  const positionValue = Number(position.value || 0)
  if (!id.value.trim()) {
    error.value = 'Id is required.'
  } else if (!Number.isFinite(speedValue) || speedValue < 0) {
    error.value = 'Speed must be 0 or more.'
  } else if (!Number.isFinite(degreesValue) || degreesValue < 0) {
    error.value = 'Degrees must be 0 or more.'
  } else if (!Number.isFinite(positionValue) || positionValue < 0 || positionValue > 360) {
    error.value = 'Position must be between 0 and 360.'
  } else {
    error.value = ''
    const numeric = identifier.value.trim() !== '' && Number.isFinite(Number(identifier.value))
    emit('send', {
      device: props.deviceName,
      id: id.value.trim(),
      identifier: numeric ? Number(identifier.value) : identifier.value,
      direction: direction.value,
      speed: speedValue,
      degrees: degreesValue,
      position: positionValue,
    })
    id.value = newId()
  }
}
</script>

<template>
  <div class="stepper-command">
    <form class="stepper-grid" @submit.prevent="submit">
      <div class="control-form stepper-col">
        <label>
          <span>Direction</span>
          <select v-model="direction" :disabled="disabled">
            <option value="cw">CW</option>
            <option value="ccw">CCW</option>
          </select>
        </label>
        <label><span>Speed (RPM)</span><input v-model="speed" type="number" min="0" step="1" :disabled="disabled"></label>
        <label><span>Degrees (non-zero wins)</span><input v-model="degrees" type="number" min="0" step="0.1" :disabled="disabled"></label>
        <label><span>Position (used if degrees is 0)</span><input v-model="position" type="number" min="0" max="360" step="0.1" :disabled="disabled"></label>
        <button type="submit" :disabled="disabled">Send stepper command</button>
        <small v-if="error" class="form-error">{{ error }}</small>
      </div>
      <div class="stepper-col">
        <div class="control-form">
          <label><span>Id</span><input v-model="id" type="text" :disabled="disabled"></label>
          <label><span>Identifier</span><input v-model="identifier" type="text" placeholder="e.g. step index" :disabled="disabled"></label>
        </div>
        <div class="stepper-json-row">
          <div>
            <strong>Command</strong>
            <pre data-testid="stepper-command-json">{{ JSON.stringify(commandPreview, null, 2) }}</pre>
          </div>
          <div>
            <strong>Last response</strong>
            <pre v-if="response" data-testid="stepper-response">{{ JSON.stringify(response, null, 2) }}</pre>
            <p v-else class="muted">No response yet.</p>
            <small v-if="response && responseAt" class="muted">{{ new Date(responseAt).toLocaleTimeString() }}</small>
          </div>
        </div>
      </div>
    </form>
    <div class="control-form">
      <button type="button" :disabled="disabled" @click="emit('setZero')">Set current position to zero</button>
    </div>
  </div>
</template>
