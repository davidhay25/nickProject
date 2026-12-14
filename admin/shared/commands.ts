export type DeviceCommand =
  | { cmd: 'speed'; value: number }
  | { cmd: 'direction'; value: 'cw' | 'ccw' }
  | { cmd: 'start' }
  | { cmd: 'stop' }
  | { cmd: 'reverse' }
  | { cmd: 'goto'; value: number }
  | { cmd: 'rename'; value: string }
  | { cmd: 'features'; value: Record<string, boolean> }
  | { cmd: 'getnote' }
  | { cmd: 'interval'; value: number }
  | { cmd: 'setnote'; value: string }
  | { cmd: 'setZero' }
  | { cmd: 'stepperCommand'; value: StepperCommandBody }

export interface StepperCommandBody {
  device: string
  id: string
  identifier: string | number
  direction: 'cw' | 'ccw'
  speed: number
  degrees: number
  position: number
}

type CommandPayload = Record<string, unknown>

function hasKeys(command: CommandPayload, keys: string[]): boolean {
  return Object.keys(command).length === keys.length && keys.every(key => key in command)
}

export function validateCommand(value: unknown, maxRpm: number): DeviceCommand | string {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return 'Command must be an object'
  }

  const command = value as CommandPayload
  switch (command.cmd) {
    case 'speed':
      if (!hasKeys(command, ['cmd', 'value']) || typeof command.value !== 'number' || !Number.isFinite(command.value)) {
        return 'Speed must be a finite number'
      }
      if (command.value < 0 || command.value > maxRpm) {
        return `Speed must be between 0 and ${maxRpm} RPM`
      }
      return { cmd: 'speed', value: command.value }
    case 'direction':
      if (!hasKeys(command, ['cmd', 'value']) || (command.value !== 'cw' && command.value !== 'ccw')) {
        return 'Direction must be cw or ccw'
      }
      return { cmd: 'direction', value: command.value }
    case 'start':
    case 'stop':
    case 'reverse':
    case 'getnote':
    case 'setZero':
      return hasKeys(command, ['cmd']) ? { cmd: command.cmd } : 'Command has unexpected fields'
    case 'stepperCommand': {
      const v = command.value as Record<string, unknown> | null
      if (!hasKeys(command, ['cmd', 'value']) || !v || typeof v !== 'object' || Array.isArray(v)) {
        return 'Stepper command must be an object'
      }
      if (typeof v.device !== 'string' || !v.device.trim()) {
        return 'Device name must be a non-empty string'
      }
      if (typeof v.id !== 'string' || !v.id.trim() || v.id.length > 64) {
        return 'Id must be a non-empty string'
      }
      if (typeof v.identifier !== 'string' && typeof v.identifier !== 'number') {
        return 'Identifier must be a string or number'
      }
      if (v.direction !== 'cw' && v.direction !== 'ccw') {
        return 'Direction must be cw or ccw'
      }
      if (typeof v.speed !== 'number' || !Number.isFinite(v.speed) || v.speed < 0 || v.speed > maxRpm) {
        return `Speed must be between 0 and ${maxRpm} RPM`
      }
      if (typeof v.degrees !== 'number' || !Number.isFinite(v.degrees) || v.degrees < 0) {
        return 'Degrees must be a number >= 0'
      }
      if (typeof v.position !== 'number' || !Number.isFinite(v.position) || v.position < 0 || v.position > 360) {
        return 'Position must be between 0 and 360'
      }
      return {
        cmd: 'stepperCommand',
        value: { device: v.device, id: v.id, identifier: v.identifier, direction: v.direction, speed: v.speed, degrees: v.degrees, position: v.position },
      }
    }
    case 'goto':
      if (!hasKeys(command, ['cmd', 'value']) || typeof command.value !== 'number' || !Number.isFinite(command.value)) {
        return 'Angle must be a finite number'
      }
      if (command.value < 0 || command.value > 359.9) {
        return 'Angle must be between 0 and 359.9 degrees'
      }
      return { cmd: 'goto', value: command.value }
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
    case 'speed':
    case 'direction':
    case 'goto':
    case 'rename':
    case 'interval':
    case 'setnote':
      return { topic: `${base}/${command.cmd}`, payload: String(command.value) }
    case 'features':
      return { topic: `${base}/features`, payload: JSON.stringify(command.value) }
    case 'stepperCommand':
      return { topic: `${base}/stepperCommand`, payload: JSON.stringify(command.value) }
    case 'setZero':
    case 'start':
    case 'stop':
    case 'reverse':
    case 'getnote':
      return { topic: `${base}/${command.cmd}`, payload: '' }
  }
}