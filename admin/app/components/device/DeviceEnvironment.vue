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
}>()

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
        <EnvironmentChart title="Temperature" unit="°C" field="temperature" color="#d9534f" :points="history" />
        <EnvironmentChart title="Humidity" unit="%RH" field="humidity" color="#2a7fd4" :points="history" />
        <EnvironmentChart title="Pressure" unit="hPa" field="pressure" color="#3a9a4a" :points="history" />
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
