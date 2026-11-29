<script setup lang="ts">
defineProps<{ id: string }>()
</script>

<template>
  <section class="device-not-found" role="status">
    <h1>Device not found</h1>
    <p>No live status is available for <strong>{{ id }}</strong>.</p>
  </section>
</template>