<script setup lang="ts">
defineProps<{
  angle: number | null
  goto: number | null
}>()

const ticks = Array.from({ length: 12 }, (_, index) => ({
  angle: index * 30,
  cardinal: index % 3 === 0,
}))
</script>

<template>
  <svg class="angle-dial" viewBox="-70 -60 140 120" role="img" aria-label="Device angle dial">
    <circle r="44" fill="none" stroke="#bbb" stroke-width="2" />
    <g stroke="#999">
      <line
        v-for="tick in ticks"
        :key="tick.angle"
        :y1="tick.cardinal ? -36 : -40"
        y2="-44"
        :stroke-width="tick.cardinal ? 2.5 : 1"
        :transform="`rotate(${tick.angle})`"
      />
    </g>
    <g font-size="8" font-weight="bold" fill="#555" text-anchor="middle" dominant-baseline="central">
      <text y="-52">0</text>
      <text x="48" text-anchor="start">90</text>
      <text y="52">180</text>
      <text x="-48" text-anchor="end">270</text>
    </g>
    <line
      x2="0"
      y2="-44"
      stroke="#c80"
      stroke-width="2"
      stroke-dasharray="3 3"
      :visibility="goto === null ? 'hidden' : 'visible'"
      :transform="goto === null ? undefined : `rotate(${goto})`"
    />
    <line
      x2="0"
      y2="-38"
      stroke="#2a6"
      stroke-width="4"
      stroke-linecap="round"
      :visibility="angle === null ? 'hidden' : 'visible'"
      :transform="angle === null ? undefined : `rotate(${angle.toFixed(2)})`"
    />
    <circle r="4" fill="#222" />
  </svg>
</template>