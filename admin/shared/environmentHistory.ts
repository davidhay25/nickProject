import type { EnvironmentPoint } from './types/fleet'

const DEFAULT_WINDOW_MS = 24 * 60 * 60 * 1000

function num(value: unknown): number | undefined {
  const n = typeof value === 'string' ? Number.parseFloat(value) : value
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined
}

function parseTime(value: unknown): number | undefined {
  if (typeof value === 'number') {
    return value < 1e11 ? value * 1000 : value
  }
  if (typeof value === 'string') {
    const t = Date.parse(value)
    return Number.isNaN(t) ? undefined : t
  }
  return undefined
}

export function toPoints(rows: unknown): EnvironmentPoint[] {
  if (!Array.isArray(rows)) {
    return []
  }
  const out: EnvironmentPoint[] = []
  for (const raw of rows) {
    if (!raw || typeof raw !== 'object') {
      continue
    }
    const record = raw as Record<string, unknown>
    const row = (record.payload && typeof record.payload === 'object'
      ? { ...record, ...(record.payload as object) }
      : record) as Record<string, unknown>
    const at = parseTime(row.datetime ?? row.at ?? row.timestamp ?? row.time ?? row.ts ?? row.created_at ?? row.date)
    const temperature = num(row.temperature ?? row.temp)
    if (at === undefined || temperature === undefined) {
      continue
    }
    out.push({ at, temperature, humidity: num(row.humidity), pressure: num(row.pressure) })
  }
  return out.sort((a, b) => a.at - b.at)
}

export function mergeHistory(
  db: EnvironmentPoint[],
  live: EnvironmentPoint[],
  now: number,
  windowMs = DEFAULT_WINDOW_MS,
): EnvironmentPoint[] {
  const byTime = new Map<number, EnvironmentPoint>()
  for (const point of [...db, ...live]) {
    byTime.set(point.at, point)
  }
  const cutoff = now - windowMs
  return [...byTime.values()].filter(point => point.at >= cutoff).sort((a, b) => a.at - b.at)
}