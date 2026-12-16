import { parseFleetMessage } from '../../shared/mqttTopics'
import type { BrokerConnection, FleetDevice, FleetEvent, StepperState } from '../../shared/types/fleet'

export interface FeedEntry {
  time: string
  topic: string
  payload: string
}

export interface FleetState {
  getSnapshot(): Extract<FleetEvent, { type: 'snapshot' }>
  getFeed(kind: 'rx' | 'tx', id: string): FeedEntry[]
  subscribe(listener: (event: FleetEvent) => void): () => void
  setBrokerConnection(connection: BrokerConnection, message?: string): void
  removeDevice(id: string, ignoreForMs?: number): void
  receiveMqttMessage(topic: string, payload: string, prefix: string): void
  recordTx(id: string, topic: string, payload: string): void
}

function copyDevice(device: FleetDevice): FleetDevice {
  return {
    ...device,
    ...(device.status ? { status: { ...device.status, steppers: { ...device.status.steppers } } } : {}),
    steppers: Object.fromEntries(Object.entries(device.steppers).map(([name, state]) => [name, { ...state }])),
  }
}

export function createFleetState(feedMax = 100, now: () => number = Date.now): FleetState {
  const maxEntries = Math.max(1, Math.floor(feedMax))
  const devices = new Map<string, FleetDevice>()
  const feeds = new Map<string, { rx: FeedEntry[]; tx: FeedEntry[] }>()
  const listeners = new Set<(event: FleetEvent) => void>()
  const ignoredUntil = new Map<string, number>()
  let connection: BrokerConnection = 'connecting'
  let connectionMessage = 'Connecting to the MQTT broker'

  function emit(event: FleetEvent): void {
    for (const listener of listeners) {
      listener(event)
    }
  }

  function getFeeds(id: string): { rx: FeedEntry[]; tx: FeedEntry[] } {
    let entries = feeds.get(id)
    if (!entries) {
      entries = { rx: [], tx: [] }
      feeds.set(id, entries)
    }
    return entries
  }

  function pushFeed(kind: 'rx' | 'tx', id: string, entry: FeedEntry): void {
    const entries = getFeeds(id)[kind]
    entries.push(entry)
    if (entries.length > maxEntries) {
      entries.splice(0, entries.length - maxEntries)
    }
    emit({ type: kind, id, ...entry })
  }

  function removeDevice(id: string, ignoreForMs = 0): void {
    if (ignoreForMs > 0) {
      ignoredUntil.set(id, now() + ignoreForMs)
    }
    devices.delete(id)
    feeds.delete(id)
    emit({ type: 'removed', id })
  }

  return {
    getSnapshot() {
      return {
        type: 'snapshot',
        connection,
        devices: [...devices.values()].filter(device => device.status).map(copyDevice),
      }
    },
    getFeed(kind, id) {
      return [...(feeds.get(id)?.[kind] ?? [])]
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    setBrokerConnection(next, message = '') {
      if (connection === next && connectionMessage === message) {
        return
      }
      connection = next
      connectionMessage = message
      emit({ type: 'connection', connection, message })
    },
    removeDevice,
    receiveMqttMessage(topic, payload, prefix) {
      const message = parseFleetMessage(topic, payload, prefix)
      if (!message) {
        return
      }

      const until = ignoredUntil.get(message.deviceId)
      if (until !== undefined) {
        if (now() < until) {
          return
        }
        ignoredUntil.delete(message.deviceId)
      }

      if (message.kind === 'removed') {
        removeDevice(message.deviceId)
        return
      }

      const timestamp = now()
      const previous = devices.get(message.deviceId)
      const device: FleetDevice = {
        ...(previous ?? { id: message.deviceId, steppers: {}, online: null, lastSeen: timestamp }),
        lastSeen: timestamp,
      }

      // Each motor keeps its own state; replace the record instead of mutating it.
      const setMotor = (name: string, state: StepperState): void => {
        device.steppers = { ...device.steppers, [name]: state }
      }
      const motorOrDefault = (name: string): StepperState => (
        device.steppers[name] ?? { running: false, speed: 0, direction: 'cw', goto: null, angle: 0 }
      )

      if (message.kind === 'status') {
        device.status = message.status
        device.statusAt = timestamp
        // The status lists the device's motors: keep the response of the ones still present.
        const steppers: Record<string, StepperState> = {}
        for (const [name, motor] of Object.entries(message.status.steppers)) {
          const known = device.steppers[name]
          steppers[name] = {
            ...motor,
            ...(known?.response ? { response: known.response, responseAt: known.responseAt } : {}),
            angleAt: timestamp,
          }
        }
        device.steppers = steppers
      } else if (message.kind === 'environment') {
        if (message.environment) {
          device.environment = message.environment
          device.environmentAt = timestamp
        } else {
          delete device.environment
          delete device.environmentAt
        }
      } else if (message.kind === 'note') {
        device.note = message.note
      } else if (message.kind === 'response') {
        setMotor(message.motorId, { ...motorOrDefault(message.motorId), response: message.response, responseAt: timestamp })
      } else if (message.kind === 'event') {
        // Events only appear in the message feed; they do not change device state.
      } else if (message.kind === 'angle') {
        setMotor(message.motorId, { ...motorOrDefault(message.motorId), angle: message.angle, angleAt: timestamp })
      } else {
        device.online = message.online
      }

      devices.set(message.deviceId, device)
      if (device.status) {
        emit({ type: 'device', device: copyDevice(device) })
      }
      pushFeed('rx', message.deviceId, {
        time: new Date(timestamp).toISOString(),
        topic,
        payload,
      })
    },
    recordTx(id, topic, payload) {
      pushFeed('tx', id, {
        time: new Date(now()).toISOString(),
        topic,
        payload,
      })
    },
  }
}

export const fleetState = createFleetState()