export type DeviceCommand =
  | { cmd: 'motor'; motor: string; value: MotorCommandBody }
  | { cmd: 'rename'; value: string }
  | { cmd: 'features'; value: Record<string, boolean> }
  | { cmd: 'getnote' }
  | { cmd: 'interval'; value: number }
  | { cmd: 'setnote'; value: string }

export type MotorCmd = 'run' | 'set' | 'stop' | 'reverse' | 'move' | 'goto' | 'setZero'

/** Body of one motor command: the JSON published to `<base>/<motor>/command`. */
export interface MotorCommandBody {
  cmd: MotorCmd
  speed?: number
  direction?: 'cw' | 'ccw'
  degrees?: number
  position?: number
  /** Optional: a command with an id gets a reply on `<base>/<motor>/response`. */
  id?: string
  identifier?: string | number
}

type CommandPayload = Record<string, unknown>

function hasKeys(command: CommandPayload, keys: string[]): boolean {
  return Object.keys(command).length === keys.length && keys.every(key => key in command)
}

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

export function isValidMotorName(name: unknown): name is string {
  return typeof name === 'string' && name.length > 0 && name.length <= 32 && !/[/+#\s]/.test(name)
}

function validateMotorBody(value: unknown, maxRpm: number): MotorCommandBody | string {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return 'Motor command must be an object'
  }

  const v = value as CommandPayload
  const allowed: Record<string, string[]> = {
    run: ['speed', 'direction'],
    set: ['speed', 'direction'],
    stop: [],
    reverse: [],
    setZero: [],
    goto: ['position'],
    move: ['direction', 'speed', 'degrees', 'position'],
  }
  const cmd = v.cmd as string
  if (typeof cmd !== 'string' || !(cmd in allowed)) {
    return 'Unknown motor command'
  }
  const fields = [...allowed[cmd]!, 'cmd', 'id', 'identifier']
  if (Object.keys(v).some(key => !fields.includes(key))) {
    return 'Command has unexpected fields'
  }

  const body: MotorCommandBody = { cmd: cmd as MotorCmd }
  if ('id' in v) {
    if (typeof v.id !== 'string' || !v.id.trim() || v.id.length > 64) {
      return 'Id must be a non-empty string'
    }
    body.id = v.id
  }
  if ('identifier' in v) {
    if (typeof v.identifier !== 'string' && typeof v.identifier !== 'number') {
      return 'Identifier must be a string or number'
    }
    body.identifier = v.identifier
  }

  if ('speed' in v) {
    if (!isFiniteNumber(v.speed)) {
      return 'Speed must be a finite number'
    }
    if (v.speed < 0 || v.speed > maxRpm) {
      return `Speed must be between 0 and ${maxRpm} RPM`
    }
    body.speed = v.speed
  }
  if ('direction' in v) {
    if (v.direction !== 'cw' && v.direction !== 'ccw') {
      return 'Direction must be cw or ccw'
    }
    body.direction = v.direction
  }
  if ('degrees' in v) {
    if (!isFiniteNumber(v.degrees) || v.degrees < 0) {
      return 'Degrees must be a number >= 0'
    }
    body.degrees = v.degrees
  }
  if ('position' in v) {
    if (!isFiniteNumber(v.position)) {
      return 'Position must be a finite number'
    }
    // goto uses the 0..359.9 dial range; move measures 0..360 in its direction.
    const maxPosition = cmd === 'goto' ? 359.9 : 360
    if (v.position < 0 || v.position > maxPosition) {
      return cmd === 'goto'
        ? 'Angle must be between 0 and 359.9 degrees'
        : 'Position must be between 0 and 360'
    }
    body.position = v.position
  }

  if (cmd === 'goto' && body.position === undefined) {
    return 'Angle must be a finite number'
  }
  if (cmd === 'move') {
    if (body.direction === undefined) {
      return 'Direction must be cw or ccw'
    }
    if (body.speed === undefined) {
      return `Speed must be between 0 and ${maxRpm} RPM`
    }
    if (!body.degrees && body.position === undefined) {
      return 'Move needs degrees or position'
    }
  }
  return body
}

export function validateCommand(value: unknown, maxRpm: number): DeviceCommand | string {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return 'Command must be an object'
  }

  const command = value as CommandPayload
  switch (command.cmd) {
    case 'motor': {
      if (!hasKeys(command, ['cmd', 'motor', 'value'])) {
        return 'Motor command needs a motor and a value'
      }
      if (!isValidMotorName(command.motor)) {
        return 'Motor name must be a short name without /, +, # or whitespace'
      }
      const body = validateMotorBody(command.value, maxRpm)
      return typeof body === 'string' ? body : { cmd: 'motor', motor: command.motor, value: body }
    }
    case 'getnote':
      return hasKeys(command, ['cmd']) ? { cmd: 'getnote' } : 'Command has unexpected fields'
    case 'rename':
      if (!hasKeys(command, ['cmd', 'value']) || typeof command.value !== 'string') {
        return 'Device name must be a string'
      }
      {
        const name = command.value.trim()
        if (!name) {
          return 'Device name cannot be empty'
        }
        if ([...name].some(character => '/+#'.includes(character) || /\s/.test(character) || character === '\x7f')) {
          return 'Device name cannot contain /, +, # or whitespace'
        }
        return { cmd: 'rename', value: name }
      }
    case 'interval':
      if (!hasKeys(command, ['cmd', 'value']) || typeof command.value !== 'number' || !Number.isInteger(command.value)) {
        return 'Interval must be a whole number of seconds'
      }
      if (command.value < 1 || command.value > 86400) {
        return 'Interval must be between 1 and 86400 seconds'
      }
      return { cmd: 'interval', value: command.value }
    case 'setnote':
      if (!hasKeys(command, ['cmd', 'value']) || typeof command.value !== 'string') {
        return 'Note must be a string'
      }
      if (new TextEncoder().encode(command.value).length > 1024) {
        return 'Note must be at most 1024 bytes'
      }
      return { cmd: 'setnote', value: command.value }
    case 'features': {
      const flags = command.value
      if (
        !hasKeys(command, ['cmd', 'value'])
        || !flags || typeof flags !== 'object' || Array.isArray(flags)
        || Object.keys(flags).length === 0
        || !Object.entries(flags).every(([key, flag]) => /^[a-z0-9_]+$/.test(key) && typeof flag === 'boolean')
      ) {
        return 'Features must be an object of true/false values'
      }
      return { cmd: 'features', value: { ...(flags as Record<string, boolean>) } }
    }
    default:
      return 'Unknown device command'
  }
}

export function commandToPublish(
  prefix: string,
  id: string,
  command: DeviceCommand,
): { topic: string; payload: string } {
  const base = `${prefix.split('/').filter(Boolean).join('/') || 'node'}/${id}`
  switch (command.cmd) {
    case 'motor':
      return { topic: `${base}/${command.motor}/command`, payload: JSON.stringify(command.value) }
    case 'rename':
    case 'interval':
    case 'setnote':
      return { topic: `${base}/${command.cmd}`, payload: String(command.value) }
    case 'features':
      return { topic: `${base}/features`, payload: JSON.stringify(command.value) }
    case 'getnote':
      return { topic: `${base}/${command.cmd}`, payload: '' }
  }
}