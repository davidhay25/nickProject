export type BrokerConnection = 'connecting' | 'connected' | 'reconnecting' | 'offline'

export interface StepperStatus {
  running: boolean
  speed: number
  direction: string
  goto: number | null
  angle: number
}

export interface MonitoredDevice {
  id: string
  status?: StepperStatus
  angle?: number
  lastSeen: number
  lastTopic: string
}

export interface MonitorSnapshot {
  connection: BrokerConnection
  connectionMessage: string
  devices: MonitoredDevice[]
}