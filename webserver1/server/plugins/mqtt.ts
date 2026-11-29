import mqtt from 'mqtt'
import { getMonitorSubscriptions, normalizeTopicPrefix } from '../../shared/mqttTopics'
import { receiveMqttMessage, setBrokerConnection } from '../utils/monitorState'

export default defineNitroPlugin((nitroApp) => {
  const config = useRuntimeConfig()
  const prefix = normalizeTopicPrefix(config.mqttTopicPrefix)
  const options = {
    reconnectPeriod: 5_000,
    connectTimeout: 10_000,
    ...(config.mqttUsername ? {
      username: config.mqttUsername,
      password: config.mqttPassword,
    } : {}),
  }
  const client = mqtt.connect(config.mqttUrl, options)

  client.on('connect', () => {
    setBrokerConnection('connected')
    client.subscribe(getMonitorSubscriptions(prefix), (error) => {
      if (error) {
        console.error('[mqtt] Could not subscribe to monitor topics')
      }
    })
  })

  client.on('reconnect', () => {
    setBrokerConnection('reconnecting', 'Reconnecting to the MQTT broker')
  })

  client.on('offline', () => {
    setBrokerConnection('offline', 'MQTT broker is offline')
  })

  client.on('close', () => {
    setBrokerConnection('offline', 'MQTT connection closed')
  })

  client.on('error', () => {
    setBrokerConnection('reconnecting', 'MQTT connection error; retrying')
  })

  client.on('message', (topic, payload) => {
    receiveMqttMessage(topic, payload.toString(), prefix)
  })

  nitroApp.hooks.hook('close', () => {
    client.end(true)
  })
})