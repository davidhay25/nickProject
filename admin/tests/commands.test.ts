import { describe, expect, it } from 'vitest'
import { commandToPublish, validateCommand } from '../shared/commands'
import type { DeviceCommand } from '../shared/commands'

function motor(value: Record<string, unknown>, name = 'm1') {
  return { cmd: 'motor', motor: name, value }
}

describe('device commands', () => {
  it('validates a trimmed device name', () => {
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

  it('rejects invalid device command values and extra fields', () => {
    expect(validateCommand({ cmd: 'rename', value: 'bad/name' }, 15)).toContain('cannot contain')
    expect(validateCommand({ cmd: 'rename', value: '   ' }, 15)).toContain('empty')
    expect(validateCommand({ cmd: 'getnote', value: true }, 15)).toContain('unexpected fields')
    expect(validateCommand({ cmd: 'restart' }, 15)).toContain('Unknown')
  })

  it('no longer accepts the old flat motor commands', () => {
    for (const cmd of ['speed', 'direction', 'start', 'stop', 'reverse', 'goto', 'setZero', 'stepperCommand']) {
      expect(validateCommand({ cmd, value: 1 }, 15)).toContain('Unknown')
    }
  })
})

describe('motor commands', () => {
  it('validates run and set with optional speed and direction', () => {
    expect(validateCommand(motor({ cmd: 'run', speed: 8.5, direction: 'ccw' }), 15)).toEqual({
      cmd: 'motor', motor: 'm1', value: { cmd: 'run', speed: 8.5, direction: 'ccw' },
    })
    expect(validateCommand(motor({ cmd: 'run' }, 'm2'), 15)).toEqual({
      cmd: 'motor', motor: 'm2', value: { cmd: 'run' },
    })
    expect(validateCommand(motor({ cmd: 'set', speed: 0 }), 15)).toEqual({
      cmd: 'motor', motor: 'm1', value: { cmd: 'set', speed: 0 },
    })
  })

  it('validates stop, reverse and setZero, with an optional id', () => {
    for (const cmd of ['stop', 'reverse', 'setZero']) {
      expect(validateCommand(motor({ cmd }), 15)).toEqual({ cmd: 'motor', motor: 'm1', value: { cmd } })
      expect(validateCommand(motor({ cmd, id: 'x1' }), 15)).toEqual({
        cmd: 'motor', motor: 'm1', value: { cmd, id: 'x1' },
      })
    }
  })

  it('validates goto and move', () => {
    expect(validateCommand(motor({ cmd: 'goto', position: 359.9 }), 15)).toEqual({
      cmd: 'motor', motor: 'm1', value: { cmd: 'goto', position: 359.9 },
    })
    expect(validateCommand(motor({ cmd: 'move', direction: 'cw', speed: 10, degrees: 90 }), 15)).toEqual({
      cmd: 'motor', motor: 'm1', value: { cmd: 'move', direction: 'cw', speed: 10, degrees: 90 },
    })
    expect(validateCommand(motor({ cmd: 'move', direction: 'ccw', speed: 10, position: 0 }), 15)).toEqual({
      cmd: 'motor', motor: 'm1', value: { cmd: 'move', direction: 'ccw', speed: 10, position: 0 },
    })
  })

  it('rejects invalid motor command values', () => {
    expect(validateCommand(motor({ cmd: 'run', speed: -0.5 }), 15)).toContain('between 0 and 15')
    expect(validateCommand(motor({ cmd: 'run', speed: 15.1 }), 15)).toContain('between 0 and 15')
    expect(validateCommand(motor({ cmd: 'run', speed: Number.NaN }), 15)).toContain('finite number')
    expect(validateCommand(motor({ cmd: 'set', direction: 'left' }), 15)).toContain('Direction')
    expect(validateCommand(motor({ cmd: 'goto', position: 360 }), 15)).toContain('359.9')
    expect(validateCommand(motor({ cmd: 'goto' }), 15)).toContain('Angle')
    expect(validateCommand(motor({ cmd: 'stop', value: true }), 15)).toContain('unexpected fields')
    expect(validateCommand(motor({ cmd: 'stop', speed: 5 }), 15)).toContain('unexpected fields')
    expect(validateCommand(motor({ cmd: 'restart' }), 15)).toContain('Unknown')
    expect(validateCommand(motor({ cmd: 'stop', id: '' }), 15)).toContain('Id')
    expect(validateCommand(motor({ cmd: 'stop', id: 'x'.repeat(65) }), 15)).toContain('Id')
    expect(validateCommand(motor({ cmd: 'stop', identifier: null }), 15)).toContain('Identifier')
  })

  it('rejects a move with neither degrees nor position, or without direction or speed', () => {
    expect(validateCommand(motor({ cmd: 'move', direction: 'cw', speed: 10 }), 15)).toContain('degrees or position')
    expect(validateCommand(motor({ cmd: 'move', direction: 'cw', speed: 10, degrees: 0 }), 15)).toContain('degrees or position')
    expect(validateCommand(motor({ cmd: 'move', speed: 10, degrees: 5 }), 15)).toContain('Direction')
    expect(validateCommand(motor({ cmd: 'move', direction: 'cw', degrees: 5 }), 15)).toContain('Speed')
  })

  it('rejects bad motor names and a malformed envelope', () => {
    for (const name of ['', 'a/b', 'a+b', 'a#', 'a b', 'x'.repeat(33), 5]) {
      expect(validateCommand({ cmd: 'motor', motor: name, value: { cmd: 'stop' } }, 15)).toContain('Motor name')
    }
    expect(validateCommand({ cmd: 'motor', value: { cmd: 'stop' } }, 15)).toContain('needs a motor')
    expect(validateCommand({ cmd: 'motor', motor: 'm1' }, 15)).toContain('needs a motor')
    expect(validateCommand({ cmd: 'motor', motor: 'm1', value: [] }, 15)).toContain('object')
    expect(validateCommand({ cmd: 'motor', motor: 'm1', value: { cmd: 'stop' }, extra: 1 }, 15)).toContain('needs a motor')
  })

  it('maps every motor command to <base>/<motor>/command as JSON', () => {
    const bodies = [
      { cmd: 'run', speed: 8.5 },
      { cmd: 'set', direction: 'cw' },
      { cmd: 'stop' },
      { cmd: 'reverse' },
      { cmd: 'goto', position: 90 },
      { cmd: 'setZero' },
      { cmd: 'move', direction: 'cw', speed: 8, degrees: 45, id: 'a1', identifier: 2 },
    ] as const

    for (const value of bodies) {
      const command: DeviceCommand = { cmd: 'motor', motor: 'm2', value: { ...value } }
      const out = commandToPublish('/node/', 'bench-a', command)
      expect(out.topic).toBe('node/bench-a/m2/command')
      expect(JSON.parse(out.payload)).toEqual(value)
    }
  })

  it('addresses different motors of one device to different topics', () => {
    const body = { cmd: 'stop' } as const
    expect(commandToPublish('node', 'a', { cmd: 'motor', motor: 'm1', value: body }).topic).toBe('node/a/m1/command')
    expect(commandToPublish('node', 'a', { cmd: 'motor', motor: 'm3', value: body }).topic).toBe('node/a/m3/command')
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
