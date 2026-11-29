import type { DeviceStatus } from './types/fleet'

export type DialMotionState = Pick<
  DeviceStatus,
  'angle' | 'running' | 'speed' | 'direction' | 'goto' | 'actual_rpm'
>

export interface DialMotionConfig {
  startRpm: number
  accelRpmS: number
  gotoRpm: number
}

export interface DialMotionEstimate {
  angle: number
  actualRpm: number
}

const RAMP_MS = 20

export function simulateMotion(
  state: DialMotionState,
  milliseconds: number,
  config: DialMotionConfig,
): DialMotionEstimate {
  let angle = state.angle
  let rpm = state.actual_rpm ?? 0
  let remaining = state.goto === null ? null : ((state.goto - state.angle) % 360 + 540) % 360 - 180
  const direction = state.direction === 'cw' ? 1 : -1

  for (let elapsed = 0; elapsed < milliseconds; elapsed += RAMP_MS) {
    const seconds = Math.min(RAMP_MS, milliseconds - elapsed) / 1000
    let target: number
    if (remaining !== null) {
      const speed = Math.min(config.gotoRpm, Math.sqrt(120 * config.accelRpmS * Math.abs(remaining) / 360))
      target = remaining > 0 ? speed : -speed
    } else {
      target = state.running ? state.speed * direction : 0
    }

    if (rpm === 0 && target === 0) {
      break
    }

    const sign = (rpm || target) > 0 ? 1 : -1
    const goal = target * sign > 0 ? Math.abs(target) : 0
    let speed = Math.abs(rpm)
    if (speed === 0) {
      speed = Math.min(config.startRpm, goal)
    } else if (speed < goal) {
      speed = Math.min(speed + config.accelRpmS * seconds, goal)
    } else if (speed > goal) {
      speed = Math.max(speed - config.accelRpmS * seconds, goal)
      if (goal === 0 && speed <= config.startRpm) {
        speed = 0
      }
    }

    rpm = speed * sign
    const delta = rpm * 6 * seconds
    if (remaining !== null && delta * remaining > 0 && Math.abs(delta) >= Math.abs(remaining)) {
      angle += remaining
      remaining = null
      rpm = 0
      continue
    }
    angle += delta
    if (remaining !== null) {
      remaining -= delta
    }
  }

  return { angle, actualRpm: rpm }
}

export function simulate(
  state: DialMotionState,
  milliseconds: number,
  config: DialMotionConfig,
): number {
  return simulateMotion(state, milliseconds, config).angle
}