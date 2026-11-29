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
      <a :href="`http://${status.ip}/`" target="_blank" rel="noopener noreferrer">{{ status.ip }}</a>
    </div>
    <span class="device-online" :class="online === true ? 'online' : online === false ? 'offline' : 'unknown'">
      {{ online === true ? 'Online' : online === false ? 'Offline' : 'Unknown' }}
    </span>
  </header>
</template>