<script setup lang="ts">
import { computed } from 'vue'
import type { EnvironmentPoint } from '../../stores/fleet'

const props = defineProps<{
  title: string
  unit: string
  points: EnvironmentPoint[]
  field: 'temperature' | 'humidity' | 'pressure'
  color: string
}>()

const W = 1000
const H = 160
const PAD = { l: 44, r: 8, t: 8, b: 18 }

const series = computed(() => props.points
  .filter(p => typeof p[props.field] === 'number')
  .map(p => ({ at: p.at, v: p[props.field] as number })))

const chart = computed(() => {
  const data = series.value
  if (data.length === 0) {
    return null
  }
  let min = Math.min(...data.map(d => d.v))
  let max = Math.max(...data.map(d => d.v))
  if (max - min < 0.5) {
    const mid = (max + min) / 2
    min = mid - 0.25
    max = mid + 0.25
  }
  const t0 = data[0]!.at
  const span = Math.max(1, data[data.length - 1]!.at - t0)
  const x = (at: number) => PAD.l + ((at - t0) / span) * (W - PAD.l - PAD.r)
  const y = (v: number) => PAD.t + (1 - (v - min) / (max - min)) * (H - PAD.t - PAD.b)
  return {
    min,
    max,
    path: data.map((d, i) => `${i ? 'L' : 'M'}${x(d.at).toFixed(1)},${y(d.v).toFixed(1)}`).join(' '),
    last: { x: x(data[data.length - 1]!.at), y: y(data[data.length - 1]!.v) },
    from: new Date(t0).toLocaleTimeString(),
    to: new Date(data[data.length - 1]!.at).toLocaleTimeString(),
  }
})
</script>

<template>
  <figure class="env-chart">
    <figcaption>{{ title }} ({{ unit }})</figcaption>
    <p v-if="!chart" class="muted">No data yet.</p>
    <svg v-else :viewBox="`0 0 ${W} ${H}`" role="img" :aria-label="`${title} graph`">
      <line :x1="PAD.l" :x2="W - PAD.r" :y1="PAD.t" :y2="PAD.t" stroke="#8884" />
      <line :x1="PAD.l" :x2="W - PAD.r" :y1="H - PAD.b" :y2="H - PAD.b" stroke="#8884" />
      <g font-size="12" fill="currentColor">
        <text :x="PAD.l - 4" :y="PAD.t + 4" text-anchor="end">{{ chart.max.toFixed(1) }}</text>
        <text :x="PAD.l - 4" :y="H - PAD.b" text-anchor="end">{{ chart.min.toFixed(1) }}</text>
        <text :x="PAD.l" :y="H - 4">{{ chart.from }}</text>
        <text :x="W - PAD.r" :y="H - 4" text-anchor="end">{{ chart.to }}</text>
      </g>
      <path :d="chart.path" fill="none" :stroke="color" stroke-width="1.5" />
      <circle :cx="chart.last.x" :cy="chart.last.y" r="3" :fill="color" />
    </svg>
  </figure>
</template>
