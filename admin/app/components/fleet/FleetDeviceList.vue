<script setup lang="ts">
import type { FleetDevice } from '../../../shared/types/fleet'

defineProps<{
  devices: FleetDevice[]
  selectedId: string
}>()
</script>

<template>
  <div>
    <ul v-if="devices.length" class="fleet-device-list">
      <li v-for="device in devices" :key="device.id">
        <FleetDeviceListItem :device="device" :selected="device.id === selectedId" />
      </li>
    </ul>
    <p v-else class="empty-fleet">No devices found yet.</p>
  </div>
</template>