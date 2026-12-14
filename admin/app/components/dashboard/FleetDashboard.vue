<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { seriesColor } from '../../../shared/chartPalette'
import { dewPoint } from '../../../shared/dewPoint'
import { useFleetEnvironmentHistory } from '../../composables/useEnvironmentHistory'
import { useFleetStore } from '../../stores/fleet'

const fleetStore = useFleetStore()
const environmentDevices = computed(() => fleetStore.sortedDevices.filter(
  device => device.status?.supported?.includes('environment')
    && device.status?.features?.environment === true,
))
const hourOptions = [1, 3, 6, 12, 24]
const hours = ref(24)
const history = useFleetEnvironmentHistory(environmentDevices, hours)
const allSeries = computed(() => environmentDevices.value.map((device, index) => ({
  id: device.id,
  label: device.status?.name ?? device.id,
  color: seriesColor(index),
  points: history.value[device.id] ?? [],
})))
const visibleNodeIds = shallowRef(new Set<string>())
const previouslyAvailableIds = new Set<string>()

watch(() => environmentDevices.value.map(device => device.id), ids => {
  const availableIds = new Set(ids)
  const visibleIds = new Set([...visibleNodeIds.value].filter(id => availableIds.has(id)))
  for (const id of ids) {
    if (!previouslyAvailableIds.has(id)) {
      visibleIds.add(id)
    }
  }
  previouslyAvailableIds.clear()
  for (const id of ids) {
    previouslyAvailableIds.add(id)
  }
  visibleNodeIds.value = visibleIds
}, { immediate: true })

const visibleSeries = computed(() => allSeries.value.filter(series => visibleNodeIds.value.has(series.id)))
const visibleIds = computed(() => [...visibleNodeIds.value])
const highlightedId = ref<string | null>(null)

function toggleNode(id: string): void {
  const next = new Set(visibleNodeIds.value)
  if (next.has(id)) {
    next.delete(id)
  } else {
    next.add(id)
  }
  visibleNodeIds.value = next
}

const latestReadings = computed(() => allSeries.value.map(series => {
  const latest = series.points.reduce<typeof series.points[number] | undefined>(
    (current, point) => !current || point.at > current.at ? point : current,
    undefined,
  )
  return {
    id: series.id,
    label: series.label,
    color: series.color,
    latest,
    dewPoint: latest?.humidity === undefined ? undefined : dewPoint(latest.temperature, latest.humidity),
  }
}))
</script>

<template>
  <section class="fleet-dashboard">
    <div class="dashboard-header">
      <h1>Environment dashboard</h1>
      <div class="hours-buttons" role="group" aria-label="Hours of data">
        <button
          v-for="option in hourOptions"
          :key="option"
          type="button"
          :aria-pressed="hours === option"
          :style="hours === option ? 'font-weight: bold; text-decoration: underline' : ''"
          @click="hours = option"
        >
          {{ option }}h
        </button>
      </div>
    </div>
    <DashboardNodeLegend :nodes="latestReadings" :visible-ids="visibleIds" :highlighted-id="highlightedId" @toggle="toggleNode" />
    <EnvironmentMultiChart title="Temperature" unit="°C" field="temperature" :series="visibleSeries" :hours="hours" @hover="highlightedId = $event" />
    <EnvironmentMultiChart title="Humidity" unit="%RH" field="humidity" :series="visibleSeries" :hours="hours" @hover="highlightedId = $event" />
    <EnvironmentMultiChart title="Dew point" unit="°C" field="dewPoint" :series="visibleSeries" :hours="hours" comfort-bands @hover="highlightedId = $event" />
  </section>
</template>

<style scoped>
.dashboard-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.hours-buttons {
  display: flex;
  gap: 0.25rem;
}
</style>