<script setup lang="ts">
import type { DeviceStatus } from '../../../shared/types/fleet'

defineProps<{
  status: DeviceStatus
  online: boolean | null
}>()
</script>

<template>
  <header class="device-header">
    <div>
      <h1>{{ status.name }} <span class="board-label">{{ status.board ?? 'Board unknown' }}</span></h1>
      <!-- The ESP32 firmware does not serve a web page (WEB_ENABLED is off), so don't link to it. -->
      <span v-if="status.board === 'esp32'" :title="'No web page on ESP32 boards'">{{ status.ip }}</span>
      <a v-else :href="`http://${status.ip}/`" target="_blank" rel="noopener noreferrer">{{ status.ip }}</a>
    </div>
    <span class="device-online" :class="online === true ? 'online' : online === false ? 'offline' : 'unknown'">
      {{ online === true ? 'Online' : online === false ? 'Offline' : 'Unknown' }}
    </span>
  </header>
</template>