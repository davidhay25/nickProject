import { describe, expect, it } from 'vitest'
import { stepperSummary } from '../shared/stepperSummary'

describe('stepper summary', () => {
  it('counts motors and the ones running', () => {
    expect(stepperSummary({ m1: { running: true }, m2: { running: false } })).toBe('2 steppers, 1 running')
    expect(stepperSummary({ m1: { running: true }, m2: { running: true }, m3: { running: true } })).toBe('3 steppers, 3 running')
    expect(stepperSummary({ m1: { running: false } })).toBe('1 stepper, 0 running')
  })

  it('is empty without motors', () => {
    expect(stepperSummary({})).toBe('')
    expect(stepperSummary(undefined)).toBe('')
  })
})
