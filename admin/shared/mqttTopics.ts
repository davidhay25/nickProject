import type { DeviceStatus, EnvironmentReading, StepperResponse } from './types/fleet'

export type StepperMessage =
  | { deviceId: string; kind: 'status'; status: DeviceStatus }
  | { deviceId: string; kind: 'angle'; angle: number }
  | { deviceId: string; kind: 'online'; online: boolean }
  | { deviceId: string; kind: 'environment'; environment: EnvironmentReading | null }
  | { deviceId: string; kind: 'note'; note: string }
  | { deviceId: string; kind: 'event'; name: string; state: string }
  | { deviceId: string; kind: 'stepperResponse'; response: StepperResponse }
  | { deviceId: string; kind: 'removed' }

export function normalizeTopicPrefix(prefix: string): string {
  return prefix.split('/').filter(Boolean).join('/') || 'node'
}

export function getFleetSubscriptions(prefix: string): string[] {
  const base = normalizeTopicPrefix(prefix)
  return [
    `${base}/+/status`,
    `${base}/+/angle`,
    `${base}/+/online`,
    `${base}/+/environment`,
    `${base}/+/note`,
    `${base}/+/event`,
    `${base}/+/stepperCommandResponse`,
  ]
}

export function parseFleetMessage(
  topic: string,
  payload: string,
  prefix: string,
): StepperMessage | null {
  const topicParts = topic.split('/')
  const prefixParts = normalizeTopicPrefix(prefix).split('/')

  if (
    topicParts.length !== prefixParts.length + 2
    || !prefixParts.every((part, index) => topicParts[index] === part)
  ) {
    return null
  }

  const deviceId = topicParts[prefixParts.length]
  const leaf = topicParts[prefixParts.length + 1]
  if (!deviceId || deviceId.includes('+') || deviceId.includes('#')) {
    return null
  }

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
      // A device with the stepper switched off omits the motor fields; use neutral defaults.
      if (!('running' in raw)) {
        Object.assign(raw, { running: false, speed: 0, direction: 'cw', goto: null, angle: 0 })
      }
      if (
        typeof raw.name !== 'string'
        || typeof raw.ip !== 'string'
        || ('features' in raw && !isBoolMap(raw.features))
        || ('supported' in raw && (!Array.isArray(raw.supported) || !raw.supported.every(item => typeof item === 'string')))
        || typeof raw.running !== 'boolean'
        || typeof raw.speed !== 'number'
        || !Number.isFinite(raw.speed)
        || (raw.direction !== 'cw' && raw.direction !== 'ccw')
        || (raw.goto !== null && (typeof raw.goto !== 'number' || !Number.isFinite(raw.goto)))
        || typeof raw.angle !== 'number'
        || !Number.isFinite(raw.angle)
        || ('events' in raw && (!Array.isArray(raw.events) || !raw.events.every(item => typeof item === 'string')))
        || ('board' in raw && typeof raw.board !== 'string')
        || ('env_interval' in raw && (typeof raw.env_interval !== 'number' || !Number.isFinite(raw.env_interval)))
        || ('mem_free' in raw && (typeof raw.mem_free !== 'number' || !Number.isFinite(raw.mem_free)))
        || ('mem_total' in raw && (typeof raw.mem_total !== 'number' || !Number.isFinite(raw.mem_total)))
        || ('mem_free_raw' in raw && (typeof raw.mem_free_raw !== 'number' || !Number.isFinite(raw.mem_free_raw)))
        || ('flash_free' in raw && (typeof raw.flash_free !== 'number' || !Number.isFinite(raw.flash_free)))
        || ('flash_total' in raw && (typeof raw.flash_total !== 'number' || !Number.isFinite(raw.flash_total)))
        || ('actual_rpm' in raw && (typeof raw.actual_rpm !== 'number' || !Number.isFinite(raw.actual_rpm)))
      ) {
        return null
      }

      const status: DeviceStatus = {
        name: raw.name,
        ip: raw.ip,
        running: raw.running,
        speed: raw.speed,
        direction: raw.direction,
        goto: raw.goto,
        angle: raw.angle,
      }
      if (typeof raw.board === 'string') {
        status.board = raw.board
      }
      if (typeof raw.env_interval === 'number') {
        status.env_interval = raw.env_interval
      }
      if (typeof raw.actual_rpm === 'number') {
        status.actual_rpm = raw.actual_rpm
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

  if (leaf === 'angle') {
    const angle = Number(payload.trim())
    return payload.trim() && Number.isFinite(angle) ? { deviceId, kind: 'angle', angle } : null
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

  if (leaf === 'stepperCommandResponse') {
    try {
      const raw = JSON.parse(payload) as Record<string, unknown>
      if (!raw || typeof raw !== 'object' || Array.isArray(raw) || (raw.outcome !== 'completed' && raw.outcome !== 'interrupted')) {
        return null
      }
      return { deviceId, kind: 'stepperResponse', response: { ...raw, outcome: raw.outcome } as StepperResponse }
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