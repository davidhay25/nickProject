import type { DeviceStatus } from './types/fleet'

export type StepperMessage =
  | { deviceId: string; kind: 'status'; status: DeviceStatus }
  | { deviceId: string; kind: 'angle'; angle: number }
  | { deviceId: string; kind: 'online'; online: boolean }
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
      if (
        typeof raw.name !== 'string'
        || typeof raw.ip !== 'string'
        || typeof raw.running !== 'boolean'
        || typeof raw.speed !== 'number'
        || !Number.isFinite(raw.speed)
        || (raw.direction !== 'cw' && raw.direction !== 'ccw')
        || (raw.goto !== null && (typeof raw.goto !== 'number' || !Number.isFinite(raw.goto)))
        || typeof raw.angle !== 'number'
        || !Number.isFinite(raw.angle)
        || ('board' in raw && typeof raw.board !== 'string')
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
      if (typeof raw.actual_rpm === 'number') {
        status.actual_rpm = raw.actual_rpm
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