import { describe, expect, it } from 'vitest'
import { createFleetState } from '../server/utils/fleetState'

const status = JSON.stringify({
  name: 'bench-a',
  ip: '192.0.2.3',
  running: true,
  speed: 8,
  direction: 'cw',
  goto: null,
  angle: 12,
})

describe('fleet state', () => {
  it('upserts device status and telemetry and emits updates', () => {
    let timestamp = 1_700_000_000_000
    const state = createFleetState(100, () => timestamp++)
    const events: unknown[] = []
    state.subscribe(event => events.push(event))

    state.receiveMqttMessage('node/bench-a/status', status, 'node')
    state.receiveMqttMessage('node/bench-a/angle', '42.5', 'node')
    state.receiveMqttMessage('node/bench-a/online', '1', 'node')

    expect(state.getSnapshot().devices[0]).toMatchObject({
      id: 'bench-a',
      status: { name: 'bench-a', angle: 12 },
      angle: 42.5,
      online: true,
      statusAt: 1_700_000_000_000,
      angleAt: 1_700_000_000_001,
    })
    expect(events.map(event => (event as { type: string }).type)).toEqual([
      'device', 'rx', 'device', 'rx', 'device', 'rx',
    ])
  })

  it('removes a device and its feeds when retained status is cleared', () => {
    const state = createFleetState()
    const events: unknown[] = []
    state.subscribe(event => events.push(event))
    state.receiveMqttMessage('node/bench-a/status', status, 'node')
    state.recordTx('bench-a', 'node/bench-a/start', '')

    state.receiveMqttMessage('node/bench-a/status', '', 'node')

    expect(state.getSnapshot().devices).toEqual([])
    expect(state.getFeed('tx', 'bench-a')).toEqual([])
    expect(events.at(-1)).toEqual({ type: 'removed', id: 'bench-a' })
  })

  it('keeps bounded RX and TX histories', () => {
    const state = createFleetState(100)
    for (let index = 0; index < 105; index++) {
      state.receiveMqttMessage('node/bench-a/angle', String(index), 'node')
      state.recordTx('bench-a', `node/bench-a/speed`, String(index))
    }

    expect(state.getFeed('rx', 'bench-a')).toHaveLength(100)
    expect(state.getFeed('rx', 'bench-a')[0].payload).toBe('5')
    expect(state.getFeed('tx', 'bench-a')).toHaveLength(100)
    expect(state.getFeed('tx', 'bench-a')[0].payload).toBe('5')
  })

  it('emits broker connection changes only when the state changes', () => {
    const state = createFleetState()
    const events: unknown[] = []
    state.subscribe(event => events.push(event))

    state.setBrokerConnection('connected', '')
    state.setBrokerConnection('connected', '')

    expect(events).toEqual([{ type: 'connection', connection: 'connected', message: '' }])
    expect(state.getSnapshot().connection).toBe('connected')
  })
})