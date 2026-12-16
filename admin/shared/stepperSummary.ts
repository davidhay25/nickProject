import type { MotorStatus } from './types/fleet'

/** Short text such as "2 steppers, 1 running"; empty when the device has no motors. */
export function stepperSummary(steppers: Record<string, Pick<MotorStatus, 'running'>> | undefined): string {
  const motors = Object.values(steppers ?? {})
  if (!motors.length) {
    return ''
  }
  const running = motors.filter(motor => motor.running).length
  return `${motors.length} stepper${motors.length === 1 ? '' : 's'}, ${running} running`
}
