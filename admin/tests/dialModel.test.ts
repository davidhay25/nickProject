import { describe, expect, it } from 'vitest'
import { simulate, simulateMotion } from '../shared/dialModel'
import type { DialMotionState } from '../shared/dialModel'

const config = { startRpm: 2, accelRpmS: 20, gotoRpm: 15 }

function state(overrides: Partial<DialMotionState> = {}): DialMotionState {
  return {
    angle: 0,
    actual_rpm: 0,
    running: true,
    speed: 10,
    direction: 'cw',
    goto: null,
    ...overrides,
  }
}

describe('dial motion model', () => {
  it('ramps toward the requested speed from the start RPM', () => {
    const initial = state()
    const early = simulateMotion(initial, 100, config)
    const settled = simulateMotion(initial, 1_000, config)

    expect(early.actualRpm).toBeGreaterThan(config.startRpm)
    expect(early.actualRpm).toBeLessThan(initial.speed)
    expect(settled.actualRpm).toBe(initial.speed)
    expect(settled.angle).toBeGreaterThan(early.angle)
  })

  it('stops at the shortest-path goto target', () => {
    const estimate = simulateMotion(state({ angle: 350, goto: 10, running: false }), 10_000, config)

    expect(estimate.angle).toBeCloseTo(370, 5)
    expect(estimate.actualRpm).toBe(0)
  })

  it('keeps the shaft still when stopped and without a goto', () => {
    const stopped = state({ angle: 124.5, actual_rpm: 0, running: false, speed: 10 })

    expect(simulate(stopped, 2_000, config)).toBe(124.5)
    expect(simulateMotion(stopped, 2_000, config).actualRpm).toBe(0)
  })

  it('preserves signed RPM and turns counter-clockwise', () => {
    const estimate = simulateMotion(
      state({ angle: 10, direction: 'ccw', actual_rpm: -2 }),
      100,
      config,
    )

    expect(estimate.actualRpm).toBeLessThan(0)
    expect(estimate.angle).toBeLessThan(10)
  })
})