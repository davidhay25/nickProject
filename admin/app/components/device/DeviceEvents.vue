<script setup lang="ts">
import { onBeforeUnmount, reactive, watch } from 'vue'
import type { FeedEntry } from '../../stores/feeds'

const props = defineProps<{ events: string[]; entries: FeedEntry[] }>()

const FLASH_MS = 1000
const lit = reactive<Record<string, boolean>>({})
const timers = new Map<string, ReturnType<typeof setTimeout>>()

function flash(name: string): void {
  lit[name] = true
  const existing = timers.get(name)
  if (existing) {
    clearTimeout(existing)
  }
  timers.set(name, setTimeout(() => {
    lit[name] = false
    timers.delete(name)
  }, FLASH_MS))
}

// Flash when a new event message arrives (the latest feed entry changes).
watch(
  () => props.entries[props.entries.length - 1],
  (entry) => {
    if (!entry || !entry.topic.endsWith('/event')) {
      return
    }
    try {
      const name = (JSON.parse(entry.payload) as { name?: unknown }).name
      if (typeof name === 'string') {
        flash(name)
      }
    } catch {
      // Ignore malformed event payloads.
    }
  },
)

onBeforeUnmount(() => {
  for (const timer of timers.values()) {
    clearTimeout(timer)
  }
})
</script>

<template>
  <div class="device-events" role="group" aria-label="Input events">
    <span
      v-for="name in events"
      :key="name"
      class="event-button"
      :class="{ lit: lit[name] }"
    >
      {{ name }}
    </span>
  </div>
</template>

<style scoped>
.device-events {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0.75rem 0;
}

.event-button {
  padding: 0.5rem 1rem;
  border: 1px solid #888;
  border-radius: 6px;
  background: #eee;
  color: #333;
  font-weight: 600;
  user-select: none;
  transition: background 0.15s, box-shadow 0.15s;
}

.event-button.lit {
  background: #2ecc71;
  border-color: #1e8449;
  color: #fff;
  box-shadow: 0 0 10px #2ecc71;
}
</style>
