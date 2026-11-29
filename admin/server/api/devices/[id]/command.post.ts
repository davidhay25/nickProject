import { commandToPublish, validateCommand } from '../../../../shared/commands'
import { fleetState } from '../../../utils/fleetState'
import { getMqttClient } from '../../../utils/mqttClient'

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  const id = getRouterParam(event, 'id')
  if (!id || typeof validateCommand({ cmd: 'rename', value: id }, config.public.maxRpm) === 'string') {
    throw createError({ statusCode: 400, statusMessage: 'Invalid device id' })
  }

  const command = validateCommand(await readBody(event), config.public.maxRpm)
  if (typeof command === 'string') {
    throw createError({ statusCode: 400, statusMessage: command, message: command })
  }

  const client = getMqttClient()
  if (!client?.connected) {
    throw createError({ statusCode: 503, statusMessage: 'MQTT broker is unavailable' })
  }

  const { topic, payload } = commandToPublish(config.mqttTopicPrefix, id, command)
  try {
    await new Promise<void>((resolve, reject) => {
      client.publish(topic, payload, { qos: 1, retain: false }, (error) => {
        if (error) {
          reject(error)
        } else {
          resolve()
        }
      })
    })
  } catch {
    throw createError({ statusCode: 503, statusMessage: 'Could not publish command to MQTT broker' })
  }

  fleetState.recordTx(id, topic, payload)
  if (command.cmd === 'rename') {
    fleetState.removeDevice(id, 15000)
  }

  return { ok: true }
})