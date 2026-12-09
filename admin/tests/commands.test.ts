import { describe, expect, it } from 'vitest'
import { commandToPublish, validateCommand } from '../shared/commands'
import type { DeviceCommand } from '../shared/commands'

describe('device commands', () => {
  it('validates speed, direction, goto and a trimmed device name', () => {
    expect(validateCommand({ cmd: 'speed', value: 8.5 }, 15)).toEqual({ cmd: 'speed', value: 8.5 })
    expect(validateCommand({ cmd: 'direction', value: 'ccw' }, 15)).toEqual({ cmd: 'direction', value: 'ccw' })
    expect(validateCommand({ cmd: 'goto', value: 359.9 }, 15)).toEqual({ cmd: 'goto', value: 359.9 })
    expect(validateCommand({ cmd: 'rename', value: ' bench-b ' }, 15)).toEqual({ cmd: 'rename', value: 'bench-b' })
  })

  it('validates and maps note commands', () => {
    expect(validateCommand({ cmd: 'getnote' }, 15)).toEqual({ cmd: 'getnote' })
    expect(validateCommand({ cmd: 'setnote', value: 'a\nb' }, 15)).toEqual({ cmd: 'setnote', value: 'a\nb' })
    expect(validateCommand({ cmd: 'setnote', value: 5 }, 15)).toContain('string')
    expect(validateCommand({ cmd: 'setnote', value: 'x'.repeat(1025) }, 15)).toContain('1024')
    expect(commandToPublish('node', 'a', { cmd: 'getnote' })).toEqual({ topic: 'node/a/getnote', payload: '' })
    expect(commandToPublish('node', 'a', { cmd: 'setnote', value: 'hi' })).toEqual({ topic: 'node/a/setnote', payload: 'hi' })
  })

  it('rejects invalid command values and extra fields', () => {
    expect(validateCommand({ cmd: 'speed', value: -0.5 }, 15)).toContain('between 0 and 15')
    expect(validateCommand({ cmd: 'speed', value: 15.1 }, 15)).toContain('between 0 and 15')
    expect(validateCommand({ cmd: 'speed', value: Number.NaN }, 15)).toContain('finite number')
    expect(validateCommand({ cmd: 'direction', value: 'left' }, 15)).toContain('Direction')
    expect(validateCommand({ cmd: 'goto', value: 360 }, 15)).toContain('359.9')
    expect(validateCommand({ cmd: 'rename', value: 'bad/name' }, 15)).toContain('cannot contain')
    expect(validateCommand({ cmd: 'rename', value: '   ' }, 15)).toContain('empty')
    expect(validateCommand({ cmd: 'stop', value: true }, 15)).toContain('unexpected fields')
    expect(validateCommand({ cmd: 'restart' }, 15)).toContain('Unknown')
  })

  it('maps every command to a non-retained topic and payload', () => {
    const cases: Array<[DeviceCommand, string, string]> = [
      [{ cmd: 'speed', value: 8.5 }, 'speed', '8.5'],
      [{ cmd: 'direction', value: 'cw' }, 'direction', 'cw'],
      [{ cmd: 'start' }, 'start', ''],
      [{ cmd: 'stop' }, 'stop', ''],
      [{ cmd: 'reverse' }, 'reverse', ''],
      [{ cmd: 'goto', value: 90 }, 'goto', '90'],
      [{ cmd: 'rename', value: 'bench-b' }, 'rename', 'bench-b'],
    ]

    for (const [command, leaf, payload] of cases) {
      expect(commandToPublish('/node/', 'bench-a', command)).toEqual({
        topic: `node/bench-a/${leaf}`,
        payload,
      })
    }
  })
})
describe('features command', () => {
  it('validates and publishes feature flags', () => {
    const cmd = validateCommand({ cmd: 'features', value: { stepper: false } }, 15)
    expect(cmd).toEqual({ cmd: 'features', value: { stepper: false } })
    expect(commandToPublish('node', 'bench-a', cmd as never)).toEqual({
      topic: 'node/bench-a/features',
      payload: '{"stepper":false}',
    })
    expect(typeof validateCommand({ cmd: 'features', value: { stepper: 'no' } }, 15)).toBe('string')
    expect(typeof validateCommand({ cmd: 'features', value: {} }, 15)).toBe('string')
  })
})
