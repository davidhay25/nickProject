const MIN_GAP_MS = 5 * 60 * 1000
const GAP_FACTOR = 3

export interface PathPoint {
  at: number
  x: number
  y: number
}

/** Builds an SVG path, starting a new sub-path wherever the data has a gap (e.g. device offline). */
export function buildGappedPath(points: PathPoint[]): string {
  if (points.length === 0) {
    return ''
  }
  const deltas = points.slice(1).map((point, index) => point.at - points[index]!.at).sort((a, b) => a - b)
  const median = deltas.length ? deltas[Math.floor(deltas.length / 2)]! : 0
  const threshold = Math.max(MIN_GAP_MS, median * GAP_FACTOR)
  return points
    .map((point, index) => {
      const gap = index === 0 || point.at - points[index - 1]!.at > threshold
      return `${gap ? 'M' : 'L'}${point.x.toFixed(1)},${point.y.toFixed(1)}`
    })
    .join(' ')
}
