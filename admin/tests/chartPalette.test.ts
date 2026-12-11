import { describe, expect, it } from 'vitest'
import { SERIES_PALETTE, seriesColor } from '../shared/chartPalette'

describe('chart series palette', () => {
  it('returns a stable color for an index', () => {
    expect(seriesColor(3)).toBe(seriesColor(3))
    expect(seriesColor(3)).toBe(SERIES_PALETTE[3])
  })

  it('wraps around when the series index exceeds the palette', () => {
    expect(seriesColor(SERIES_PALETTE.length)).toBe(SERIES_PALETTE[0])
    expect(seriesColor(SERIES_PALETTE.length + 2)).toBe(SERIES_PALETTE[2])
  })
})