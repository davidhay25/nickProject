<script setup lang="ts">
interface DashboardNode {
  id: string
  label: string
  color: string
  latest?: {
    temperature: number
    humidity?: number
  }
  dewPoint?: number
}

const props = defineProps<{
  nodes: DashboardNode[]
  visibleIds: string[]
  highlightedId?: string | null
}>()

const emit = defineEmits<{
  toggle: [id: string]
}>()

function formatValue(value: number | undefined, unit: string): string {
  return value === undefined ? '—' : `${value.toFixed(1)} ${unit}`
}
</script>

<template>
  <section class="dashboard-node-legend" aria-label="Graph devices">
    <ul>
      <li v-for="node in props.nodes" :key="node.id" :class="{ 'dashboard-node-highlighted': props.highlightedId === node.id }">
        <label class="dashboard-node-option">
          <input
            type="checkbox"
            :checked="props.visibleIds.includes(node.id)"
            :aria-label="`Include ${node.label} in graphs`"
            @change="emit('toggle', node.id)"
          >
          <span class="temperature-chart-swatch" :style="{ backgroundColor: node.color }" />
          <span>{{ node.label }}</span>
        </label>
        <span class="dashboard-node-readings">
          <span>Temp: {{ formatValue(node.latest?.temperature, '°C') }}</span>
          <span>Humidity: {{ formatValue(node.latest?.humidity, '%RH') }}</span>
        </span>
      </li>
    </ul>
  </section>
</template>