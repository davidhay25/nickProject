<script setup lang="ts">
function kb(bytes: number | null | undefined): string {
  return bytes == null ? '-' : `${Math.round(bytes / 1024)}`
}

function pct(free: number | null | undefined, total: number | null | undefined): string {
  return free == null || !total ? '-' : `${Math.round(free / total * 100)}%`
}

defineProps<{
  angle: number | null
  rpm: number | null
  state: string
  memFree?: number | null
  memTotal?: number | null
  memFreeRaw?: number | null
  flashFree?: number | null
  flashTotal?: number | null
  showMotor?: boolean
}>()
</script>

<template>
  <table v-if="showMotor !== false" class="device-status-table">
    <tbody>
      <tr>
        <td>Angle</td>
        <td>{{ angle === null ? '-' : `${Math.round(angle) % 360}°` }}</td>
      </tr>
      <tr>
        <td>Actual RPM</td>
        <td>{{ rpm === null ? '-' : rpm.toFixed(2) }}</td>
      </tr>
      <tr>
        <td>State</td>
        <td>{{ state }}</td>
      </tr>
    </tbody>
  </table>
  <table class="device-status-table memory-table">
    <thead>
      <tr>
        <th />
        <th>Free</th>
        <th>Total</th>
        <th>%</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>Heap</td>
        <td>{{ kb(memFree) }}</td>
        <td>{{ kb(memTotal) }}</td>
        <td>{{ pct(memFree, memTotal) }}</td>
      </tr>
      <tr>
        <td>Heap before GC</td>
        <td>{{ kb(memFreeRaw) }}</td>
        <td>{{ kb(memTotal) }}</td>
        <td>{{ pct(memFreeRaw, memTotal) }}</td>
      </tr>
      <tr>
        <td>Flash</td>
        <td>{{ kb(flashFree) }}</td>
        <td>{{ kb(flashTotal) }}</td>
        <td>{{ pct(flashFree, flashTotal) }}</td>
      </tr>
    </tbody>
  </table>
  <p class="memory-note">
    <em>Memory measurements are in KB.</em>
  </p>
</template>