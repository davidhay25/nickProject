<script setup lang="ts">
defineProps<{
  angle: number | null
  rpm: number | null
  state: string
}>()
</script>

<template>
  <table class="device-status-table">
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
</template>
