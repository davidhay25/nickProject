<script setup lang="ts">
import { computed } from 'vue'
import { useFleetStore } from '../../stores/fleet'

const route = useRoute()
const fleetStore = useFleetStore()
const selectedId = computed(() => typeof route.params.id === 'string' ? route.params.id : '')
</script>

<template>
  <aside class="fleet-sidebar">
    <h1>Stepper fleet</h1>
    <FleetBrokerBadge
      :connection="fleetStore.connection"
      :message="fleetStore.connectionMessage"
      :stream-up="fleetStore.streamUp"
    />
    <FleetDeviceList :devices="fleetStore.sortedDevices" :selected-id="selectedId" />
  </aside>
</template>