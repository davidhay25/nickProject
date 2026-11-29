import type { StepperStatus } from './types/monitor'

export type StepperMessage =
  | { deviceId: string; kind: 'angle'; angle: number }
  | { deviceId: string; kind: 'status'; status: StepperStatus }

export function normalizeTopicPrefix(prefix: string): string {
  return prefix.split('/').filter(Boolean).join('/') || 'node'
}

export function getMonitorSubscriptions(prefix: string): string[] {
  const base = normalizeTopicPrefix(prefix)
  return [
    `${base}/angle`,
    `${base}/status`,
    `${base}/+/angle`,
    `${base}/+/status`,
  ]
}

export function parseStepperMessage(
  topic: string,
  payload: string,
  prefix: string,
): StepperMessage | null {
  const base = normalizeTopicPrefix(prefix)
  const topicParts = topic.split('/')
  const baseParts = base.split('/')

  if (
    topicParts.length <= baseParts.length
    || !baseParts.every((part, index) => topicParts[index] === part)
  ) {
    return null
  }

  const messageParts = topicParts.slice(baseParts.length)
  let deviceId = base
  let leaf: string

  if (messageParts.length === 1) {
    [leaf] = messageParts
  } else if (messageParts.length === 2 && messageParts[0] && messageParts[1]) {
    [deviceId, leaf] = messageParts
  } else {
    return null
  }

  if (leaf === 'angle') {
    if (!payload.trim()) {
      return null
    }
    const angle = Number(payload)
    return Number.isFinite(angle) ? { deviceId, kind: 'angle', angle } : null
  }

  if (leaf !== 'status') {
    return null
  }

  try {
    const value: unknown = JSON.parse(payload)
    if (!value || typeof value !== 'object') {
      return null
    }

    const status = value as Record<string, unknown>
    if (
      typeof status.running !== 'boolean'
      || typeof status.speed !== 'number'
      || !Number.isFinite(status.speed)
      || typeof status.direction !== 'string'
      || (status.goto !== null && (typeof status.goto !== 'number' || !Number.isFinite(status.goto)))
      || typeof status.angle !== 'number'
      || !Number.isFinite(status.angle)
    ) {
      return null
    }

    return {
      deviceId,
      kind: 'status',
      status: {
        running: status.running,
        speed: status.speed,
        direction: status.direction,
        goto: status.goto,
        angle: status.angle,
      },
    }
  } catch {
    return null
  }
}