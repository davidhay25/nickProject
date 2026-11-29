import { onBeforeUnmount, onMounted, shallowRef, toValue, watch } from 'vue'
import type { MaybeRefOrGetter } from 'vue'
import { simulateMotion } from '../../shared/dialModel'
import type { DialMotionState } from '../../shared/dialModel'
import type { FleetDevice } from '../../shared/types/fleet'
import { useSettingsStore } from '../stores/settings'

const EXTRAPOLATE_MAX_MS = 2_000
const EASE_MS = 150
const HOLD_DEG = 5

interface TimedMotionState extends DialMotionState {
  time: number
}

export function useDialModel(device: MaybeRefOrGetter<FleetDevice | undefined>) {
  const settings = useSettingsStore()
  const shownAngle = shallowRef<number | null>(null)
  const rpm = shallowRef(0)
  const motionConfig = {
    startRpm: settings.startRpm,
    accelRpmS: settings.accelRpmS,
    gotoRpm: settings.gotoRpm,
  }

  let last: TimedMotionState | null = null
  let deviceId: string | undefined
  let previousFrame = 0
  let travel = 0
  let frameId = 0

  watch(() => toValue(device)?.id, (id) => {
    if (deviceId !== id) {
      deviceId = id
      last = null
      shownAngle.value = null
      rpm.value = 0
      previousFrame = 0
      travel = 0
    }
  }, { immediate: true })

  watch(() => toValue(device)?.status, (status) => {
    if (!status) {
      last = null
      rpm.value = 0
      return
    }
    const actualRpm = status.actual_rpm ?? 0
    last = { ...status, actual_rpm: actualRpm, time: performance.now() }
    rpm.value = actualRpm
  }, { immediate: true })

  watch(() => toValue(device)?.angleAt, (angleAt) => {
    const current = toValue(device)
    if (angleAt === undefined || current?.angle === undefined || !last) {
      return
    }

    const now = performance.now()
    const elapsed = Math.min(Math.max(now - last.time, 0), EXTRAPOLATE_MAX_MS)
    const estimate = simulateMotion(last, elapsed, motionConfig)
    last = { ...last, angle: current.angle, actual_rpm: estimate.actualRpm, time: now }
  })

  function draw(now: number): void {
    if (last) {
      const elapsed = Math.min(Math.max(now - last.time, 0), EXTRAPOLATE_MAX_MS)
      const estimate = simulateMotion(last, elapsed, motionConfig)
      const target = estimate.angle
      const before = simulateMotion(last, Math.max(0, elapsed - 50), motionConfig).angle
      const moving = Math.sign(Math.round((target - before) * 100))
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