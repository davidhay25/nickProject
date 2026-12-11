import { describe, expect, it } from 'vitest'
import { comfortBandsInRange, dewPoint } from '../shared/dewPoint'

describe('dew point', () => {
  it('calculates a dew point using temperature and relative humidity', () => {
    expect(dewPoint(20, 50)).toBeCloseTo(9.26, 1)
    expect(dewPoint(30, 70)).toBeCloseTo(23.93, 1)
    expect(dewPoint(20, 100)).toBeCloseTo(20, 5)
  })

  it('returns no value for invalid temperature or humidity', () => {
    expect(dewPoint(Number.NaN, 50)).toBeUndefined()
    expect(dewPoint(20, 0)).toBeUndefined()
    expect(dewPoint(20, 101)).toBeUndefined()
  })
})

describe('dew point comfort bands', () => {
  it('returns only comfort bands that overlap the requested range, clipped to its bounds', () => {
    expect(comfortBandsInRange(12, 21)).toEqual([
      { from: 12, to: 16, label: 'Comfortable', color: '#a8c96a' },
      { from: 16, to: 19, label: 'Noticeably humid', color: '#e5cc58' },
      { from: 19, to: 21, label: 'Sticky and muggy', color: '#e99a4a' },
    ])
  })

  it('handles ranges wholly within the lowest or highest comfort band', () => {
    expect(comfortBandsInRange(2, 8).map(({ from, to, label }) => ({ from, to, label }))).toEqual([
      { from: 2, to: 8, label: 'Dry and comfortable' },
    ])
    expect(comfortBandsInRange(28, 32).map(({ from, to, label }) => ({ from, to, label }))).toEqual([
      { from: 28, to: 32, label: 'Oppressively humid' },
    ])
  })

  it('returns no bands for an invalid range', () => {
    expect(comfortBandsInRange(10, 10)).toEqual([])
    expect(comfortBandsInRange(Number.NaN, 20)).toEqual([])
  })
})