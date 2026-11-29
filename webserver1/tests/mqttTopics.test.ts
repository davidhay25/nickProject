import { describe, expect, it } from 'vitest'
import { getMonitorSubscriptions, parseStepperMessage } from '../shared/mqttTopics'

describe('MQTT monitor topics', () => {
  it('subscribes to shared and device-identified telemetry', () => {
    expect(getMonitorSubscriptions('stepper')).toEqual([
      'stepper/angle',
      'stepper/status',
      'stepper/+/angle',
      'stepper/+/status',
    ])
  })

  it('parses the current shared angle topic', () => {
    expect(parseStepperMessage('stepper/angle', '42.5', 'stepper')).toEqual({
      deviceId: 'stepper',
      kind: 'angle',
      angle: 42.5,
    })
  })

  it('parses status messages for a device-specific topic', () => {
    expect(parseStepperMessage(
      'stepper/bench-a/status',
      '{"running":true,"speed":8,"direction":"cw","goto":null,"angle":91.5}',
      'stepper',
    )).toEqual({
      deviceId: 'bench-a',
      kind: 'status',
      status: { running: true, speed: 8, direction: 'cw', goto: null, angle: 91.5 },
    })
  })

  it('ignores malformed payloads and unrelated topics', () => {
    expect(parseStepperMessage('stepper/status', '{bad json', 'stepper')).toBeNull()
    expect(parseStepperMessage('stepper/angle', ' ', 'stepper')).toBeNull()
    expect(parseStepperMessage('other/angle', '1', 'stepper')).toBeNull()
    expect(parseStepperMessage('stepper/bench-a/extra/angle', '1', 'stepper')).toBeNull()
  })
})