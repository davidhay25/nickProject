<script setup lang="ts">
import { computed } from 'vue'

const route = useRoute()
const id = computed(() => String(route.params.id))
</script>

<template>
  <DeviceDetail :id="id" />
</template>