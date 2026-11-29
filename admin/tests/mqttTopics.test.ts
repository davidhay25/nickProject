import { describe, expect, it } from 'vitest'
import { getFleetSubscriptions, parseFleetMessage } from '../shared/mqttTopics'

describe('fleet MQTT topics', () => {
  it('subscribes to status, angle and online for every device', () => {
    expect(getFleetSubscriptions('//node//')).toEqual([
      'node/+/status',
      'node/+/angle',
      'node/+/online',
    ])
  })

  it('parses status with optional fields', () => {
    expect(parseFleetMessage(
      'node/bench-a/status',
      '{"name":"bench-a","ip":"192.0.2.3","board":"pico","running":true,"speed":8,"direction":"cw","goto":null,"angle":91.5,"actual_rpm":7.25}',
      'node',
    )).toEqual({
      deviceId: 'bench-a',
      kind: 'status',
      status: {
        name: 'bench-a',
        ip: '192.0.2.3',
        board: 'pico',
        running: true,
        speed: 8,
        direction: 'cw',
        goto: null,
        angle: 91.5,
        actual_rpm: 7.25,
      },
    })
  })

  it('accepts status from older firmware without optional fields', () => {
    expect(parseFleetMessage(
      'node/bench-a/status',
      '{"name":"bench-a","ip":"192.0.2.3","running":false,"speed":8,"direction":"ccw","goto":90,"angle":10}',
      'node',
    )).toMatchObject({ kind: 'status', status: { direction: 'ccw', angle: 10 } })
  })

  it('parses angle and online updates', () => {
    expect(parseFleetMessage('node/bench-a/angle', '42.5', 'node')).toEqual({
      deviceId: 'bench-a', kind: 'angle', angle: 42.5,
    })
    expect(parseFleetMessage('node/bench-a/online', '0', 'node')).toEqual({
      deviceId: 'bench-a', kind: 'online', online: false,
    })
  })

  it('treats an empty status as removal for retained and live deliveries', () => {
    expect(parseFleetMessage('node/bench-a/status', '', 'node')).toEqual({
      deviceId: 'bench-a', kind: 'removed',
    })
  })

  it('ignores malformed payloads and unrelated topics', () => {
    expect(parseFleetMessage('node/bench-a/status', '{bad json', 'node')).toBeNull()
    expect(parseFleetMessage('node/bench-a/angle', 'not-a-number', 'node')).toBeNull()
    expect(parseFleetMessage('other/bench-a/angle', '1', 'node')).toBeNull()
    expect(parseFleetMessage('node/bench-a/other/angle', '1', 'node')).toBeNull()
    expect(parseFleetMessage('node/bench-a/online', 'maybe', 'node')).toBeNull()
  })
})