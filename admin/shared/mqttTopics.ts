import type { DeviceStatus, EnvironmentReading, MotorStatus, StepperResponse } from './types/fleet'

export type StepperMessage =
  | { deviceId: string; kind: 'status'; status: DeviceStatus }
  | { deviceId: string; kind: 'angle'; motorId: string; angle: number }
  | { deviceId: string; kind: 'online'; online: boolean }
  | { deviceId: string; kind: 'environment'; environment: EnvironmentReading | null }
  | { deviceId: string; kind: 'note'; note: string }
  | { deviceId: string; kind: 'event'; name: string; state: string }
  | { deviceId: string; kind: 'response'; motorId: string; response: StepperResponse }
  | { deviceId: string; kind: 'removed' }

export function normalizeTopicPrefix(prefix: string): string {
  return prefix.split('/').filter(Boolean).join('/') || 'node'
}

export function getFleetSubscriptions(prefix: string): string[] {
  const base = normalizeTopicPrefix(prefix)
  return [
    `${base}/+/status`,
    `${base}/+/+/angle`,
    `${base}/+/online`,
    `${base}/+/environment`,
    `${base}/+/note`,
    `${base}/+/event`,
    `${base}/+/+/response`,
  ]
}

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function parseMotorStatus(value: unknown): MotorStatus | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }
  const raw = value as Record<string, unknown>
  if (
    typeof raw.running !== 'boolean'
    || !isFiniteNumber(raw.speed)
    || (raw.direction !== 'cw' && raw.direction !== 'ccw')
    || (raw.goto !== null && !isFiniteNumber(raw.goto))
    || !isFiniteNumber(raw.angle)
    || ('actual_rpm' in raw && !isFiniteNumber(raw.actual_rpm))
  ) {
    return null
  }
  const motor: MotorStatus = {
    running: raw.running,
    speed: raw.speed,
    direction: raw.direction,
    goto: raw.goto,
    angle: raw.angle,
  }
  if (isFiniteNumber(raw.actual_rpm)) {
    motor.actual_rpm = raw.actual_rpm
  }
  return motor
}

function validTopicSegment(segment: string | undefined): segment is string {
  return !!segment && !/[/+#\s]/.test(segment)
}

export function parseFleetMessage(
  topic: string,
  payload: string,
  prefix: string,
): StepperMessage | null {
  const topicParts = topic.split('/')
  const prefixParts = normalizeTopicPrefix(prefix).split('/')

  // Device topics are <prefix>/<device>/<leaf>; per-motor topics are <prefix>/<device>/<motor>/<leaf>.
  const motorTopic = topicParts.length === prefixParts.length + 3
  if (
    (topicParts.length !== prefixParts.length + 2 && !motorTopic)
    || !prefixParts.every((part, index) => topicParts[index] === part)
  ) {
    return null
  }

  const deviceId = topicParts[prefixParts.length]
  if (!deviceId || deviceId.includes('+') || deviceId.includes('#')) {
    return null
  }

  if (motorTopic) {
    const motorId = topicParts[prefixParts.length + 1]
    const motorLeaf = topicParts[prefixParts.length + 2]
    if (!validTopicSegment(motorId)) {
      return null
    }

    if (motorLeaf === 'angle') {
      const angle = Number(payload.trim())
      return payload.trim() && Number.isFinite(angle) ? { deviceId, kind: 'angle', motorId, angle } : null
    }

    if (motorLeaf === 'response') {
      try {
        const raw = JSON.parse(payload) as Record<string, unknown>
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
          return null
        }
        const outcome = raw.outcome
        if (outcome !== 'completed' && outcome !== 'interrupted' && outcome !== 'rejected' && outcome !== 'limit') {
          return null
        }
        if (
          ('limit' in raw && raw.limit !== 'min' && raw.limit !== 'max')
          || ('switch' in raw && typeof raw.switch !== 'string')
          || ('cmd' in raw && typeof raw.cmd !== 'string')
          || ('id' in raw && typeof raw.id !== 'string')
          || ('error' in raw && typeof raw.error !== 'string')
        ) {
          return null
        }
        return { deviceId, kind: 'response', motorId, response: { ...raw, outcome } as StepperResponse }
      } catch {
        return null
      }
    }

    return null
  }

  const leaf = topicParts[prefixParts.length + 1]

  if (leaf === 'status') {
    if (!payload.trim()) {
      return { deviceId, kind: 'removed' }
    }

    try {
      const value: unknown = JSON.parse(payload)
      if (!value || typeof value !== 'object') {
        return null
      }

      const raw = value as Record<string, unknown>
      const isBoolMap = (v: unknown): v is Record<string, boolean> => (
        !!v && typeof v === 'object' && !Array.isArray(v)
        && Object.values(v).every(item => typeof item === 'boolean')
      )
      // A device with the stepper switched off omits the motor fields: no motors.
      const steppers: Record<string, MotorStatus> = {}
      if ('steppers' in raw) {
        const map = raw.steppers
        if (!map || typeof map !== 'object' || Array.isArray(map)) {
          return null
        }
        for (const [name, entry] of Object.entries(map)) {
          const motor = validTopicSegment(name) ? parseMotorStatus(entry) : null
          if (!motor) {
            return null
          }
          steppers[name] = motor
        }
      }
      if (
        typeof raw.name !== 'string'
        || typeof raw.ip !== 'string'
        || ('features' in raw && !isBoolMap(raw.features))
        || ('supported' in raw && (!Array.isArray(raw.supported) || !raw.supported.every(item => typeof item === 'string')))
        || ('stepper_count' in raw && !isFiniteNumber(raw.stepper_count))
        || ('events' in raw && (!Array.isArray(raw.events) || !raw.events.every(item => typeof item === 'string')))
        || ('board' in raw && typeof raw.board !== 'string')
        || ('env_interval' in raw && (typeof raw.env_interval !== 'number' || !Number.isFinite(raw.env_interval)))
        || ('mem_free' in raw && (typeof raw.mem_free !== 'number' || !Number.isFinite(raw.mem_free)))
        || ('mem_total' in raw && (typeof raw.mem_total !== 'number' || !Number.isFinite(raw.mem_total)))
        || ('mem_free_raw' in raw && (typeof raw.mem_free_raw !== 'number' || !Number.isFinite(raw.mem_free_raw)))
        || ('flash_free' in raw && (typeof raw.flash_free !== 'number' || !Number.isFinite(raw.flash_free)))
        || ('flash_total' in raw && (typeof raw.flash_total !== 'number' || !Number.isFinite(raw.flash_total)))
      ) {
        return null
      }

      const status: DeviceStatus = {
        name: raw.name,
        ip: raw.ip,
        steppers,
      }
      if (typeof raw.stepper_count === 'number') {
        status.stepper_count = raw.stepper_count
      }
      if (typeof raw.board === 'string') {
        status.board = raw.board
      }
      if (typeof raw.env_interval === 'number') {
        status.env_interval = raw.env_interval
      }
      if (typeof raw.mem_free === 'number') {
        status.mem_free = raw.mem_free
      }
      if (typeof raw.mem_total === 'number') {
        status.mem_total = raw.mem_total
      }
      if (typeof raw.mem_free_raw === 'number') {
        status.mem_free_raw = raw.mem_free_raw
      }
      if (typeof raw.flash_free === 'number') {
        status.flash_free = raw.flash_free
      }
      if (typeof raw.flash_total === 'number') {
        status.flash_total = raw.flash_total
      }
      if (Array.isArray(raw.events)) {
        status.events = raw.events as string[]
      }
      if (isBoolMap(raw.features)) {
        status.features = raw.features
      }
      if (Array.isArray(raw.supported)) {
        status.supported = raw.supported as string[]
      }

      return { deviceId, kind: 'status', status }
    } catch {
      return null
    }
  }

  if (leaf === 'environment') {
    if (!payload.trim()) {
      return { deviceId, kind: 'environment', environment: null }
    }
    try {
      const raw = JSON.parse(payload) as Record<string, unknown>
      const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
      if (!raw || typeof raw !== 'object' || !num(raw.temperature)) {
        return null
      }
      const environment: EnvironmentReading = {
        sensor: typeof raw.sensor === 'string' ? raw.sensor : 'unknown',
        temperature: raw.temperature,
      }
      if (num(raw.humidity)) {
        environment.humidity = raw.humidity
      }
      if (num(raw.pressure)) {
        environment.pressure = raw.pressure
      }
      return { deviceId, kind: 'environment', environment }
    } catch {
      return null
    }
  }

  if (leaf === 'note') {
    return { deviceId, kind: 'note', note: payload }
  }

  if (leaf === 'event') {
    try {
      const raw = JSON.parse(payload) as Record<string, unknown>
      if (!raw || typeof raw !== 'object' || typeof raw.name !== 'string' || typeof raw.state !== 'string') {
        return null
      }
      return { deviceId, kind: 'event', name: raw.name, state: raw.state }
    } catch {
      return null
    }
  }

  if (leaf === 'online') {
    const state = payload.trim()
    if (state === '1') {
      return { deviceId, kind: 'online', online: true }
    }
    if (state === '0') {
      return { deviceId, kind: 'online', online: false }
    }
  }

  return null
}