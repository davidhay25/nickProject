export type DeviceCommand =
  | { cmd: 'speed'; value: number }
  | { cmd: 'direction'; value: 'cw' | 'ccw' }
  | { cmd: 'start' }
  | { cmd: 'stop' }
  | { cmd: 'reverse' }
  | { cmd: 'goto'; value: number }
  | { cmd: 'rename'; value: string }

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
      return hasKeys(command, ['cmd']) ? { cmd: command.cmd } : 'Command has unexpected fields'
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
      return { topic: `${base}/${command.cmd}`, payload: String(command.value) }
    case 'start':
    case 'stop':
    case 'reverse':
      return { topic: `${base}/${command.cmd}`, payload: '' }
  }
}