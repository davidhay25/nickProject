export const SERIES_PALETTE = [
  '#d9534f',
  '#2a7fd4',
  '#3a9a4a',
  '#8e44ad',
  '#e67e22',
  '#16a085',
  '#c2185b',
  '#607d8b',
  '#a68a00',
  '#5c6bc0',
]

export function seriesColor(index: number): string {
  return SERIES_PALETTE[index % SERIES_PALETTE.length]!
}