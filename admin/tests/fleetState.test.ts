import { describe, expect, it } from 'vitest'
import { createFleetState } from '../server/utils/fleetState'

const status = JSON.stringify({
  name: 'bench-a',
  ip: '192.0.2.3',
  stepper_count: 2,
  steppers: {
    m1: { running: true, speed: 8, direction: 'cw', goto: null, angle: 12 },
    m2: { running: false, speed: 0, direction: 'ccw', goto: null, angle: 200 },
  },
})

describe('fleet state', () => {
  it('upserts device status and per-motor telemetry and emits updates', () => {
    let timestamp = 1_700_000_000_000
    const state = createFleetState(100, () => timestamp++)
    const events: unknown[] = []
    state.subscribe(event => events.push(event))

    state.receiveMqttMessage('node/bench-a/status', status, 'node')
    state.receiveMqttMessage('node/bench-a/m1/angle', '42.5', 'node')
    state.receiveMqttMessage('node/bench-a/online', '1', 'node')

    const device = state.getSnapshot().devices[0]!
    expect(device).toMatchObject({
      id: 'bench-a',
      status: { name: 'bench-a' },
      online: true,
      statusAt: 1_700_000_000_000,
    })
    expect(device.steppers.m1).toMatchObject({ running: true, speed: 8, angle: 42.5, angleAt: 1_700_000_000_001 })
    expect(device.steppers.m2).toMatchObject({ running: false, direction: 'ccw', angle: 200 })
    expect(events.map(event => (event as { type: string }).type)).toEqual([
      'device', 'rx', 'device', 'rx', 'device', 'rx',
    ])
  })

  it('keeps angle and response independent for each motor', () => {
    let timestamp = 1_700_000_000_000
    const state = createFleetState(100, () => timestamp++)
    state.receiveMqttMessage('node/bench-a/status', status, 'node')

    state.receiveMqttMessage('node/bench-a/m1/angle', '10', 'node')
    state.receiveMqttMessage('node/bench-a/m2/angle', '250', 'node')
    state.receiveMqttMessage('node/bench-a/m2/response', '{"id":"x","cmd":"goto","outcome":"completed","position":250}', 'node')

    const { m1, m2 } = state.getSnapshot().devices[0]!.steppers
    expect(m1).toMatchObject({ angle: 10 })
    expect(m1!.response).toBeUndefined()
    expect(m2).toMatchObject({ angle: 250, response: { id: 'x', outcome: 'completed' } })
    expect(m2!.responseAt).toBeDefined()
  })

  it('records a limit response on the motor that tripped only', () => {
    const state = createFleetState()
    state.receiveMqttMessage('node/bench-a/status', status, 'node')

    state.receiveMqttMessage(
      'node/bench-a/m1/response',
      '{"cmd":"move","id":"abc","outcome":"limit","switch":"m1_max","limit":"max","position":187.5}',
      'node',
    )

    const { m1, m2 } = state.getSnapshot().devices[0]!.steppers
    expect(m1!.response).toMatchObject({ id: 'abc', outcome: 'limit', switch: 'm1_max', limit: 'max' })
    expect(m2!.response).toBeUndefined()
  })

  it('keeps each motor response across a later status and drops motors that disappear', () => {
    const state = createFleetState()
    state.receiveMqttMessage('node/bench-a/status', status, 'node')
    state.receiveMqttMessage('node/bench-a/m1/response', '{"id":"x","outcome":"interrupted"}', 'node')
    state.receiveMqttMessage('node/bench-a/m2/response', '{"id":"y","outcome":"completed"}', 'node')

    state.receiveMqttMessage('node/bench-a/status', JSON.stringify({
      name: 'bench-a',
      ip: '192.0.2.3',
      steppers: { m1: { running: false, speed: 3, direction: 'cw', goto: null, angle: 5 } },
    }), 'node')

    const { steppers } = state.getSnapshot().devices[0]!
    expect(Object.keys(steppers)).toEqual(['m1'])
    expect(steppers.m1).toMatchObject({ speed: 3, response: { id: 'x', outcome: 'interrupted' } })
  })

  it('does not share motor state between snapshots', () => {
    const state = createFleetState()
    state.receiveMqttMessage('node/bench-a/status', status, 'node')
    const first = state.getSnapshot().devices[0]!
    first.steppers.m1!.angle = 999

    expect(state.getSnapshot().devices[0]!.steppers.m1!.angle).toBe(12)
  })

  it('removes a device and its feeds when retained status is cleared', () => {
    const state = createFleetState()
    const events: unknown[] = []
    state.subscribe(event => events.push(event))
    state.receiveMqttMessage('node/bench-a/status', status, 'node')
    state.receiveMqttMessage('node/bench-a/m1/angle', '1', 'node')
    state.receiveMqttMessage('node/bench-a/m2/angle', '2', 'node')
    state.recordTx('bench-a', 'node/bench-a/m1/command', '{"cmd":"stop"}')
    state.recordTx('bench-a', 'node/bench-a/m2/command', '{"cmd":"stop"}')

    state.receiveMqttMessage('node/bench-a/status', '', 'node')

    expect(state.getSnapshot().devices).toEqual([])
    expect(state.getFeed('tx', 'bench-a')).toEqual([])
    expect(state.getFeed('rx', 'bench-a')).toEqual([])
    expect(events.at(-1)).toEqual({ type: 'removed', id: 'bench-a' })
  })

  it('keeps bounded RX and TX histories', () => {
    const state = createFleetState(100)
    for (let index = 0; index < 105; index++) {
      state.receiveMqttMessage('node/bench-a/m1/angle', String(index), 'node')
      state.recordTx('bench-a', `node/bench-a/m1/command`, String(index))
    }

    expect(state.getFeed('rx', 'bench-a')).toHaveLength(100)
    expect(state.getFeed('rx', 'bench-a')[0]!.payload).toBe('5')
    expect(state.getFeed('tx', 'bench-a')).toHaveLength(100)
    expect(state.getFeed('tx', 'bench-a')[0]!.payload).toBe('5')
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
