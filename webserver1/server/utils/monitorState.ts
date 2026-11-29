import type { BrokerConnection, MonitorSnapshot, MonitoredDevice } from '../../shared/types/monitor'
import { parseStepperMessage } from '../../shared/mqttTopics'

const devices = new Map<string, MonitoredDevice>()
const listeners = new Set<() => void>()
let connection: BrokerConnection = 'connecting'
let connectionMessage = 'Connecting to the MQTT broker'

function notifyListeners() {
  for (const listener of listeners) {
    listener()
  }
}

export function getMonitorSnapshot(): MonitorSnapshot {
  return {
    connection,
    connectionMessage,
    devices: [...devices.values()].map(device => ({ ...device })),
  }
}

export function subscribeToMonitor(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function setBrokerConnection(next: BrokerConnection, message = ''): void {
  if (connection === next && connectionMessage === message) {
    return
  }
  connection = next
  connectionMessage = message
  notifyListeners()
}

export function receiveMqttMessage(topic: string, payload: string, prefix: string): void {
  const message = parseStepperMessage(topic, payload, prefix)
  if (!message) {
    return
  }

  const previous = devices.get(message.deviceId)
  const next: MonitoredDevice = {
    ...(previous ?? {}),
    id: message.deviceId,
    lastSeen: Date.now(),
    lastTopic: topic,
  }

  if (message.kind === 'angle') {
    next.angle = message.angle
  } else {
    next.status = message.status
    next.angle = message.status.angle
  }

  devices.set(message.deviceId, next)
  notifyListeners()
}