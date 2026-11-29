<script setup lang="ts">
import { nextTick, useTemplateRef, watch } from 'vue'
import type { FeedEntry } from '../../stores/feeds'

const props = defineProps<{
  title: string
  entries: FeedEntry[]
  paused: boolean
}>()
const emit = defineEmits<{
  clear: []
  download: []
  'update:paused': [paused: boolean]
}>()

const feed = useTemplateRef<HTMLPreElement>('feed')

watch(() => props.entries, () => {
  const element = feed.value
  if (!element) {
    return
  }
  const atBottom = element.scrollTop + element.clientHeight >= element.scrollHeight - 4
  if (atBottom) {
    nextTick(() => {
      if (feed.value) {
        feed.value.scrollTop = feed.value.scrollHeight
      }
    })
  }
}, { deep: true })

function formatTime(time: string): string {
  return new Date(time).toLocaleTimeString()
}
</script>

<template>
  <section class="message-feed-panel">
    <FeedToolbar
      :title="title"
      :paused="paused"
      @clear="emit('clear')"
      @download="emit('download')"
      @update:paused="emit('update:paused', $event)"
    />
    <pre ref="feed" class="message-feed"><span v-for="(entry, index) in entries" :key="`${entry.time}-${index}`" class="feed-entry"><time>{{ formatTime(entry.time) }}</time>  <code>{{ entry.topic }}</code>  {{ entry.payload }}
</span></pre>
  </section>
</template>