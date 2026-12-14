<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { comfortBandsInRange, dewPoint } from '../../../shared/dewPoint'
import { buildGappedPath } from '../../../shared/chartPath'
import type { EnvironmentPoint } from '../../../shared/types/fleet'

interface ChartSeries {
  id: string
  label: string
  color: string
  points: EnvironmentPoint[]
}

interface ChartPoint {
  id: string
  label: string
  color: string
  at: number
  v: number
  x: number
  y: number
}

const props = defineProps<{
  title: string
  unit: string
  field: 'temperature' | 'humidity' | 'pressure' | 'dewPoint'
  series: ChartSeries[]
  comfortBands?: boolean
  hours?: number
}>()

function valueOf(point: EnvironmentPoint): number | undefined {
  if (props.field === 'dewPoint') {
    return point.humidity === undefined ? undefined : dewPoint(point.temperature, point.humidity)
  }
  return point[props.field]
}

const W = 1000
const H = ref(190)
const PAD = { l: 52, r: 12, t: 10, b: 30 }
const TICKS = 5

const plot = ref<HTMLElement | null>(null)

watch(plot, (element, _previous, onCleanup) => {
  if (!element || typeof ResizeObserver === 'undefined') {
    return
  }
  const observer = new ResizeObserver(([entry]) => {
    const { width, height } = entry!.contentRect
    if (width > 0 && height > 0) {
      H.value = Math.max(120, Math.round((W * height) / width))
    }
  })
  observer.observe(element)
  onCleanup(() => observer.disconnect())
})

const preparedSeries = computed(() => props.series.map(series => ({
  ...series,
  points: series.points
    .filter(point => Number.isFinite(valueOf(point)))
    .slice()
    .sort((a, b) => a.at - b.at),
})))

const chart = computed(() => {
  const allPoints = preparedSeries.value.flatMap(series => series.points)
  if (allPoints.length === 0) {
    return null
  }

  let min = Math.min(...allPoints.map(point => valueOf(point)!))
  let max = Math.max(...allPoints.map(point => valueOf(point)!))
  if (max - min < 0.5) {
    const mid = (max + min) / 2
    min = mid - 0.25
    max = mid + 0.25
  }

  const t0 = Math.min(...allPoints.map(point => point.at))
  const t1 = Math.max(...allPoints.map(point => point.at))
  const span = Math.max(1, t1 - t0)
  const x = (at: number) => PAD.l + ((at - t0) / span) * (W - PAD.l - PAD.r)
  const y = (value: number) => PAD.t + (1 - (value - min) / (max - min)) * (H.value - PAD.t - PAD.b)
  const bands = props.comfortBands
    ? comfortBandsInRange(min, max).map(band => ({
        ...band,
        y: y(band.to),
        height: y(band.from) - y(band.to),
        labelY: (y(band.from) + y(band.to)) / 2,
      }))
    : []
  const lines = preparedSeries.value
    .filter(series => series.points.length > 0)
    .map(series => {
      const points: ChartPoint[] = series.points.map(point => ({
        id: series.id,
        label: series.label,
        color: series.color,
        at: point.at,
        v: valueOf(point)!,
        x: x(point.at),
        y: y(valueOf(point)!),
      }))
      return {
        id: series.id,
        label: series.label,
        color: series.color,
        points,
        path: buildGappedPath(points),
        last: points[points.length - 1]!,
      }
    })

  return {
    lines,
    dots: lines.flatMap(line => line.points),
    bands,
    yTicks: Array.from({ length: TICKS }, (_, index) => {
      const value = min + ((max - min) * index) / (TICKS - 1)
      return { v: value, y: y(value) }
    }),
    xTicks: Array.from({ length: TICKS }, (_, index) => {
      const at = t0 + (span * index) / (TICKS - 1)
      return { x: x(at), label: new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }
    }),
  }
})

const emit = defineEmits<{
  hover: [id: string | null]
}>()

const hover = ref<(ChartPoint & { px: number, py: number }) | null>(null)

watch(() => hover.value?.id ?? null, id => emit('hover', id))

onBeforeUnmount(() => emit('hover', null))

function onMove(event: MouseEvent): void {
  const dots = chart.value?.dots
  const element = event.currentTarget as SVGSVGElement
  if (!dots?.length) {
    return
  }

  const rect = element.getBoundingClientRect()
  if (!rect.width || !rect.height) {
    return
  }
  const sx = ((event.clientX - rect.left) / rect.width) * W
  const sy = ((event.clientY - rect.top) / rect.height) * H.value
  let best = dots[0]!
  for (const point of dots) {
    const distance = (point.x - sx) ** 2 + (point.y - sy) ** 2
    const bestDistance = (best.x - sx) ** 2 + (best.y - sy) ** 2
    if (distance < bestDistance) {
      best = point
    }
  }
  hover.value = { ...best, px: (best.x / W) * rect.width, py: (best.y / H.value) * rect.height }
}
</script>

<template>
  <figure class="temperature-multi-chart">
    <figcaption>{{ title }} ({{ unit }}) <span class="muted">- last {{ hours ?? 24 }} {{ (hours ?? 24) === 1 ? 'hour' : 'hours' }}</span></figcaption>
    <p v-if="!chart" class="temperature-chart-empty">No data yet.</p>
    <div v-else ref="plot" class="temperature-chart-plot">
      <svg
        :viewBox="`0 0 ${W} ${H}`"
        role="img"
        :aria-label="`${title} graph`"
        @mousemove="onMove"
        @mouseleave="hover = null"
      >
        <g v-for="band in chart.bands" :key="band.label">
          <rect :x="PAD.l" :y="band.y" :width="W - PAD.l - PAD.r" :height="band.height" :fill="band.color" fill-opacity="0.16" />
          <text :x="PAD.l + 8" :y="band.labelY" fill="#333" fill-opacity="0.8" font-size="11" dominant-baseline="middle">{{ band.label }}</text>
        </g>
        <g stroke="#8883">
          <line v-for="tick in chart.yTicks" :key="`gy${tick.y}`" :x1="PAD.l" :x2="W - PAD.r" :y1="tick.y" :y2="tick.y" />
          <line v-for="tick in chart.xTicks" :key="`gx${tick.x}`" :x1="tick.x" :x2="tick.x" :y1="PAD.t" :y2="H - PAD.b" />
        </g>
        <g stroke="currentColor" stroke-opacity="0.6">
          <line :x1="PAD.l" :x2="PAD.l" :y1="PAD.t" :y2="H - PAD.b" />
          <line :x1="PAD.l" :x2="W - PAD.r" :y1="H - PAD.b" :y2="H - PAD.b" />
          <line v-for="tick in chart.yTicks" :key="`ty${tick.y}`" :x1="PAD.l - 5" :x2="PAD.l" :y1="tick.y" :y2="tick.y" />
          <line v-for="tick in chart.xTicks" :key="`tx${tick.x}`" :x1="tick.x" :x2="tick.x" :y1="H - PAD.b" :y2="H - PAD.b + 5" />
        </g>
        <g font-size="12" fill="currentColor">
          <text v-for="tick in chart.yTicks" :key="`ly${tick.y}`" :x="PAD.l - 8" :y="tick.y + 4" text-anchor="end">{{ tick.v.toFixed(1) }}</text>
          <text v-for="(tick, index) in chart.xTicks" :key="`lx${tick.x}`" :x="tick.x" :y="H - 8" :text-anchor="index === 0 ? 'start' : index === chart.xTicks.length - 1 ? 'end' : 'middle'">{{ tick.label }}</text>
        </g>
        <template v-for="line in chart.lines" :key="line.id">
          <path :d="line.path" fill="none" :stroke="line.color" stroke-width="1.5" />
        </template>
        <g v-if="hover">
          <line :x1="hover.x" :x2="hover.x" :y1="PAD.t" :y2="H - PAD.b" stroke="currentColor" stroke-opacity="0.4" stroke-dasharray="3" />
          <circle :cx="hover.x" :cy="hover.y" r="6" :fill="hover.color" stroke="#fff" stroke-width="2" />
        </g>
      </svg>
      <div
        v-if="hover"
        class="temperature-chart-tooltip"
        :style="{ left: `${hover.px}px`, top: `${hover.py}px`, transform: hover.px > 300 ? 'translate(-105%, -120%)' : 'translate(10px, -120%)' }"
      >
        <strong>{{ hover.label }}: {{ hover.v.toFixed(2) }} {{ unit }}</strong>
        <div>{{ new Date(hover.at).toLocaleString() }}</div>
      </div>
    </div>
  </figure>
</template>