export interface DewPointBand {
  from: number
  to: number
  label: string
  color: string
}

export const DEW_POINT_BANDS: DewPointBand[] = [
  { from: Number.NEGATIVE_INFINITY, to: 10, label: 'Dry and comfortable', color: '#67a985' },
  { from: 10, to: 16, label: 'Comfortable', color: '#a8c96a' },
  { from: 16, to: 19, label: 'Noticeably humid', color: '#e5cc58' },
  { from: 19, to: 22, label: 'Sticky and muggy', color: '#e99a4a' },
  { from: 22, to: 25, label: 'Very uncomfortable', color: '#d96955' },
  { from: 25, to: Number.POSITIVE_INFINITY, label: 'Oppressively humid', color: '#b94f59' },
]

export function dewPoint(temperature: number, humidity: number): number | undefined {
  if (!Number.isFinite(temperature) || !Number.isFinite(humidity) || humidity <= 0 || humidity > 100) {
    return undefined
  }

  const alpha = (17.625 * temperature) / (243.04 + temperature) + Math.log(humidity / 100)
  const result = (243.04 * alpha) / (17.625 - alpha)
  return Number.isFinite(result) ? result : undefined
}

export function comfortBandsInRange(min: number, max: number): DewPointBand[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max) {
    return []
  }

  return DEW_POINT_BANDS.flatMap(band => {
    const from = Math.max(min, band.from)
    const to = Math.min(max, band.to)
    return from < to ? [{ ...band, from, to }] : []
  })
}