<script setup lang="ts">
import { computed, ref } from 'vue'
import { buildGappedPath } from '../../../shared/chartPath'
import type { EnvironmentPoint } from '../../stores/fleet'

const props = defineProps<{
  title: string
  unit: string
  points: EnvironmentPoint[]
  field: 'temperature' | 'humidity' | 'pressure'
  color: string
  hours?: number
}>()

const W = 1000
const H = 190
const PAD = { l: 52, r: 12, t: 10, b: 30 }
const TICKS = 5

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
    yTicks: Array.from({ length: TICKS }, (_, i) => {
      const v = min + ((max - min) * i) / (TICKS - 1)
      return { v, y: y(v) }
    }),
    xTicks: Array.from({ length: TICKS }, (_, i) => {
      const at = t0 + (span * i) / (TICKS - 1)
      return { x: x(at), label: new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }
    }),
    dots: data.map(d => ({ at: d.at, v: d.v, x: x(d.at), y: y(d.v) })),
    path: buildGappedPath(data.map(d => ({ at: d.at, x: x(d.at), y: y(d.v) }))),
    last: { x: x(data[data.length - 1]!.at), y: y(data[data.length - 1]!.v) },
    from: new Date(t0).toLocaleTimeString(),
    to: new Date(data[data.length - 1]!.at).toLocaleTimeString(),
  }
})
const hover = ref<{ x: number, y: number, at: number, v: number, px: number, py: number } | null>(null)

function onMove(e: MouseEvent): void {
  const dots = chart.value?.dots
  const el = e.currentTarget as SVGElement
  if (!dots?.length) {
    return
  }
  const r = el.getBoundingClientRect()
  const sx = ((e.clientX - r.left) / r.width) * W
  let best = dots[0]!
  for (const d of dots) {
    if (Math.abs(d.x - sx) < Math.abs(best.x - sx)) {
      best = d
    }
  }
  hover.value = { ...best, px: (best.x / W) * r.width, py: (best.y / H) * r.height }
}
</script>

<template>
  <figure class="env-chart">
    <figcaption>{{ title }} ({{ unit }}) <span class="muted">- last {{ hours ?? 24 }} {{ (hours ?? 24) === 1 ? 'hour' : 'hours' }}</span></figcaption>
    <p v-if="!chart" class="muted">No data yet.</p>
    <div v-else style="position: relative">
    <svg :viewBox="`0 0 ${W} ${H}`" role="img" :aria-label="`${title} graph`" @mousemove="onMove" @mouseleave="hover = null">
      <g stroke="#8883">
        <line v-for="t in chart.yTicks" :key="`gy${t.y}`" :x1="PAD.l" :x2="W - PAD.r" :y1="t.y" :y2="t.y" />
        <line v-for="t in chart.xTicks" :key="`gx${t.x}`" :x1="t.x" :x2="t.x" :y1="PAD.t" :y2="H - PAD.b" />
      </g>
      <g stroke="currentColor" stroke-opacity="0.6">
        <line :x1="PAD.l" :x2="PAD.l" :y1="PAD.t" :y2="H - PAD.b" />
        <line :x1="PAD.l" :x2="W - PAD.r" :y1="H - PAD.b" :y2="H - PAD.b" />
        <line v-for="t in chart.yTicks" :key="`ty${t.y}`" :x1="PAD.l - 5" :x2="PAD.l" :y1="t.y" :y2="t.y" />
        <line v-for="t in chart.xTicks" :key="`tx${t.x}`" :x1="t.x" :x2="t.x" :y1="H - PAD.b" :y2="H - PAD.b + 5" />
      </g>
      <g font-size="12" fill="currentColor">
        <text v-for="t in chart.yTicks" :key="`ly${t.y}`" :x="PAD.l - 8" :y="t.y + 4" text-anchor="end">{{ t.v.toFixed(1) }}</text>
        <text v-for="(t, i) in chart.xTicks" :key="`lx${t.x}`" :x="t.x" :y="H - 8" :text-anchor="i === 0 ? 'start' : i === chart.xTicks.length - 1 ? 'end' : 'middle'">{{ t.label }}</text>
      </g>
      <path :d="chart.path" fill="none" :stroke="color" stroke-width="1.5" />
      <g v-if="hover">
        <line :x1="hover.x" :x2="hover.x" :y1="PAD.t" :y2="H - PAD.b" stroke="currentColor" stroke-opacity="0.4" stroke-dasharray="3" />
        <circle :cx="hover.x" :cy="hover.y" r="6" :fill="color" stroke="#fff" stroke-width="2" />
      </g>
    </svg>
    <div
      v-if="hover"
      :style="{ position: 'absolute', left: `${hover.px}px`, top: `${hover.py}px`, transform: hover.px > 300 ? 'translate(-105%, -120%)' : 'translate(10px, -120%)', background: '#222', color: '#fff', padding: '4px 8px', borderRadius: '4px', fontSize: '12px', pointerEvents: 'none', whiteSpace: 'nowrap', zIndex: 10 }"
    >
     <strong>{{ hover.v.toFixed(2) }} {{ unit }}</strong>
      <div>{{ new Date(hover.at).toLocaleString() }}</div>

    </div>
    </div>
  </figure>
</template>
