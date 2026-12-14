import { describe, expect, it } from 'vitest'
import { getFleetSubscriptions, parseFleetMessage } from '../shared/mqttTopics'

describe('fleet MQTT topics', () => {
  it('parses environment readings and clears', () => {
    expect(parseFleetMessage(
      'node/a/environment',
      '{"sensor":"bme280","temperature":21.4,"humidity":45.2,"pressure":1013.2}',
      'node',
    )).toEqual({
      deviceId: 'a',
      kind: 'environment',
      environment: { sensor: 'bme280', temperature: 21.4, humidity: 45.2, pressure: 1013.2 },
    })
    expect(parseFleetMessage('node/a/environment', '', 'node')).toEqual({
      deviceId: 'a', kind: 'environment', environment: null,
    })
    expect(parseFleetMessage('node/a/environment', '{"sensor":"x"}', 'node')).toBeNull()
  })

  it('subscribes to status, angle, online and environment for every device', () => {
    expect(getFleetSubscriptions('//node//')).toEqual([
      'node/+/status',
      'node/+/angle',
      'node/+/online',
      'node/+/environment',
      'node/+/note',
      'node/+/event',
      'node/+/stepperCommandResponse',
    ])
  })

  it('parses GPIO event messages', () => {
    expect(parseFleetMessage('node/a/event', '{"name":"door","state":"high"}', 'node')).toEqual({
      deviceId: 'a', kind: 'event', name: 'door', state: 'high',
    })
    expect(parseFleetMessage('node/a/event', 'junk', 'node')).toBeNull()
  })

  it('parses note messages, including an empty note', () => {
    expect(parseFleetMessage('node/a/note', 'hello\nworld', 'node')).toEqual({
      deviceId: 'a', kind: 'note', note: 'hello\nworld',
    })
    expect(parseFleetMessage('node/a/note', '', 'node')).toEqual({
      deviceId: 'a', kind: 'note', note: '',
    })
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