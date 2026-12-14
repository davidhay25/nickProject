import { describe, expect, it } from 'vitest'
import { commandToPublish, validateCommand } from '../shared/commands'
import { parseFleetMessage } from '../shared/mqttTopics'

const valid = { device: 'dev1', id: 'abc', identifier: 3, direction: 'cw', speed: 10, degrees: 90, position: 0 }

function cmd(overrides: Record<string, unknown> = {}) {
  return { cmd: 'stepperCommand', value: { ...valid, ...overrides } }
}

describe('stepperCommand validation', () => {
  it('accepts a valid command', () => {
    expect(validateCommand(cmd(), 15)).toEqual({ cmd: 'stepperCommand', value: valid })
    expect(validateCommand(cmd({ identifier: 'step-1', direction: 'ccw' }), 15)).toMatchObject({
      value: { identifier: 'step-1', direction: 'ccw' },
    })
  })

  it('strips unknown value fields', () => {
    expect(validateCommand(cmd({ extra: 1 }), 15)).toEqual({ cmd: 'stepperCommand', value: valid })
  })

  it('rejects bad fields', () => {
    expect(validateCommand(cmd({ id: '' }), 15)).toContain('Id')
    expect(validateCommand(cmd({ id: 'x'.repeat(65) }), 15)).toContain('Id')
    expect(validateCommand(cmd({ identifier: null }), 15)).toContain('Identifier')
    expect(validateCommand(cmd({ direction: 'left' }), 15)).toContain('Direction')
    expect(validateCommand(cmd({ speed: -1 }), 15)).toContain('Speed')
    expect(validateCommand(cmd({ speed: 16 }), 15)).toContain('Speed')
    expect(validateCommand(cmd({ speed: Number.NaN }), 15)).toContain('Speed')
    expect(validateCommand(cmd({ degrees: -1 }), 15)).toContain('Degrees')
    expect(validateCommand(cmd({ degrees: '5' }), 15)).toContain('Degrees')
    expect(validateCommand(cmd({ position: 361 }), 15)).toContain('Position')
    expect(validateCommand(cmd({ position: -1 }), 15)).toContain('Position')
  })

  it('rejects a missing or non-object value', () => {
    expect(validateCommand({ cmd: 'stepperCommand' }, 15)).toContain('object')
    expect(validateCommand({ cmd: 'stepperCommand', value: [] }, 15)).toContain('object')
    expect(validateCommand({ cmd: 'stepperCommand', value: 'x' }, 15)).toContain('object')
  })

  it('validates setZero', () => {
    expect(validateCommand({ cmd: 'setZero' }, 15)).toEqual({ cmd: 'setZero' })
    expect(validateCommand({ cmd: 'setZero', value: 1 }, 15)).toContain('unexpected fields')
  })

  it('maps to MQTT topics', () => {
    expect(commandToPublish('node', 'a', { cmd: 'setZero' })).toEqual({ topic: 'node/a/setZero', payload: '' })
    const out = commandToPublish('node', 'a', { cmd: 'stepperCommand', value: valid as never })
    expect(out.topic).toBe('node/a/stepperCommand')
    expect(JSON.parse(out.payload)).toEqual(valid)
  })
})

describe('stepperCommandResponse parsing', () => {
  it('parses a completed response', () => {
    const payload = JSON.stringify({ ...valid, outcome: 'completed', position: 90 })
    expect(parseFleetMessage('node/a/stepperCommandResponse', payload, 'node')).toEqual({
      deviceId: 'a',
      kind: 'stepperResponse',
      response: { ...valid, outcome: 'completed', position: 90 },
    })
  })

  it('parses an interrupted response', () => {
    const msg = parseFleetMessage('node/a/stepperCommandResponse', '{"id":"x","outcome":"interrupted"}', 'node')
    expect(msg).toMatchObject({ kind: 'stepperResponse', response: { id: 'x', outcome: 'interrupted' } })
  })

  it('rejects invalid payloads', () => {
    for (const payload of ['not json', '[]', 'null', '{}', '{"outcome":"weird"}']) {
      expect(parseFleetMessage('node/a/stepperCommandResponse', payload, 'node')).toBeNull()
    }
  })
})
