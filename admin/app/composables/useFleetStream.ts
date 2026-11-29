import { onBeforeUnmount, onMounted } from 'vue'
import type { FleetEvent } from '../../shared/types/fleet'
import { useFeedsStore } from '../stores/feeds'
import { useFleetStore } from '../stores/fleet'
import { useSettingsStore } from '../stores/settings'

function isFleetEvent(value: unknown): value is FleetEvent {
  if (!value || typeof value !== 'object') {
    return false
  }
  return ['snapshot', 'device', 'removed', 'connection', 'rx', 'tx']
    .includes((value as { type?: string }).type ?? '')
}

export function useFleetStream(): void {
  const fleetStore = useFleetStore()
  const feedsStore = useFeedsStore()
  const settingsStore = useSettingsStore()
  feedsStore.setMaxEntries(settingsStore.feedMax)

  let source: EventSource | null = null
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null
  let reconnectDelay = 500
  let stopped = false

  function connect(): void {
    if (stopped) {
      return
    }

    const current = new EventSource('/api/events')
    source = current
    current.onopen = () => {
      if (source === current) {
        reconnectDelay = 500
        fleetStore.setStreamUp(true)
      }
    }
    current.onmessage = (message) => {
      try {
        const event: unknown = JSON.parse(message.data)
        if (isFleetEvent(event)) {
          fleetStore.applyEvent(event)
        }
      } catch {
        // Ignore malformed stream data and wait for the next event.
      }
    }
    current.onerror = () => {
      if (source !== current || stopped) {
        return
      }
      source = null
      current.close()
      fleetStore.setStreamUp(false)
      reconnectTimer = setTimeout(connect, reconnectDelay)
      reconnectDelay = Math.min(reconnectDelay * 2, 5_000)
    }
  }

  onMounted(connect)
  onBeforeUnmount(() => {
    stopped = true
    if (reconnectTimer) {
      clearTimeout(reconnectTimer)
    }
    const current = source
    source = null
    current?.close()
    fleetStore.setStreamUp(false)
  })
}