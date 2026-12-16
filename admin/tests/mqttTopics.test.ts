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

  it('subscribes to status, per-motor angle and response, online and environment for every device', () => {
    expect(getFleetSubscriptions('//node//')).toEqual([
      'node/+/status',
      'node/+/+/angle',
      'node/+/online',
      'node/+/environment',
      'node/+/note',
      'node/+/event',
      'node/+/+/response',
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

  it('parses status with a steppers map and optional fields', () => {
    expect(parseFleetMessage(
      'node/bench-a/status',
      JSON.stringify({
        name: 'bench-a',
        ip: '192.0.2.3',
        board: 'pico',
        stepper_count: 2,
        steppers: {
          m1: { running: true, speed: 8, direction: 'cw', goto: null, angle: 91.5, actual_rpm: 7.25 },
          m2: { running: false, speed: 0, direction: 'ccw', goto: 90, angle: 10 },
        },
      }),
      'node',
    )).toEqual({
      deviceId: 'bench-a',
      kind: 'status',
      status: {
        name: 'bench-a',
        ip: '192.0.2.3',
        board: 'pico',
        stepper_count: 2,
        steppers: {
          m1: { running: true, speed: 8, direction: 'cw', goto: null, angle: 91.5, actual_rpm: 7.25 },
          m2: { running: false, speed: 0, direction: 'ccw', goto: 90, angle: 10 },
        },
      },
    })
  })

  it('accepts a status without steppers (stepper feature off) as having no motors', () => {
    expect(parseFleetMessage(
      'node/bench-a/status',
      '{"name":"bench-a","ip":"192.0.2.3"}',
      'node',
    )).toMatchObject({ kind: 'status', status: { name: 'bench-a', steppers: {} } })
  })

  it('rejects a status with a malformed steppers map', () => {
    const bad = (steppers: unknown) => parseFleetMessage(
      'node/bench-a/status',
      JSON.stringify({ name: 'bench-a', ip: '1.2.3.4', steppers }),
      'node',
    )
    expect(bad([])).toBeNull()
    expect(bad({ m1: { running: 'yes', speed: 8, direction: 'cw', goto: null, angle: 0 } })).toBeNull()
    expect(bad({ m1: { running: true, speed: 8, direction: 'left', goto: null, angle: 0 } })).toBeNull()
    expect(bad({ 'm/1': { running: true, speed: 8, direction: 'cw', goto: null, angle: 0 } })).toBeNull()
  })

  it('parses per-motor angle and online updates', () => {
    expect(parseFleetMessage('node/bench-a/m2/angle', '42.5', 'node')).toEqual({
      deviceId: 'bench-a', kind: 'angle', motorId: 'm2', angle: 42.5,
    })
    expect(parseFleetMessage('node/bench-a/online', '0', 'node')).toEqual({
      deviceId: 'bench-a', kind: 'online', online: false,
    })
  })

  it('parses completed, interrupted and rejected motor responses', () => {
    const completed = { cmd: 'move', id: 'abc', direction: 'cw', speed: 10, degrees: 90, outcome: 'completed', position: 90 }
    expect(parseFleetMessage('node/a/m2/response', JSON.stringify(completed), 'node')).toEqual({
      deviceId: 'a', kind: 'response', motorId: 'm2', response: completed,
    })
    expect(parseFleetMessage('node/a/m1/response', '{"id":"x","outcome":"interrupted"}', 'node')).toMatchObject({
      kind: 'response', motorId: 'm1', response: { id: 'x', outcome: 'interrupted' },
    })
    expect(parseFleetMessage('node/a/m1/response', '{"id":"x","outcome":"rejected","error":"bad"}', 'node')).toMatchObject({
      response: { outcome: 'rejected', error: 'bad' },
    })
  })

  it('parses a limit response, with and without an active command', () => {
    const withCommand = { cmd: 'move', id: 'abc', outcome: 'limit', switch: 'm1_max', limit: 'max', position: 187.5 }
    expect(parseFleetMessage('node/a/m1/response', JSON.stringify(withCommand), 'node')).toEqual({
      deviceId: 'a', kind: 'response', motorId: 'm1', response: withCommand,
    })
    const bare = { outcome: 'limit', switch: 'm2_min', limit: 'min', position: 3 }
    expect(parseFleetMessage('node/a/m2/response', JSON.stringify(bare), 'node')).toEqual({
      deviceId: 'a', kind: 'response', motorId: 'm2', response: bare,
    })
  })

  it('rejects invalid motor responses', () => {
    for (const payload of [
      'not json', '[]', 'null', '{}', '{"outcome":"weird"}',
      '{"outcome":"limit","limit":"middle"}', '{"outcome":"limit","switch":3}',
    ]) {
      expect(parseFleetMessage('node/a/m1/response', payload, 'node')).toBeNull()
    }
  })

  it('treats an empty status as removal for retained and live deliveries', () => {
    expect(parseFleetMessage('node/bench-a/status', '', 'node')).toEqual({
      deviceId: 'bench-a', kind: 'removed',
    })
  })

  it('ignores malformed payloads and unrelated topics', () => {
    expect(parseFleetMessage('node/bench-a/status', '{bad json', 'node')).toBeNull()
    expect(parseFleetMessage('node/bench-a/m1/angle', 'not-a-number', 'node')).toBeNull()
    expect(parseFleetMessage('other/bench-a/m1/angle', '1', 'node')).toBeNull()
    expect(parseFleetMessage('node/bench-a/m1/other', '1', 'node')).toBeNull()
    expect(parseFleetMessage('node/bench-a/+/angle', '1', 'node')).toBeNull()
    expect(parseFleetMessage('node/bench-a/angle', '1', 'node')).toBeNull()
    expect(parseFleetMessage('node/bench-a/m1/m2/angle', '1', 'node')).toBeNull()
    expect(parseFleetMessage('node/bench-a/online', 'maybe', 'node')).toBeNull()
  })
})