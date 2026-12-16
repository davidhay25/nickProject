<script setup lang="ts">
import { computed } from 'vue'
import type { DeviceCommand, MotorCommandBody } from '../../../shared/commands'
import type { FleetDevice } from '../../../shared/types/fleet'
import { useDialModel } from '../../composables/useDialModel'
import { useSettingsStore } from '../../stores/settings'

const props = defineProps<{
  device: FleetDevice
  motor: string
  disabled: boolean
  errorMessage: string
}>()
const emit = defineEmits<{ send: [command: DeviceCommand] }>()

const settingsStore = useSettingsStore()
const stepper = computed(() => props.device.steppers[props.motor])
// One dial model per panel, and the parent keys the panel by motor, so motors never share state.
const { shownAngle, rpm } = useDialModel(() => props.device, () => props.motor)

const state = computed(() => {
  const current = stepper.value
  if (!current) {
    return '-'
  }
  if (current.goto !== null) {
    return `moving to ${Math.round(current.goto) % 360}°`
  }
  return current.running ? 'running' : 'stopped'
})

const limitStop = computed(() => {
  const response = stepper.value?.response
  return response?.outcome === 'limit' ? response : null
})

function send(value: MotorCommandBody): void {
  emit('send', { cmd: 'motor', motor: props.motor, value })
}
</script>

<template>
  <div v-if="stepper" class="device-overview" :data-motor="motor">
    <div class="device-readouts">
      <DeviceAngleDial :angle="shownAngle" :goto="stepper.goto" />
      <DeviceStepperStatus :angle="stepper.angle" :rpm="rpm" :state="state" />
    </div>

    <div class="device-controls">
      <SpeedSlider :speed="stepper.speed" :max="settingsStore.maxRpm" :disabled="disabled" @commit="send({ cmd: 'run', speed: $event })" />
      <DirectionToggle :direction="stepper.direction" :disabled="disabled" @change="send({ cmd: 'set', direction: $event })" />
      <RunToggle :running="stepper.running" :disabled="disabled" @change="send($event === 'start' ? { cmd: 'run' } : { cmd: 'stop' })" />
      <GotoForm :disabled="disabled" @submit="send({ cmd: 'goto', position: $event })" />
      <p v-if="limitStop" class="limit-note" data-testid="limit-note">
        Stopped by {{ limitStop.switch ?? 'a limit switch' }}<template v-if="limitStop.limit"> ({{ limitStop.limit }} limit)</template>
      </p>
      <DeviceErrorLine :message="errorMessage" />
    </div>
  </div>
</template>
