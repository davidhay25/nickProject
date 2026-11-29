<script setup lang="ts">
useFleetStream()
</script>

<template>
  <div class="app-shell">
    <FleetSidebar />
    <main class="main-panel">
      <slot />
    </main>
  </div>
</template>