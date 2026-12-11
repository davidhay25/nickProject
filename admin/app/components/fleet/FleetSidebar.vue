<script setup lang="ts">
import { computed } from 'vue'
import { useFleetStore } from '../../stores/fleet'

const route = useRoute()
const fleetStore = useFleetStore()
const selectedId = computed(() => typeof route.params.id === 'string' ? route.params.id : '')
const dashboardActive = computed(() => route.path === '/dashboard')
const devicesActive = computed(() => route.path === '/devices' || route.path.startsWith('/devices/'))
</script>

<template>
  <aside class="fleet-sidebar">
    <h1>Device fleet</h1>
    <FleetBrokerBadge
      :connection="fleetStore.connection"
      :message="fleetStore.connectionMessage"
      :stream-up="fleetStore.streamUp"
    />
    <nav class="fleet-navigation" aria-label="Main navigation">
      <NuxtLink to="/dashboard" class="fleet-navigation-link" :class="{ selected: dashboardActive }">Dashboard</NuxtLink>
      <NuxtLink to="/devices" class="fleet-navigation-link" :class="{ selected: devicesActive }">Devices</NuxtLink>
    </nav>
    <FleetDeviceList :devices="fleetStore.sortedDevices" :selected-id="selectedId" />
  </aside>
</template>