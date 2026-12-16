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
        { id: 'z', online: true, lastSeen: 1, steppers: {}, status: { name: 'Zulu', ip: '', steppers: {} } },
        { id: 'a', online: false, lastSeen: 1, steppers: {}, status: { name: 'Alpha', ip: '', steppers: {} } },
      ],
    })
    store.applyEvent({ type: 'device', device: { id: 'm', online: null, lastSeen: 2, steppers: {} } })

    expect(store.sortedDevices.map(device => device.id)).toEqual(['a', 'm', 'z'])
    expect(store.connection).toBe('connected')
    expect(store.byId('m').value?.lastSeen).toBe(2)
  })

  it('forgets device feeds when a device is removed', () => {
    const fleet = useFleetStore()
    const feeds = useFeedsStore()
    fleet.applyEvent({ type: 'device', device: { id: 'bench-a', online: true, lastSeen: 1, steppers: {} } })
    fleet.applyEvent({ type: 'rx', id: 'bench-a', time: 'now', topic: 'node/bench-a/status', payload: '{}' })
    fleet.applyEvent({ type: 'tx', id: 'bench-a', time: 'now', topic: 'node/bench-a/m1/command', payload: '{"cmd":"stop"}' })

    fleet.applyEvent({ type: 'removed', id: 'bench-a' })

    expect(fleet.devices['bench-a']).toBeUndefined()
    expect(feeds.rx['bench-a']).toBeUndefined()
    expect(feeds.tx['bench-a']).toBeUndefined()
  })

  it('keeps each motor of a device separately', () => {
    const store = useFleetStore()
    const motor = (angle: number) => ({ running: false, speed: 0, direction: 'cw' as const, goto: null, angle })
    store.applyEvent({
      type: 'device',
      device: {
        id: 'bench-a',
        online: true,
        lastSeen: 1,
        status: { name: 'bench-a', ip: '', steppers: { m1: motor(10), m2: motor(20) } },
        steppers: { m1: motor(10), m2: motor(20) },
      },
    })
    store.applyEvent({
      type: 'device',
      device: {
        id: 'bench-a',
        online: true,
        lastSeen: 2,
        status: { name: 'bench-a', ip: '', steppers: { m1: motor(10), m2: motor(20) } },
        steppers: { m1: motor(10), m2: { ...motor(25), response: { outcome: 'limit', switch: 'm2_max', limit: 'max' } } },
      },
    })

    const device = store.byId('bench-a').value!
    expect(device.steppers.m1!.angle).toBe(10)
    expect(device.steppers.m2).toMatchObject({ angle: 25, response: { outcome: 'limit' } })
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