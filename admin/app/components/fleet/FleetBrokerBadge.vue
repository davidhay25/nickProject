<script setup lang="ts">
import type { BrokerConnection } from '../../../shared/types/fleet'

defineProps<{
  connection: BrokerConnection
  message: string
  streamUp: boolean
}>()
</script>

<template>
  <div class="broker-badge" aria-live="polite">
    <div class="broker-state">
      <span class="status-dot" :class="connection" />
      <strong>Broker: {{ connection }}</strong>
    </div>
    <span>{{ streamUp ? 'Live stream connected' : 'Live stream disconnected' }}</span>
    <small v-if="message" class="broker-message">{{ message }}</small>
  </div>
</template>