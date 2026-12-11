<script setup lang="ts">
import { computed } from 'vue'
import type { EnvironmentReading } from '../../../shared/types/fleet'
import type { EnvironmentPoint } from '../../stores/fleet'

const props = defineProps<{
  enabled: boolean
  supported: boolean
  reading?: EnvironmentReading
  readingAt?: number
  history: EnvironmentPoint[]
  hours: number
  color: string
}>()

defineEmits<{ 'update:hours': [value: number] }>()

const hourOptions = [1, 3, 6, 12, 24]

const updated = computed(() => (props.readingAt ? new Date(props.readingAt).toLocaleTimeString() : '-'))

function fmt(value: number | undefined, unit: string, digits = 1): string {
  return value === undefined ? '-' : `${value.toFixed(digits)} ${unit}`
}
</script>

<template>
  <div class="device-environment">
    <p v-if="!supported" class="muted">This device does not support an environment sensor.</p>
    <template v-else>
      <template v-if="enabled">
        <div style="display: flex; justify-content: flex-end; gap: 0.25rem" role="group" aria-label="Hours of data">
          <button
            v-for="option in hourOptions"
            :key="option"
            type="button"
            :aria-pressed="hours === option"
            :style="hours === option ? 'font-weight: bold; text-decoration: underline' : ''"
            @click="$emit('update:hours', option)"
          >
            {{ option }}h
          </button>
        </div>
        <EnvironmentChart title="Temperature" unit="°C" field="temperature" :color="color" :points="history" :hours="hours" />
        <EnvironmentChart title="Humidity" unit="%RH" field="humidity" :color="color" :points="history" :hours="hours" />
        <EnvironmentChart title="Pressure" unit="hPa" field="pressure" :color="color" :points="history" :hours="hours" />
      </template>
      <p v-if="!enabled" class="muted">The sensor is switched off.</p>
      <p v-else-if="!reading" class="muted">Waiting for a reading...</p>
      <table v-else class="device-status-table">
        <tbody>
          <tr><td>Sensor</td><td>{{ reading.sensor }}</td></tr>
          <tr><td>Temperature</td><td>{{ fmt(reading.temperature, '°C') }}</td></tr>
          <tr><td>Humidity</td><td>{{ fmt(reading.humidity, '%RH') }}</td></tr>
          <tr><td>Pressure</td><td>{{ fmt(reading.pressure, 'hPa') }}</td></tr>
          <tr><td>Updated</td><td>{{ updated }}</td></tr>
        </tbody>
      </table>
    </template>
  </div>
</template>
