import { onBeforeUnmount, onMounted, shallowRef, toValue, watch } from 'vue'
import type { MaybeRefOrGetter } from 'vue'
import { simulateMotion } from '../../shared/dialModel'
import type { DialMotionState } from '../../shared/dialModel'
import type { FleetDevice } from '../../shared/types/fleet'
import { useSettingsStore } from '../stores/settings'

const EXTRAPOLATE_MAX_MS = 2_000
const EASE_MS = 150
const HOLD_DEG = 5
const SNAP_DEG = 45
// Share of each report's disagreement with the simulation that is applied (the rest is ignored),
// so late or bunched reports nudge the dial instead of moving it.
const CORRECTION_GAIN = 0.15

const wrap = (degrees: number): number => ((degrees % 360) + 540) % 360 - 180

interface TimedMotionState extends DialMotionState {
  time: number
}

/** Dial animation for one motor of a device. Call it once per motor (each call keeps its own state). */
export function useDialModel(
  device: MaybeRefOrGetter<FleetDevice | undefined>,
  motorId: MaybeRefOrGetter<string>,
) {
  const motor = () => toValue(device)?.steppers[toValue(motorId)]
  const settings = useSettingsStore()
  const shownAngle = shallowRef<number | null>(null)
  const rpm = shallowRef(0)
  const motionConfig = {
    startRpm: settings.startRpm,
    accelRpmS: settings.accelRpmS,
    gotoRpm: settings.gotoRpm,
  }

  let last: TimedMotionState | null = null
  let dialKey: string | undefined
  let previousFrame = 0
  let travel = 0
  let frameId = 0
  // The simulation keeps running through reports; a report only pulls it part of the way to the
  // reported angle (or snaps when the two are far apart, e.g. after Set zero).
  function correctedAngle(reported: number): number {
    if (!last) {
      return reported
    }
    const elapsed = Math.min(Math.max(performance.now() - last.time, 0), EXTRAPOLATE_MAX_MS)
    const simulated = simulateMotion(last, elapsed, motionConfig).angle
    const error = wrap(reported - simulated)
    return Math.abs(error) > SNAP_DEG ? reported : (simulated + error * CORRECTION_GAIN + 360) % 360
  }

  watch(() => `${toValue(device)?.id}/${toValue(motorId)}`, (key) => {
    if (dialKey !== key) {
      dialKey = key
      last = null
      shownAngle.value = null
      rpm.value = 0
      previousFrame = 0
      travel = 0
    }
  }, { immediate: true })

  // A new status carries this motor's settings: restart the simulation from them.
  watch(() => [toValue(device)?.statusAt, toValue(device)?.id, toValue(motorId)], () => {
    const status = motor()
    if (!status) {
      last = null
      rpm.value = 0
      return
    }
    const actualRpm = status.actual_rpm ?? 0
    last = {
      angle: correctedAngle(status.angle),
      actual_rpm: actualRpm,
      running: status.running,
      speed: status.speed,
      direction: status.direction,
      goto: status.goto,
      time: performance.now(),
    }
    rpm.value = actualRpm
  }, { immediate: true })

  // This motor's own angle updates only correct its position.
  watch(() => motor()?.angleAt, (angleAt) => {
    const current = motor()
    if (angleAt === undefined || current?.angle === undefined || !last) {
      return
    }

    const now = performance.now()
    const elapsed = Math.min(Math.max(now - last.time, 0), EXTRAPOLATE_MAX_MS)
    const estimate = simulateMotion(last, elapsed, motionConfig)
    last = { ...last, angle: correctedAngle(current.angle), actual_rpm: estimate.actualRpm, time: now }
  })

  function draw(now: number): void {
    if (last) {
      const elapsed = Math.min(Math.max(now - last.time, 0), EXTRAPOLATE_MAX_MS)
      const estimate = simulateMotion(last, elapsed, motionConfig)
      const target = estimate.angle
      const before = simulateMotion(last, Math.max(0, elapsed - 50), motionConfig).angle
      const moving = Math.sign(Math.round((estimate.angle - before) * 100))
      if (moving) {
        travel = moving
      }
      rpm.value = estimate.actualRpm
      if (shownAngle.value === null) {
        shownAngle.value = target
      }
      const difference = ((target - shownAngle.value) % 360 + 540) % 360 - 180
      let step = difference * Math.min(1, (now - previousFrame) / EASE_MS)
      if (Math.sign(step) === -travel && moving !== Math.sign(step) && Math.abs(difference) < HOLD_DEG) {
        step = 0
      }
      shownAngle.value = (shownAngle.value + step) % 360
      shownAngle.value = (shownAngle.value + 360) % 360
    }
    previousFrame = now
    frameId = requestAnimationFrame(draw)
  }

  onMounted(() => {
    frameId = requestAnimationFrame(draw)
  })
  onBeforeUnmount(() => {
    cancelAnimationFrame(frameId)
  })

  return { shownAngle, rpm }
}