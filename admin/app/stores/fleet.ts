import { defineStore } from 'pinia'
import { computed, ref, shallowRef, toValue } from 'vue'
import type { MaybeRefOrGetter } from 'vue'
import type { BrokerConnection, FleetDevice, FleetEvent } from '../../shared/types/fleet'

export interface EnvironmentPoint {
  at: number
  temperature: number
  humidity?: number
  pressure?: number
}

const ENV_HISTORY_MAX = 720
import { useFeedsStore } from './feeds'

function deviceName(device: FleetDevice): string {
  return device.status?.name ?? device.id
}

export const useFleetStore = defineStore('fleet', () => {
  const feedsStore = useFeedsStore()
  const devices = ref<Record<string, FleetDevice>>({})
  const envHistory = ref<Record<string, EnvironmentPoint[]>>({})
  const connection = shallowRef<BrokerConnection>('connecting')
  const connectionMessage = shallowRef('Connecting to the MQTT broker')
  const streamUp = shallowRef(false)
  const sortedDevices = computed(() => Object.values(devices.value).sort((a, b) => (
    deviceName(a).localeCompare(deviceName(b), undefined, { sensitivity: 'base' })
  )))

  function byId(id: MaybeRefOrGetter<string>) {
    return computed(() => devices.value[toValue(id)])
  }

  function recordEnvironment(device: FleetDevice): void {
    const reading = device.environment
    const at = device.environmentAt
    if (!reading || at === undefined) {
      return
    }
    const points = envHistory.value[device.id] ??= []
    if (points.length && points[points.length - 1]!.at === at) {
      return
    }
    points.push({ at, temperature: reading.temperature, humidity: reading.humidity, pressure: reading.pressure })
    if (points.length > ENV_HISTORY_MAX) {
      points.splice(0, points.length - ENV_HISTORY_MAX)
    }
  }

  function applyEvent(event: FleetEvent): void {
    switch (event.type) {
      case 'snapshot': {
        const nextIds = new Set(event.devices.map(device => device.id))
        for (const id of Object.keys(devices.value)) {
          if (!nextIds.has(id)) {
            feedsStore.forget(id)
          }
        }
        devices.value = Object.fromEntries(event.devices.map(device => [device.id, device]))
        event.devices.forEach(recordEnvironment)
        connection.value = event.connection
        connectionMessage.value = ''
        break
      }
      case 'device':
        devices.value[event.device.id] = event.device
        recordEnvironment(event.device)
        break
      case 'removed':
        delete devices.value[event.id]
        delete envHistory.value[event.id]
        feedsStore.forget(event.id)
        break
      case 'connection':
        connection.value = event.connection
        connectionMessage.value = event.message
        break
      case 'rx':
      case 'tx':
        feedsStore.push(event.type, event.id, {
          time: event.time,
          topic: event.topic,
          payload: event.payload,
        })
        break
    }
  }

  function setStreamUp(up: boolean): void {
    streamUp.value = up
  }

  return {
    devices,
    envHistory,
    connection,
    connectionMessage,
    streamUp,
    sortedDevices,
    byId,
    applyEvent,
    setStreamUp,
  }
})