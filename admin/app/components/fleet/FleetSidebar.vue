<script setup lang="ts">
import { computed, ref } from 'vue'
import { useFleetStore } from '../../stores/fleet'

const route = useRoute()
const fleetStore = useFleetStore()
const selectedId = computed(() => typeof route.params.id === 'string' ? route.params.id : '')
const hideOffline = ref(false)
const visibleDevices = computed(() => (
  hideOffline.value
    ? fleetStore.sortedDevices.filter(d => d.online === true || d.id === selectedId.value)
    : fleetStore.sortedDevices
))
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
    <label style="display: flex; align-items: center; gap: 0.4rem; font-size: 0.9em">
      <input v-model="hideOffline" type="checkbox">
      Hide offline nodes
    </label>
    <FleetDeviceList :devices="visibleDevices" :selected-id="selectedId" />
  </aside>
</template>