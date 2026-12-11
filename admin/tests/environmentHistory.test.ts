import { describe, expect, it } from 'vitest'
import { mergeHistory, toPoints } from '../shared/environmentHistory'
import type { EnvironmentPoint } from '../shared/types/fleet'

describe('environment history', () => {
  it('parses nested payloads, seconds, and string measurements', () => {
    expect(toPoints([{
      payload: {
        datetime: 1_700_000_000,
        temperature: '21.5',
        humidity: '42',
        pressure: '1008.3',
      },
    }])).toEqual([{
      at: 1_700_000_000_000,
      temperature: 21.5,
      humidity: 42,
      pressure: 1008.3,
    }])
  })

  it('accepts each supported time field and millisecond timestamps', () => {
    const fields = ['datetime', 'at', 'timestamp', 'time', 'ts', 'created_at', 'date']
    const points = toPoints(fields.map((field, index) => ({
      [field]: index === 0 ? 1_700_000_000_000 : 1_700_000_000 + index,
      temperature: String(index + 1),
    })))

    expect(points.map(point => point.at)).toEqual([
      1_700_000_000_000,
      1_700_000_001_000,
      1_700_000_002_000,
      1_700_000_003_000,
      1_700_000_004_000,
      1_700_000_005_000,
      1_700_000_006_000,
    ])
  })

  it('drops rows without valid timestamps or temperatures', () => {
    expect(toPoints([
      { at: 1_700_000_000_000 },
      { at: 'not a date', temperature: 20 },
      { at: 1_700_000_000_001, temperature: 'not a number' },
      null,
    ])).toEqual([])
  })

  it('deduplicates with live data winning, applies the time window, and sorts', () => {
    const now = 100_000
    const db: EnvironmentPoint[] = [
      { at: now - 100, temperature: 10 },
      { at: now - 500, temperature: 11 },
      { at: now - 1_001, temperature: 12 },
    ]
    const live: EnvironmentPoint[] = [
      { at: now + 50, temperature: 13 },
      { at: now - 500, temperature: 21 },
    ]

    expect(mergeHistory(db, live, now, 1_000)).toEqual([
      { at: now - 500, temperature: 21 },
      { at: now - 100, temperature: 10 },
      { at: now + 50, temperature: 13 },
    ])
  })
})