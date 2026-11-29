import type { MqttClient } from 'mqtt'

let client: MqttClient | null = null

export function setMqttClient(next: MqttClient | null): void {
  client = next
}

export function getMqttClient(): MqttClient | null {
  return client
}