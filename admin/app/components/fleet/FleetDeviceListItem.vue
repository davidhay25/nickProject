<script setup lang="ts">
import { computed } from 'vue'
import { stepperSummary } from '../../../shared/stepperSummary'
import type { FleetDevice } from '../../../shared/types/fleet'

const props = defineProps<{
  device: FleetDevice
  selected: boolean
}>()

const name = computed(() => props.device.status?.name ?? props.device.id)
const summary = computed(() => stepperSummary(props.device.steppers))
const onlineLabel = computed(() => (
  props.device.online === null ? 'Unknown' : props.device.online ? 'Online' : 'Offline'
))
const onlineClass = computed(() => (
  props.device.online === null ? 'unknown' : props.device.online ? 'online' : 'offline'
))
</script>

<template>
  <NuxtLink
    class="fleet-device-link"
    :class="{ selected }"
    :to="`/devices/${encodeURIComponent(device.id)}`"
    :aria-current="selected ? 'page' : undefined"
  >
    <span class="status-dot" :class="onlineClass" :aria-label="onlineLabel" role="img" />
    <span>{{ name }}<small v-if="summary" class="muted" style="display: block">{{ summary }}</small></span>
  </NuxtLink>
</template>