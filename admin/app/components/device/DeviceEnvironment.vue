<script setup lang="ts">
import type { EnvironmentReading } from '../../../shared/types/fleet'
import type { EnvironmentPoint } from '../../stores/fleet'

defineProps<{
  enabled: boolean
  supported: boolean
  reading?: EnvironmentReading
  history: EnvironmentPoint[]
  hours: number
  color: string
}>()

defineEmits<{ 'update:hours': [value: number] }>()

const hourOptions = [1, 3, 6, 12, 24]

function fmt(value: number | undefined, unit: string, digits = 1): string {
  return value === undefined ? '-' : `${value.toFixed(digits)} ${unit}`
}
</script>

<template>
  <div class="device-environment">
    <p v-if="!supported" class="muted">This device does not support an environment sensor.</p>
    <template v-else>
      <p v-if="!enabled" class="muted">The sensor is switched off.</p>
      <p v-else-if="!reading" class="muted">Waiting for a reading...</p>
      <p v-else class="environment-summary" style="margin: 0 0 0.5rem; text-align: right">
        <strong>{{ fmt(reading.temperature, '°C') }}</strong>
        · {{ fmt(reading.humidity, '%RH') }}
        · {{ fmt(reading.pressure, 'hPa') }}
      </p>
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
    </template>
  </div>
</template>
