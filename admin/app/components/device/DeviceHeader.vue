<script setup lang="ts">
import { computed } from 'vue'
import { stepperSummary } from '../../../shared/stepperSummary'
import type { DeviceStatus, StepperState } from '../../../shared/types/fleet'

const props = defineProps<{
  status: DeviceStatus
  online: boolean | null
  steppers?: Record<string, StepperState>
}>()
const summary = computed(() => stepperSummary(props.steppers ?? props.status.steppers))
</script>

<template>
  <header class="device-header">
    <div>
      <h1>{{ status.name }} <span class="board-label">{{ status.board ?? 'Board unknown' }}</span></h1>
      <!-- The ESP32 firmware does not serve a web page (WEB_ENABLED is off), so don't link to it. -->
      <span v-if="status.board === 'esp32'" :title="'No web page on ESP32 boards'">{{ status.ip }}</span>
      <a v-else :href="`http://${status.ip}/`" target="_blank" rel="noopener noreferrer">{{ status.ip }}</a>
      <small v-if="summary" class="muted" data-testid="stepper-summary"> · {{ summary }}</small>
    </div>
    <span class="device-online" :class="online === true ? 'online' : online === false ? 'offline' : 'unknown'">
      {{ online === true ? 'Online' : online === false ? 'Offline' : 'Unknown' }}
    </span>
  </header>
</template>