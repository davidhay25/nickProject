export type BrokerConnection = 'connecting' | 'connected' | 'reconnecting' | 'offline'

export interface MotorStatus {
  running: boolean
  speed: number
  direction: 'cw' | 'ccw'
  goto: number | null
  angle: number
  actual_rpm?: number
}

export interface DeviceStatus {
  name: string
  ip: string
  board?: string
  stepper_count?: number
  steppers: Record<string, MotorStatus>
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

export type StepperOutcome = 'completed' | 'interrupted' | 'rejected' | 'limit'

export interface StepperResponse {
  cmd?: string
  id?: string
  identifier?: string | number
  direction?: 'cw' | 'ccw'
  speed?: number
  degrees?: number
  position?: number
  outcome: StepperOutcome
  error?: string
  switch?: string
  limit?: 'min' | 'max'
}

/** Live state of one motor: its status fields plus the latest angle and command response. */
export interface StepperState extends MotorStatus {
  angleAt?: number
  response?: StepperResponse
  responseAt?: number
}

export interface FleetDevice {
  id: string
  status?: DeviceStatus
  /** Per motor name, in the order the device reports them. */
  steppers: Record<string, StepperState>
  online: boolean | null
  lastSeen: number
  statusAt?: number
  environment?: EnvironmentReading
  environmentAt?: number
  note?: string
}

export type FleetEvent =
  | { type: 'snapshot'; connection: BrokerConnection; devices: FleetDevice[] }
  | { type: 'device'; device: FleetDevice }
  | { type: 'removed'; id: string }
  | { type: 'connection'; connection: BrokerConnection; message: string }
  | { type: 'rx' | 'tx'; id: string; time: string; topic: string; payload: string }