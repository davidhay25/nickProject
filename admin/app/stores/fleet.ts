import { defineStore } from 'pinia'
import { computed, ref, shallowRef, toValue } from 'vue'
import type { MaybeRefOrGetter } from 'vue'
import type { BrokerConnection, FleetDevice, FleetEvent } from '../../shared/types/fleet'
import { useFeedsStore } from './feeds'

function deviceName(device: FleetDevice): string {
  return device.status?.name ?? device.id
}

export const useFleetStore = defineStore('fleet', () => {
  const feedsStore = useFeedsStore()
  const devices = ref<Record<string, FleetDevice>>({})
  const connection = shallowRef<BrokerConnection>('connecting')
  const connectionMessage = shallowRef('Connecting to the MQTT broker')
  const streamUp = shallowRef(false)
  const sortedDevices = computed(() => Object.values(devices.value).sort((a, b) => (
    deviceName(a).localeCompare(deviceName(b), undefined, { sensitivity: 'base' })
  )))

  function byId(id: MaybeRefOrGetter<string>) {
    return computed(() => devices.value[toValue(id)])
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
        connection.value = event.connection
        connectionMessage.value = ''
        break
      }
      case 'device':
        devices.value[event.device.id] = event.device
        break
      case 'removed':
        delete devices.value[event.id]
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
    connection,
    connectionMessage,
    streamUp,
    sortedDevices,
    byId,
    applyEvent,
    setStreamUp,
  }
})