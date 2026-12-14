import mqtt from 'mqtt'
import type { NitroApp } from 'nitropack'
import { defineNitroPlugin, useRuntimeConfig } from 'nitropack/runtime'
import { getFleetSubscriptions, normalizeTopicPrefix } from '../../shared/mqttTopics'
import { fleetState } from '../utils/fleetState'
import { setMqttClient } from '../utils/mqttClient'

export default defineNitroPlugin((nitroApp: NitroApp) => {
  const config = useRuntimeConfig()
  const prefix = normalizeTopicPrefix(String(config.mqttTopicPrefix))
  const client = mqtt.connect(String(config.mqttUrl), {
    reconnectPeriod: 5_000,
    connectTimeout: 10_000,
    ...(config.mqttUsername ? {
      username: config.mqttUsername,
      password: config.mqttPassword,
    } : {}),
  })
  setMqttClient(client)

  client.on('connect', () => {
    client.subscribe(getFleetSubscriptions(prefix), { qos: 1 }, (error) => {
      if (error) {
        fleetState.setBrokerConnection('reconnecting', 'Could not subscribe to fleet topics')
        return
      }
      fleetState.setBrokerConnection('connected', '')
    })
  })

  client.on('reconnect', () => {
    fleetState.setBrokerConnection('reconnecting', 'Reconnecting to the MQTT broker')
  })

  client.on('offline', () => {
    fleetState.setBrokerConnection('offline', 'MQTT broker is offline')
  })

  client.on('close', () => {
    fleetState.setBrokerConnection('offline', 'MQTT connection closed')
  })

  client.on('error', () => {
    fleetState.setBrokerConnection('reconnecting', 'MQTT connection error; retrying')
  })

  client.on('message', (topic, payload) => {
    fleetState.receiveMqttMessage(topic, payload.toString(), prefix)
  })

  nitroApp.hooks.hook('close', () => {
    setMqttClient(null)
    client.end(true)
  })
})