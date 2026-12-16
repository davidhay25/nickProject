import { describe, expect, it } from 'vitest'
import { commandToPublish, validateCommand } from '../shared/commands'
import { parseFleetMessage } from '../shared/mqttTopics'

const valid = { cmd: 'move', id: 'abc', identifier: 3, direction: 'cw', speed: 10, degrees: 90, position: 0 }

function move(overrides: Record<string, unknown> = {}, motor = 'm1') {
  return { cmd: 'motor', motor, value: { ...valid, ...overrides } }
}

describe('move command validation', () => {
  it('accepts a valid move', () => {
    expect(validateCommand(move(), 15)).toEqual({ cmd: 'motor', motor: 'm1', value: valid })
    expect(validateCommand(move({ identifier: 'step-1', direction: 'ccw' }), 15)).toMatchObject({
      value: { identifier: 'step-1', direction: 'ccw' },
    })
  })

  it('rejects unknown value fields', () => {
    expect(validateCommand(move({ extra: 1 }), 15)).toContain('unexpected fields')
  })

  it('rejects bad fields', () => {
    expect(validateCommand(move({ id: '' }), 15)).toContain('Id')
    expect(validateCommand(move({ id: 'x'.repeat(65) }), 15)).toContain('Id')
    expect(validateCommand(move({ identifier: null }), 15)).toContain('Identifier')
    expect(validateCommand(move({ direction: 'left' }), 15)).toContain('Direction')
    expect(validateCommand(move({ speed: -1 }), 15)).toContain('Speed')
    expect(validateCommand(move({ speed: 16 }), 15)).toContain('Speed')
    expect(validateCommand(move({ speed: Number.NaN }), 15)).toContain('Speed')
    expect(validateCommand(move({ degrees: -1 }), 15)).toContain('Degrees')
    expect(validateCommand(move({ degrees: '5' }), 15)).toContain('Degrees')
    expect(validateCommand(move({ position: 361 }), 15)).toContain('Position')
    expect(validateCommand(move({ position: -1 }), 15)).toContain('Position')
  })

  it('rejects a missing or non-object value', () => {
    expect(validateCommand({ cmd: 'motor', motor: 'm1' }, 15)).toContain('motor')
    expect(validateCommand({ cmd: 'motor', motor: 'm1', value: [] }, 15)).toContain('object')
    expect(validateCommand({ cmd: 'motor', motor: 'm1', value: 'x' }, 15)).toContain('object')
  })

  it('maps to the motor command topic', () => {
    const out = commandToPublish('node', 'a', move({}, 'm3') as never)
    expect(out.topic).toBe('node/a/m3/command')
    expect(JSON.parse(out.payload)).toEqual(valid)
  })
})

describe('motor response parsing', () => {
  it('parses a completed move response for a motor', () => {
    const payload = JSON.stringify({ ...valid, outcome: 'completed', position: 90 })
    expect(parseFleetMessage('node/a/m1/response', payload, 'node')).toEqual({
      deviceId: 'a',
      kind: 'response',
      motorId: 'm1',
      response: { ...valid, outcome: 'completed', position: 90 },
    })
  })

  it('parses a limit response that interrupted a move', () => {
    const payload = JSON.stringify({ ...valid, outcome: 'limit', switch: 'm2_min', limit: 'min', position: 12.5 })
    expect(parseFleetMessage('node/a/m2/response', payload, 'node')).toMatchObject({
      kind: 'response',
      motorId: 'm2',
      response: { id: 'abc', outcome: 'limit', switch: 'm2_min', limit: 'min', position: 12.5 },
    })
  })

  it('ignores the removed flat response topic', () => {
    expect(parseFleetMessage('node/a/stepperCommandResponse', '{"outcome":"completed"}', 'node')).toBeNull()
  })
})
