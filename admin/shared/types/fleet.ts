export type BrokerConnection = 'connecting' | 'connected' | 'reconnecting' | 'offline'

export interface DeviceStatus {
  name: string
  ip: string
  board?: string
  running: boolean
  speed: number
  direction: 'cw' | 'ccw'
  goto: number | null
  angle: number
  actual_rpm?: number
  mem_free?: number
  mem_total?: number
  mem_free_raw?: number
  flash_free?: number
  flash_total?: number
  supported?: string[]
  env_interval?: number
  events?: string[]
  features?: Record<string, boolean>
}

export interface EnvironmentReading {
  sensor: string
  temperature: number
  humidity?: number
  pressure?: number
}

export interface EnvironmentPoint {
  at: number
  temperature: number
  humidity?: number
  pressure?: number
}

export interface StepperResponse {
  id?: string
  identifier?: string | number
  direction?: 'cw' | 'ccw'
  speed?: number
  degrees?: number
  position?: number
  outcome: 'completed' | 'interrupted'
}

export interface FleetDevice {
  id: string
  status?: DeviceStatus
  angle?: number
  online: boolean | null
  lastSeen: number
  statusAt?: number
  angleAt?: number
  environment?: EnvironmentReading
  environmentAt?: number
  note?: string
  stepperResponse?: StepperResponse
  stepperResponseAt?: number
}

export type FleetEvent =
  | { type: 'snapshot'; connection: BrokerConnection; devices: FleetDevice[] }
  | { type: 'device'; device: FleetDevice }
  | { type: 'removed'; id: string }
  | { type: 'connection'; connection: BrokerConnection; message: string }
  | { type: 'rx' | 'tx'; id: string; time: string; topic: string; payload: string }