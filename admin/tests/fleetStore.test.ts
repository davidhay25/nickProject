import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { useFeedsStore } from '../app/stores/feeds'
import { useFleetStore } from '../app/stores/fleet'

beforeEach(() => {
  setActivePinia(createPinia())
})

describe('fleet store', () => {
  it('replaces its snapshot, upserts devices and sorts by display name', () => {
    const store = useFleetStore()
    store.applyEvent({
      type: 'snapshot',
      connection: 'connected',
      devices: [
        { id: 'z', online: true, lastSeen: 1, status: { name: 'Zulu', ip: '', running: false, speed: 0, direction: 'cw', goto: null, angle: 0 } },
        { id: 'a', online: false, lastSeen: 1, status: { name: 'Alpha', ip: '', running: false, speed: 0, direction: 'cw', goto: null, angle: 0 } },
      ],
    })
    store.applyEvent({ type: 'device', device: { id: 'm', online: null, lastSeen: 2 } })

    expect(store.sortedDevices.map(device => device.id)).toEqual(['a', 'm', 'z'])
    expect(store.connection).toBe('connected')
    expect(store.byId('m').value?.lastSeen).toBe(2)
  })

  it('forgets device feeds when a device is removed', () => {
    const fleet = useFleetStore()
    const feeds = useFeedsStore()
    fleet.applyEvent({ type: 'device', device: { id: 'bench-a', online: true, lastSeen: 1 } })
    fleet.applyEvent({ type: 'rx', id: 'bench-a', time: 'now', topic: 'node/bench-a/status', payload: '{}' })
    fleet.applyEvent({ type: 'tx', id: 'bench-a', time: 'now', topic: 'node/bench-a/start', payload: '' })

    fleet.applyEvent({ type: 'removed', id: 'bench-a' })

    expect(fleet.devices['bench-a']).toBeUndefined()
    expect(feeds.rx['bench-a']).toBeUndefined()
    expect(feeds.tx['bench-a']).toBeUndefined()
  })

  it('updates connection details and stream state', () => {
    const store = useFleetStore()
    store.applyEvent({ type: 'connection', connection: 'offline', message: 'Broker down' })
    store.setStreamUp(true)

    expect(store.connection).toBe('offline')
    expect(store.connectionMessage).toBe('Broker down')
    expect(store.streamUp).toBe(true)
  })
})